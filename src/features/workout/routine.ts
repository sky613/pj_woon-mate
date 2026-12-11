export type StepKind =
  | 'idle'
  | 'ready'
  | 'phaseA'
  | 'hold'
  | 'phaseB'
  | 'timedHold'
  | 'resting'
  | 'transitioning'
  | 'completed'
  | 'cancelled';

export interface ExerciseDefinition {
  id: string;
  name: string;
  animation: string;
  a: string;
  b: string;
  hint: string;
  timed: boolean;
  equipment: boolean;
  aSeconds: number;
  holdSeconds: number;
  bSeconds: number;
}

function definition(
  id: string,
  name: string,
  animation: string,
  a: string,
  b: string,
  hint: string,
  options: Partial<Pick<ExerciseDefinition, 'timed' | 'equipment' | 'aSeconds' | 'holdSeconds' | 'bSeconds'>> = {},
): ExerciseDefinition {
  return { id, name, animation, a, b, hint, timed: false, equipment: false, aSeconds: 2, holdSeconds: 0, bSeconds: 2, ...options };
}

export const exercises: Record<string, ExerciseDefinition> = {
  squat: definition('squat', '스쿼트', 'Squat', '내려가기', '올라오기', '발바닥을 바닥에 두고 천천히 움직여요'),
  push_up: definition('push_up', '푸시업', 'PushUp', '내려가기', '밀어 올리기', '무릎을 대고 해도 괜찮아요'),
  curl: definition('curl', '덤벨 컬', 'DumbbellCurl', '들어 올리기', '내리기', '팔꿈치를 몸 가까이에 두세요', {
    equipment: true,
  }),
  crunch: definition('crunch', '크런치', 'Crunch', '말아 올리기', '내려오기', '목에 힘을 빼고 천천히 움직여요', {
    aSeconds: 1,
    holdSeconds: 1,
    bSeconds: 1,
  }),
  plank: definition('plank', '플랭크', 'Plank', '버티기', '풀기', '숨을 편하게 쉬면서 유지해요', { timed: true }),
};

export interface RoutineExercise {
  exerciseId: string;
  sets: number;
  reps: number;
  a: number;
  hold: number;
  b: number;
  timed: number;
  rest: number;
  transition: number;
}

export function routineExercise(exerciseId: string, values: Partial<Omit<RoutineExercise, 'exerciseId'>> = {}): RoutineExercise {
  return { exerciseId, sets: 2, reps: 10, a: 2, hold: 0, b: 2, timed: 30, rest: 20, transition: 10, ...values };
}

export function defaultExercise(id: string) {
  const item = exercises[id];
  return routineExercise(id, { a: item.aSeconds, hold: item.holdSeconds, b: item.bSeconds });
}

export function definitionOf(item: RoutineExercise) {
  return exercises[item.exerciseId];
}

export interface ExerciseRow {
  exerciseId: string;
  sets: number;
  repetitions: number | null;
  phaseASeconds: number;
  holdSeconds: number;
  phaseBSeconds: number;
  timedHoldSeconds: number | null;
  restSeconds: number;
  transitionSeconds: number;
}

export function exerciseFromJson(json: ExerciseRow): RoutineExercise {
  return {
    exerciseId: json.exerciseId,
    sets: json.sets,
    reps: json.repetitions ?? 10,
    a: json.phaseASeconds,
    hold: json.holdSeconds,
    b: json.phaseBSeconds,
    timed: json.timedHoldSeconds ?? 30,
    rest: json.restSeconds,
    transition: json.transitionSeconds,
  };
}

export function exerciseToJson(item: RoutineExercise): ExerciseRow {
  const timed = definitionOf(item).timed;
  return {
    exerciseId: item.exerciseId,
    sets: item.sets,
    repetitions: timed ? null : item.reps,
    phaseASeconds: item.a,
    holdSeconds: item.hold,
    phaseBSeconds: item.b,
    timedHoldSeconds: timed ? item.timed : null,
    restSeconds: item.rest,
    transitionSeconds: item.transition,
  };
}

