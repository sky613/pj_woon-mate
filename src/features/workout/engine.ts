import type { Clock } from '../../core/clock';
import { Emitter } from '../../core/emitter';
import {
  compileRoutine,
  definitionOf,
  isActive,
  RoutineFormatError,
  type Routine,
  type Segment,
  type StepKind,
  type WorkoutPlan,
} from './routine';

export type WorkoutEventKind =
  | 'stepStarted'
  | 'repetitionCompleted'
  | 'setCompleted'
  | 'countdown'
  | 'completed'
  | 'cancelled'
  | 'paused'
  | 'restExtended'
  | 'restSkipped';

export type WorkoutAction =
  | 'pause'
  | 'resume'
  | 'completeRepetition'
  | 'skipRest'
  | 'extendRest'
  | 'nextSet'
  | 'cancel';

export interface WorkoutEvent {
  kind: WorkoutEventKind;
  segment: Segment;
  number: number;
}

export interface WorkoutState {
  kind: StepKind;
  segment: Segment;
  cursor: number;
  elapsedMs: number;
  durationMs: number;
  isPaused: boolean;
  progress: number;
  completedSets: number;
  completedReps: number;
}

export interface Checkpoint {
  cursor: number;
  elapsedMs: number;
  active: number[];
  rest: number[];
  readyMs: number;
  transitionMs: number;
  pausedMs: number;
  restSkippedCount: number;
  reps: number[][];
  skippedReps: number[][];
  sets: number[][];
  extensions: Record<string, number>;
}

export interface ExerciseSummary {
  exerciseId: string;
  orderIndex: number;
  configuredSets: number;
  configuredRepetitions: number | null;
  completedSets: number;
  skippedSets: number;
  completedRepetitions: number;
  skippedRepetitions: number;
  perSetRepsJson: { completed: number; skipped: number }[];
  activeDurationMs: number;
  restDurationMs: number;
}

export interface WorkoutSummary {
  activeDurationMs: number;
  restDurationMs: number;
  pausedDurationMs: number;
  readyDurationMs: number;
  transitionDurationMs: number;
  completedSets: number;
  completedRepetitions: number;
  skippedSets: number;
  skippedRepetitions: number;
  restExtendedSeconds: number;
  restSkippedCount: number;
  exercises: ExerciseSummary[];
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const sum = (values: Iterable<number>) => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

export function animationProgress(state: WorkoutState) {
  return clamp(state.elapsedMs / state.durationMs, 0, 1);
}

export function remainingSeconds(state: WorkoutState) {
  return Math.max(0, Math.ceil((state.durationMs - state.elapsedMs) / 1000));
}

export class WorkoutEngine {
  readonly plan: WorkoutPlan;
  readonly states = new Emitter<WorkoutState>();
  readonly events = new Emitter<WorkoutEvent>();
  readonly checkpoints = new Emitter<Checkpoint>();
  private readonly extensions = new Map<number, number>();
  private readonly active: number[];
  private readonly rest: number[];
  private readonly plannedBefore: number[];
  private readonly reps: number[][];
  private readonly skippedReps: number[][];
  private readonly sets: number[][];
  private cursor = 0;
  private elapsed = 0;
  private last = 0;
  private ready = 0;
  private transition = 0;
  private pausedTime = 0;
  private restSkipped = 0;
  private resumeRemaining = 0;
  private started = false;
  private paused = false;
  private cancelled = false;

  constructor(
    readonly routine: Routine,
    private readonly clock: Clock,
  ) {
    this.plan = compileRoutine(routine);
    if (!this.plan.fitsLimit) throw new RoutineFormatError('운동은 최대 120분까지 설정할 수 있어요.');
    const grid = () => routine.items.map((item) => new Array<number>(item.sets).fill(0));
    this.active = new Array<number>(routine.items.length).fill(0);
    this.rest = new Array<number>(routine.items.length).fill(0);
    this.reps = grid();
    this.skippedReps = grid();
    this.sets = grid();
    this.plannedBefore = [0];
    for (const step of this.plan.segments) {
      this.plannedBefore.push(this.plannedBefore[this.plannedBefore.length - 1] + step.durationMs);
    }
  }

  get finished() {
    return this.cancelled || this.cursor >= this.plan.segments.length;
  }
  private get step() {
    return this.plan.segments[Math.min(this.cursor, this.plan.segments.length - 1)];
  }
  private get duration() {
    return this.step.durationMs + (this.extensions.get(this.cursor) ?? 0);
  }
  get completedSets() {
    return sum(this.sets.flat().filter((status) => status === 1));
  }
  get completedReps() {
    return sum(this.reps.flat());
  }

