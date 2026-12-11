import { Component } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  StyleSheet,
  Text,
  View,
  type NativeEventSubscription,
} from 'react-native';

import { elapsedLabel, forest, leaf, type } from '../../app/theme';
import { Button, confirm, PageList, Panel, ProgressBar, Row, Screen, Wrap } from '../../app/ui';
import { StopwatchClock, WorkoutClock } from '../../core/clock';
import type { SoundKey, WorkoutPlatform } from '../../core/platform';
import { BearScene, type BearPhase } from '../character/BearScene';
import { levelFor } from '../character/progression';
import {
  animationProgress,
  remainingSeconds,
  WorkoutEngine,
  type Checkpoint,
  type WorkoutEvent,
  type WorkoutState,
} from './engine';
import { definitionOf, isActive, type Routine, type RoutineExercise } from './routine';
import { localId, WorkoutSnapshot, WorkoutStore, type Session, type Settings } from './store';

export type WorkoutExit = 'home' | 'history' | 'again' | undefined;

interface Props {
  store: WorkoutStore;
  platform: WorkoutPlatform;
  routine: Routine;
  settings: Settings;
  level: number;
  snapshot: WorkoutSnapshot | null;
  accelerated: boolean;
  close: (location?: WorkoutExit) => void;
}

type Result = Session & { level: number; weekDays: number; goal: number };

interface State {
  frame: number;
  result: Result | null;
  saveError: boolean;
  running: boolean;
  finishing: boolean;
  completed: boolean;
}

const saveIntervalMs = 5000;

export class WorkoutPage extends Component<Props, State> {
  state: State = { frame: 0, result: null, saveError: false, running: false, finishing: false, completed: false };
  private readonly clock = new WorkoutClock(new StopwatchClock());
  private readonly wallClock = new StopwatchClock();
  private readonly id = this.props.snapshot?.sessionId ?? localId();
  private readonly startedAt = this.props.snapshot?.startedAt ?? new Date();
  private readonly engine = new WorkoutEngine(this.props.routine, this.clock);
  private timer: ReturnType<typeof setInterval> | undefined;
  private writes: Promise<void> = Promise.resolve();
  private lastSave = 0;
  private confirming = false;
  private foreground = AppState.currentState === 'active';
  private mounted = false;
  private running = false;
  private finishing = false;
  private unsubscribe: (() => void)[] = [];
  private appState: NativeEventSubscription | undefined;
  private back: NativeEventSubscription | undefined;

  componentDidMount() {
    this.mounted = true;
    this.clock.rate = this.props.accelerated ? 20 : 1;
    this.unsubscribe.push(
      this.engine.states.listen(() => this.mounted && this.setState(({ frame }) => ({ frame: frame + 1 }))),
      this.engine.checkpoints.listen((checkpoint) => void this.saveCheckpoint(checkpoint)),
      this.engine.events.listen((event) => this.onEvent(event)),
    );
    this.appState = AppState.addEventListener('change', (status) => this.lifecycle(status === 'active'));
    this.back = BackHandler.addEventListener('hardwareBackPress', () => {
      void this.askEnd();
      return true;
    });
    void this.begin();
  }

  componentWillUnmount() {
    this.mounted = false;
    this.stopTicker();
    this.unsubscribe.forEach((stop) => stop());
    this.appState?.remove();
    this.back?.remove();
    this.engine.dispose();
    void this.props.platform.wake(false);
    void this.props.platform.stopVoice();
  }

  private setting(key: keyof Settings) {
    return this.props.settings[key] === 1;
  }