export interface Routine {
  id: string | null;
  name: string;
  ready: number;
  preset: boolean;
  items: readonly RoutineExercise[];
}

export function routineFromJson(json: any): Routine {
  return {
    id: json.id ?? null,
    name: json.name,
    ready: json.ready,
    preset: json.preset,
    items: (json.items as ExerciseRow[]).map(exerciseFromJson),
  };
}

export function routineToJson(routine: Routine) {
  return {
    id: routine.id,
    name: routine.name,
    ready: routine.ready,
    preset: routine.preset,
    items: routine.items.map(exerciseToJson),
  };
}

export const presets: Routine[] = [
  {
    id: 'preset_5',
    name: '5분 루틴',
    preset: true,
    ready: 3,
    items: [
      routineExercise('squat', { reps: 12 }),
      routineExercise('crunch', { a: 1, hold: 1, b: 1 }),
      routineExercise('plank'),
    ],
  },
  {
    id: 'preset_10',
    name: '10분 루틴',
    preset: true,
    ready: 3,
    items: [
      routineExercise('squat', { sets: 3, reps: 12, rest: 30, transition: 15 }),
      routineExercise('push_up', { sets: 3, reps: 8, rest: 30, transition: 15 }),
      routineExercise('crunch', { reps: 12, a: 1, hold: 1, b: 1, rest: 30, transition: 15 }),
      routineExercise('plank', { rest: 30 }),
    ],
  },
];

export interface Segment {
  kind: StepKind;
  exerciseIndex: number;
  setIndex: number;
  repIndex: number;
  durationMs: number;
}

export function isActive(segment: Segment) {
  return (
    segment.kind === 'phaseA' || segment.kind === 'hold' || segment.kind === 'phaseB' || segment.kind === 'timedHold'
  );
}

export class RoutineFormatError extends Error {}

export class WorkoutPlan {
  constructor(readonly segments: readonly Segment[]) {}
  get durationMs() {
    return this.segments.reduce((total, segment) => total + segment.durationMs, 0);
  }
  get fitsLimit() {
    return this.durationMs <= 2 * 60 * 60 * 1000;
  }
}

export function compileRoutine(routine: Routine): WorkoutPlan {
  const bound = (value: number, min: number, max: number) => {
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new RoutineFormatError('운동 설정 범위를 확인해 주세요.');
    }
  };
  bound(routine.ready, 0, 15);
  bound(routine.items.length, 1, 10);
  const segments: Segment[] = [];
  const add = (kind: StepKind, exerciseIndex: number, setIndex: number, repIndex: number, seconds: number) => {
    if (seconds > 0) segments.push({ kind, exerciseIndex, setIndex, repIndex, durationMs: seconds * 1000 });
  };

  add('ready', 0, 0, 0, routine.ready);
  routine.items.forEach((item, e) => {
    const exercise = exercises[item.exerciseId];
    if (!exercise) throw new RoutineFormatError('등록되지 않은 운동이에요.');
    bound(item.sets, 1, 20);
    bound(item.rest, 0, 600);
    bound(item.transition, 0, 60);
    if (exercise.timed) {
      bound(item.timed, 5, 600);
    } else {
      bound(item.reps, 1, 100);
      bound(item.a, 1, 30);
      bound(item.hold, 0, 30);
      bound(item.b, 1, 30);
    }
    for (let s = 0; s < item.sets; s++) {
      if (exercise.timed) {
        add('timedHold', e, s, 0, item.timed);
      } else {
        for (let r = 0; r < item.reps; r++) {
          add('phaseA', e, s, r, item.a);
          add('hold', e, s, r, item.hold);
          add('phaseB', e, s, r, item.b);
        }
      }
      if (s < item.sets - 1) add('resting', e, s, 0, item.rest);
    }
    if (e < routine.items.length - 1) add('transitioning', e, item.sets - 1, 0, item.transition);
  });
  return new WorkoutPlan(segments);
}