  get state(): WorkoutState {
    const resuming = this.resumeRemaining > 0;
    const total = this.plannedBefore[this.plannedBefore.length - 1];
    return {
      kind: this.cancelled
        ? 'cancelled'
        : this.finished
          ? 'completed'
          : !this.started
            ? 'idle'
            : resuming
              ? 'ready'
              : this.step.kind,
      segment: this.step,
      cursor: this.cursor,
      elapsedMs: resuming ? 3000 - this.resumeRemaining : this.elapsed,
      durationMs: resuming ? 3000 : this.duration,
      isPaused: this.paused,
      progress:
        this.finished && !this.cancelled
          ? 1
          : clamp((this.plannedBefore[this.cursor] + Math.min(this.elapsed, this.step.durationMs)) / total, 0, 1),
      completedSets: this.completedSets,
      completedReps: this.completedReps,
    };
  }

  start(checkpoint?: Checkpoint, replay = true) {
    if (this.started) return;
    if (checkpoint) {
      this.restore(checkpoint);
      if (replay && !this.finished) {
        const current = this.step;
        if (isActive(current)) {
          while (this.cursor > 0) {
            const previous = this.plan.segments[this.cursor - 1];
            if (
              !isActive(previous) ||
              previous.exerciseIndex !== current.exerciseIndex ||
              previous.setIndex !== current.setIndex ||
              previous.repIndex !== current.repIndex
            ) {
              break;
            }
            this.cursor--;
          }
          this.elapsed = 0;
        }
        this.resumeRemaining = 3000;
      }
    }
    this.started = true;
    this.last = this.clock.nowMs;
    if (!this.finished) {
      if (this.resumeRemaining > 0) {
        const step = this.step;
        this.event('stepStarted', 0, {
          kind: 'ready',
          exerciseIndex: step.exerciseIndex,
          setIndex: step.setIndex,
          repIndex: step.repIndex,
          durationMs: 3000,
        });
      } else if (replay) {
        this.event('stepStarted');
      }
    }
    this.publish();
  }

  tick(nowMs: number) {
    if (!this.started || this.finished || nowMs <= this.last) return;
    let delta = nowMs - this.last;
    this.last = nowMs;
    if (this.paused) {
      this.pausedTime += delta;
      return;
    }
    if (this.resumeRemaining > 0) {
      const spent = Math.min(this.resumeRemaining, delta);
      this.resumeRemaining -= spent;
      this.ready += spent;
      delta -= spent;
      if (this.resumeRemaining === 0) this.event('stepStarted');
    }
    while (delta > 0 && !this.finished) {
      const step = this.step;
      const spent = Math.min(delta, this.duration - this.elapsed);
      const before = this.duration - this.elapsed;
      this.elapsed += spent;
      delta -= spent;
      if (isActive(step)) {
        this.active[step.exerciseIndex] += spent;
      } else if (step.kind === 'resting') {
        this.rest[step.exerciseIndex] += spent;
        for (let second = 3; second >= 1; second--) {
          const threshold = second * 1000;
          if (before >= threshold && this.duration - this.elapsed < threshold) this.event('countdown', second);
        }
      } else if (step.kind === 'ready') {
        this.ready += spent;
      } else if (step.kind === 'transitioning') {
        this.transition += spent;
      }
      if (this.elapsed >= this.duration) this.advance();
    }
    this.publish();
  }

  dispatch(action: WorkoutAction, cursor: number, seconds = 0) {
    if (!this.started || this.finished || this.cursor !== cursor) return;
    this.tick(this.clock.nowMs);
    if (this.finished || this.cursor !== cursor) return;
    switch (action) {
      case 'pause':
        if (this.paused) return;
        this.paused = true;
        this.event('paused');
        break;
      case 'resume':
        if (!this.paused) return;
        this.paused = false;
        break;
      case 'cancel':
        this.cancelled = true;
        this.event('cancelled');
        break;
      case 'skipRest':
        if (this.step.kind !== 'resting' || this.resumeRemaining > 0) return;
        this.restSkipped++;
        this.event('restSkipped');
        this.advance();
        break;
      case 'extendRest':
        if (
          this.step.kind !== 'resting' ||
          this.paused ||
          this.resumeRemaining > 0 ||
          (seconds !== 15 && seconds !== 30)
        ) {
          return;
        }
        this.extensions.set(this.cursor, (this.extensions.get(this.cursor) ?? 0) + seconds * 1000);
        this.event('restExtended', seconds);
        break;
      case 'completeRepetition':
        if (!isActive(this.step) || this.step.kind === 'timedHold' || this.paused || this.resumeRemaining > 0) return;
        do {
          const last = this.step.kind === 'phaseB';
          this.advance(false, last);
          if (last) break;
        } while (!this.finished);
        break;
      case 'nextSet': {
        if (this.resumeRemaining > 0 || this.paused || (!isActive(this.step) && this.step.kind !== 'resting')) return;
        const origin = this.step;
        do {
          const next = this.cursor + 1 === this.plan.segments.length ? null : this.plan.segments[this.cursor + 1];
          const sameSet =
            next != null &&
            next.exerciseIndex === origin.exerciseIndex &&
            next.setIndex === origin.setIndex &&
            (isActive(next) || next.kind === 'resting');
          if (this.step.kind === 'resting') {
            this.restSkipped++;
            this.event('restSkipped');
          }
          this.advance(true, !sameSet);
          if (!sameSet) break;
        } while (!this.finished);
        break;
      }
    }
    this.publish();
  }