  private startTicker() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.engine.tick(this.clock.nowMs);
      if (this.engine.finished || this.engine.state.isPaused) return;
      if (this.wallClock.nowMs - this.lastSave >= saveIntervalMs) void this.save();
    }, 33);
  }

  private stopTicker() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  private async begin() {
    const { store, routine, snapshot, platform } = this.props;
    try {
      await store.db.transaction(async (db) => {
        await store.freezeWeek(this.startedAt, db);
        if (snapshot == null) await store.event('workout_started', { routine }, db);
      });
      if (!this.mounted) return;
      this.running = true;
      this.setState({ running: true });
      this.engine.start(snapshot?.checkpoint);
      await this.save();
      if (!this.mounted || !this.running) return;
      if (this.foreground) {
        if (this.setting('keepScreenOn')) void platform.wake(true);
        this.startTicker();
      } else {
        this.pause();
      }
    } catch {
      if (this.mounted) this.setState({ saveError: true });
    }
  }

  private save() {
    return this.saveCheckpoint(this.engine.checkpoint());
  }

  private saveCheckpoint(checkpoint: Checkpoint) {
    if (!this.running || this.finishing) return Promise.resolve();
    this.lastSave = this.wallClock.nowMs;
    const snapshot = new WorkoutSnapshot(this.id, this.props.routine, this.startedAt, new Date(), checkpoint);
    this.writes = this.writes
      .then(() => this.props.store.saveSnapshot(snapshot))
      .catch(() => {
        if (this.mounted) this.setState({ saveError: true });
      });
    return this.writes;
  }

  private onEvent(event: WorkoutEvent) {
    if (!this.mounted) return;
    const { platform, routine, store } = this.props;
    const item = routine.items[event.segment.exerciseIndex];
    const feedback = (sound?: SoundKey, speech?: string | null, haptic?: boolean) => {
      if (!this.foreground) return;
      if (sound && this.setting(sound === 'countdown' ? 'countdownSoundEnabled' : 'soundEnabled')) {
        void platform.sound(sound);
      }
      if (speech && this.setting('voiceEnabled')) void platform.speak(speech);
      if (haptic != null && this.setting('vibrationEnabled')) void platform.haptic(haptic);
    };
    const record = (name: string) => void store.event(name, { routine }).catch(() => undefined);

    switch (event.kind) {
      case 'stepStarted': {
        const segment = event.segment;
        const speech =
          segment.kind === 'ready'
            ? '준비하세요'
            : segment.kind === 'phaseA'
              ? segment.repIndex + 1 === item.reps
                ? '마지막 한 번'
                : `${segment.repIndex + 1}`
              : segment.kind === 'resting'
                ? '휴식'
                : segment.kind === 'transitioning'
                  ? definitionOf(routine.items[segment.exerciseIndex + 1]).name
                  : null;
        feedback('tick', speech, false);
        break;
      }
      case 'repetitionCompleted':
        feedback('rep');
        break;
      case 'setCompleted':
        feedback('set', '세트 완료', true);
        break;
      case 'countdown':
        feedback('countdown');
        break;
      case 'completed':
        feedback('complete', null, true);
        void this.finish(true);
        break;
      case 'cancelled':
        void this.finish(false);
        break;
      case 'paused':
        record('workout_paused');
        void this.save();
        break;
      case 'restExtended':
        record('rest_extended');
        void this.save();
        break;
      case 'restSkipped':
        record('rest_skipped');
        break;
    }
  }

  private pause() {
    if (!this.running || this.engine.finished || this.engine.state.isPaused) return;
    this.engine.tick(this.clock.nowMs);
    this.engine.dispatch('pause', this.engine.state.cursor);
    if (!this.engine.finished && !this.engine.state.isPaused) {
      this.engine.dispatch('pause', this.engine.state.cursor);
    }
    void this.save();
  }

  private lifecycle(active: boolean) {
    this.foreground = active;
    const { platform } = this.props;
    if (!active) {
      this.pause();
      this.stopTicker();
      void platform.wake(false);
      void platform.stopVoice();
    } else if (this.running && !this.engine.finished) {
      if (this.setting('keepScreenOn')) void platform.wake(true);
      this.startTicker();
    }
  }

  private async finish(completed: boolean) {
    if (this.finishing) return;
    this.finishing = true;
    this.setState({ finishing: true, completed, saveError: false });
    this.stopTicker();
    const { store, routine, platform } = this.props;
    void platform.wake(false);
    void platform.stopVoice();
    try {
      await this.writes;
      const result = await store.finish(this.id, routine, this.startedAt, this.engine.summary(), completed);
      const character = await store.character();
      const history = await store.history();
      const goal = await store.goalFor(this.startedAt);
      if (this.mounted) {
        this.setState({
          result: {
            ...result,
            level: levelFor(character?.totalExperience ?? 0),
            weekDays: WorkoutStore.weekDays(history, this.startedAt),
            goal,
          },
        });
      }
    } catch {
      this.finishing = false;
      if (this.mounted) this.setState({ finishing: false, saveError: true });
    }
  }

  private askEnd = async () => {
    if (this.state.result != null) {
      this.props.close('home');
      return;
    }
    if (this.confirming || this.finishing) return;
    if (!this.running) {
      this.props.close();
      return;
    }
    this.confirming = true;
    if (!this.engine.finished) this.pause();
    const end = await confirm('운동을 종료할까요?', '지금까지 진행한 운동은 중도 종료로 기록돼요.', '종료');
    this.confirming = false;
    if (!this.mounted || !end || this.engine.finished) return;
    this.engine.dispatch('cancel', this.engine.state.cursor);
  };

  private label(state: WorkoutState, item: RoutineExercise) {
    const definition = definitionOf(item);
    switch (state.kind) {
      case 'ready':
      case 'idle':
        return '준비하세요';
      case 'phaseA':
        return state.segment.repIndex + 1 === item.reps ? '마지막 한 번!' : definition.a;
      case 'hold':
      case 'timedHold':
        return '자세 유지';
      case 'phaseB':
        return definition.b;
      case 'resting':
        return '세트 완료! 잠깐 쉬어요';
      case 'transitioning':
        return '다음 운동 준비';
      default:
        return '';
    }
  }

  render() {
    const { result, finishing } = this.state;
    return (
      <Screen
        title={result != null ? '운동 결과' : this.props.routine.name}
        actions={result == null && !finishing ? <Button variant="text" label="종료" onPress={this.askEnd} /> : undefined}
      >
        {result != null ? this.summary(result) : this.workout()}
      </Screen>
    );
  }

  private workout() {
    const { routine, level } = this.props;
    const { saveError, running, completed } = this.state;
    if (this.engine.finished) {
      return (
        <View style={styles.center}>
          {saveError ? (
            <Button label="다시 저장" onPress={() => void this.finish(completed)} />
          ) : (
            <ActivityIndicator color={forest} size="large" />
          )}
        </View>
      );
    }
    const state = this.engine.state;
    const step = state.segment;
    const item = routine.items[step.exerciseIndex];
    const definition = definitionOf(item);
    const kind = state.kind;
    const rest = kind === 'resting';
    const motion =
      kind === 'phaseA' || kind === 'hold' || kind === 'phaseB' || kind === 'timedHold'
        ? definition.animation
        : rest
          ? 'Rest'
          : 'Ready';
    const phase: BearPhase | null =
      kind === 'phaseA' ? 'phaseA' : kind === 'hold' || kind === 'timedHold' ? 'hold' : kind === 'phaseB' ? 'phaseB' : null;
    const progress =
      kind === 'timedHold'
        ? (state.elapsedMs % 2000) / 2000
        : rest
          ? (state.elapsedMs % 12000) / 12000
          : animationProgress(state);
    const seconds = remainingSeconds(state);
    const timer = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    const active = isActive(step);
    const dispatch = (action: Parameters<WorkoutEngine['dispatch']>[0], value = 0) =>
      this.engine.dispatch(action, state.cursor, value);
    const nextName = definitionOf(routine.items[Math.min(step.exerciseIndex + 1, routine.items.length - 1)]).name;

    return (
      <PageList>
        {saveError ? <Text style={type.body}>진행 상황을 저장하지 못했어요. 저장 공간을 확인해 주세요.</Text> : null}
        <Row>
          <Text style={[type.headline, styles.flex]}>{definition.name}</Text>
          <Text style={type.body}>
            세트 {step.setIndex + 1} / {item.sets}
          </Text>
        </Row>
        <ProgressBar value={state.progress} />
        <BearScene motion={motion} phase={phase} level={level} height={185} progress={progress} />
        <Text style={[type.title, type.center]}>{state.isPaused ? '일시정지' : this.label(state, item)}</Text>
        <Text accessibilityLabel={`남은 시간 ${timer}`} style={styles.timer} adjustsFontSizeToFit numberOfLines={1}>
          {timer}
        </Text>
        {rest ? (
          <Text style={[type.body, type.center]}>
            완료 세트 {state.completedSets} · 다음 세트 {step.setIndex + 2}
          </Text>
        ) : kind === 'transitioning' ? (
          <Text style={[type.body, type.center]}>다음 운동 · {nextName}</Text>
        ) : active ? (
          <Text style={[type.body, type.center]}>
            {definition.timed ? '편안하게 호흡해요' : `반복 ${step.repIndex + 1} / ${item.reps}`}
          </Text>
        ) : null}
        {active && kind !== 'ready' ? (
          <Text style={[type.small, type.center]}>
            {kind === 'phaseA' && step.repIndex + 1 === item.reps ? `${definition.a} · ${definition.hint}` : definition.hint}
          </Text>
        ) : null}
        {rest ? (
          <Wrap center>
            {[15, 30].map((value) => (
              <Button
                key={value}
                variant="outlined"
                label={`+${value}초`}
                disabled={state.isPaused}
                onPress={() => dispatch('extendRest', value)}
              />
            ))}
          </Wrap>
        ) : null}
        {rest || (active && !definition.timed && kind !== 'ready') ? (
          <Button
            label={rest ? '휴식 건너뛰기' : '이번 반복 완료'}
            disabled={state.isPaused || !running}
            onPress={() => dispatch(rest ? 'skipRest' : 'completeRepetition')}
          />
        ) : null}
        <Wrap center gap={10}>
          <Button
            variant="outlined"
            icon={state.isPaused ? '▶' : 'Ⅱ'}
            label={state.isPaused ? '계속하기' : '일시정지'}
            disabled={!running}
            onPress={() => dispatch(state.isPaused ? 'resume' : 'pause')}
          />
          {(active && kind !== 'ready') || rest ? (
            <Button variant="text" label="다음 세트로" disabled={state.isPaused} onPress={() => dispatch('nextSet')} />
          ) : null}
        </Wrap>
      </PageList>
    );
  }

  private summary(result: Result) {
    const { routine, close } = this.props;
    const total = result.activeDurationMs + result.restDurationMs + result.readyDurationMs + result.transitionDurationMs;
    return (
      <PageList>
        <BearScene motion={this.state.completed ? 'Celebrate' : 'Wave'} level={result.level} />
        <Text style={type.headline}>{this.state.completed ? '오늘 운동을 마쳤어요!' : '여기까지 함께했어요'}</Text>
        <Panel color={leaf}>
          <Text style={type.title}>
            +{result.earnedExperience} EXP · 레벨 {result.level}
          </Text>
          <Text style={type.body}>
            주간 목표 {result.weekDays} / {result.goal}일
          </Text>
        </Panel>
        <Panel>
          <Text style={type.body}>총 진행 시간 {elapsedLabel(total)}</Text>
          <Text style={type.body}>
            완료 세트 {result.completedSets} · 완료 반복 {result.completedRepetitions}
          </Text>
          <Text style={type.body}>{routine.items.map((item) => definitionOf(item).name).join(' · ')}</Text>
          <Text style={[type.small, styles.note]}>타이머 기준 기록이에요</Text>
        </Panel>
        <Button label="홈으로" onPress={() => close('home')} />
        <Button variant="outlined" label="기록 보기" onPress={() => close('history')} />
        <Button variant="text" label="같은 루틴 다시 하기" onPress={() => close('again')} />
      </PageList>
    );
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  timer: { color: forest, fontSize: 58, fontWeight: '800', lineHeight: 64, textAlign: 'center' },
  note: { marginTop: 6 },
});