  private advance(skipped = false, emitStep = true) {
    const current = this.step;
    const e = current.exerciseIndex;
    const s = current.setIndex;
    const next = this.cursor + 1 < this.plan.segments.length ? this.plan.segments[this.cursor + 1] : null;
    if (current.kind === 'phaseB') {
      if (skipped) {
        this.skippedReps[e][s]++;
      } else {
        this.reps[e][s]++;
        this.event('repetitionCompleted', current.repIndex + 1);
      }
    }
    if (isActive(current) && (next == null || !isActive(next) || next.exerciseIndex !== e || next.setIndex !== s)) {
      this.sets[e][s] = skipped || this.skippedReps[e][s] > 0 ? -1 : 1;
      if (this.sets[e][s] === 1) this.event('setCompleted', s + 1);
    }
    this.cursor++;
    this.elapsed = 0;
    if (this.finished) {
      this.event('completed', 0, current);
    } else if (emitStep) {
      this.checkpoints.add(this.checkpoint());
      this.event('stepStarted');
    }
  }

  checkpoint(): Checkpoint {
    return {
      cursor: this.cursor,
      elapsedMs: this.elapsed,
      active: [...this.active],
      rest: [...this.rest],
      readyMs: this.ready,
      transitionMs: this.transition,
      pausedMs: this.pausedTime,
      restSkippedCount: this.restSkipped,
      reps: this.reps.map((row) => [...row]),
      skippedReps: this.skippedReps.map((row) => [...row]),
      sets: this.sets.map((row) => [...row]),
      extensions: Object.fromEntries([...this.extensions].map(([key, value]) => [String(key), value])),
    };
  }

  private restore(data: Checkpoint) {
    this.cursor = data.cursor;
    this.elapsed = data.elapsedMs;
    this.ready = data.readyMs;
    this.transition = data.transitionMs;
    this.pausedTime = data.pausedMs;
    this.restSkipped = data.restSkippedCount;
    for (const [key, value] of Object.entries(data.extensions)) this.extensions.set(Number.parseInt(key, 10), value);
    this.routine.items.forEach((item, i) => {
      this.active[i] = data.active[i];
      this.rest[i] = data.rest[i];
      for (let s = 0; s < item.sets; s++) {
        this.reps[i][s] = data.reps[i][s];
        this.skippedReps[i][s] = data.skippedReps[i][s];
        this.sets[i][s] = data.sets[i][s];
      }
    });
  }

  summary(): WorkoutSummary {
    return {
      activeDurationMs: sum(this.active),
      restDurationMs: sum(this.rest),
      pausedDurationMs: this.pausedTime,
      readyDurationMs: this.ready,
      transitionDurationMs: this.transition,
      completedSets: this.completedSets,
      completedRepetitions: this.completedReps,
      skippedSets: this.sets.flat().filter((status) => status === -1).length,
      skippedRepetitions: sum(this.skippedReps.flat()),
      restExtendedSeconds: Math.trunc(sum(this.extensions.values()) / 1000),
      restSkippedCount: this.restSkipped,
      exercises: this.routine.items.map((item, i) => ({
        exerciseId: item.exerciseId,
        orderIndex: i,
        configuredSets: item.sets,
        configuredRepetitions: definitionOf(item).timed ? null : item.reps,
        completedSets: this.sets[i].filter((status) => status === 1).length,
        skippedSets: this.sets[i].filter((status) => status === -1).length,
        completedRepetitions: sum(this.reps[i]),
        skippedRepetitions: sum(this.skippedReps[i]),
        perSetRepsJson: this.reps[i].map((completed, s) => ({ completed, skipped: this.skippedReps[i][s] })),
        activeDurationMs: this.active[i],
        restDurationMs: this.rest[i],
      })),
    };
  }

  private event(kind: WorkoutEventKind, number = 0, segment?: Segment) {
    this.events.add({ kind, segment: segment ?? this.step, number });
  }

  private publish() {
    this.states.add(this.state);
  }

  dispose() {
    this.states.close();
    this.events.close();
    this.checkpoints.close();
  }
}
