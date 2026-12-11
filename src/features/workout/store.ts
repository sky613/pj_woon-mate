import { insert, LocalDatabase, row, rows, run, workoutSchema, type Executor, type Row } from '../../core/database';
import { dateKey, dayOffset, grantExperience, weekStart } from '../character/progression';
import type { Checkpoint, WorkoutSummary } from './engine';
import {
  compileRoutine,
  exerciseFromJson,
  exerciseToJson,
  routineFromJson,
  routineToJson,
  type ExerciseRow,
  type Routine,
} from './routine';

export interface Profile {
  goalType: string;
  weeklyGoal: number;
}
export interface Character {
  name: string;
  totalExperience: number;
}
export interface Settings {
  soundEnabled: number;
  voiceEnabled: number;
  vibrationEnabled: number;
  countdownSoundEnabled: number;
  keepScreenOn: number;
  notificationEnabled: number;
  notificationTimeMinutes: number;
  notificationDaysMask: number;
  safetyNoticeDismissed: number;
}
export type SettingKey = keyof Settings;

export interface Session {
  id: string;
  routineId: string | null;
  routineSnapshotJson: string;
  localDate: string;
  startedAt: string;
  endedAt: string;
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
  earnedExperience: number;
  completionStatus: 'completed' | 'partial';
}

export interface SessionExercise {
  orderIndex: number;
  configuredSets: number;
  configuredRepetitions: number | null;
  completedSets: number;
  completedRepetitions: number;
  activeDurationMs: number;
  restDurationMs: number;
}

const settingFields: readonly SettingKey[] = [
  'soundEnabled',
  'voiceEnabled',
  'vibrationEnabled',
  'countdownSoundEnabled',
  'keepScreenOn',
  'notificationEnabled',
  'notificationTimeMinutes',
  'notificationDaysMask',
  'safetyNoticeDismissed',
];

export function localId() {
  const random = new Uint32Array(1);
  globalThis.crypto?.getRandomValues?.(random);
  const entropy = random[0] || Math.floor(Math.random() * 2 ** 32);
  return `${Date.now()}${String(Math.floor(performance.now() * 1000) % 1000).padStart(3, '0')}-${entropy}`;
}

export function sessionRoutine(session: Session) {
  return routineFromJson(JSON.parse(session.routineSnapshotJson));
}

export class WorkoutSnapshot {
  constructor(
    readonly sessionId: string,
    readonly routine: Routine,
    readonly startedAt: Date,
    readonly savedAt: Date,
    readonly checkpoint: Checkpoint,
  ) {}

  static fromRow(data: Row) {
    return new WorkoutSnapshot(
      data.sessionId,
      routineFromJson(JSON.parse(data.routineSnapshotJson)),
      new Date(data.startedAt),
      new Date(data.savedAt),
      JSON.parse(data.checkpointJson),
    );
  }

  get canResume() {
    return Date.now() - this.savedAt.getTime() <= 12 * 60 * 60 * 1000;
  }
}

type AnalyticsOptions = { routine?: Routine; duration?: number };

export class WorkoutStore {
  readonly db = new LocalDatabase('woonmate.sqlite', workoutSchema);

  private with<T>(ex: Executor | undefined, task: (db: Executor) => Promise<T>) {
    return ex ? task(ex) : this.db.use(task);
  }

  profile() {
    return this.db.row<Profile>('SELECT * FROM UserProfile WHERE id=1');
  }
  character() {
    return this.db.row<Character>('SELECT * FROM CharacterProfile WHERE id=1');
  }
  async settings() {
    return (await this.db.row<Settings>('SELECT * FROM AppSettings WHERE id=1'))!;
  }

  onboard(goal: string, weekly: number, name: string) {
    return this.db.transaction(async (db) => {
      const now = new Date().toISOString();
      await insert(db, 'UserProfile', {
        id: 1,
        goalType: goal,
        weeklyGoal: weekly,
        onboardingCompleted: 1,
        createdAt: now,
        updatedAt: now,
      });
      await insert(db, 'CharacterProfile', { id: 1, name, createdAt: now });
      await this.event('onboarding_completed', {}, db);
    });
  }

  changeGoal(goal: number) {
    return this.db.transaction(async (db) => {
      const now = new Date();
      await this.freezeWeek(now, db);
      await run(db, 'UPDATE UserProfile SET weeklyGoal=?, updatedAt=? WHERE id=1', [goal, now.toISOString()]);
    });
  }

  async changeName(name: string) {
    await this.db.run('UPDATE CharacterProfile SET name=? WHERE id=1', [name]);
  }

  async updateSetting(key: SettingKey, value: number, ex?: Executor) {
    if (!settingFields.includes(key)) throw new Error(`Unknown setting ${key}`);
    await this.with(ex, (db) => run(db, `UPDATE AppSettings SET ${key}=? WHERE id=1`, [value]));
  }

  goalFor(date: Date, ex?: Executor) {
    return this.with(ex, async (db) => {
      const snapshot = await row<{ goal: number }>(db, 'SELECT goal FROM WeeklyGoalSnapshot WHERE weekStart=?', [
        dateKey(weekStart(date)),
      ]);
      if (snapshot) return snapshot.goal;
      return (await row<Profile>(db, 'SELECT * FROM UserProfile WHERE id=1'))?.weeklyGoal ?? 3;
    });
  }

  freezeWeek(when: Date, ex?: Executor) {
    return this.with(ex, async (db) => {
      await insert(
        db,
        'WeeklyGoalSnapshot',
        { weekStart: dateKey(weekStart(when)), goal: await this.goalFor(when, db) },
        'OR IGNORE',
      );
    });
  }

  routines() {
    return this.db.use(async (db) => {
      const list = await rows(db, 'SELECT * FROM WorkoutRoutine ORDER BY updatedAt DESC');
      const result: Routine[] = [];
      for (const item of list) {
        const exercises = await rows<ExerciseRow>(
          db,
          'SELECT * FROM RoutineExercise WHERE routineId=? ORDER BY orderIndex',
          [item.id],
        );
        result.push({
          id: item.id,
          name: item.name,
          ready: item.readySeconds,
          preset: false,
          items: exercises.map(exerciseFromJson),
        });
      }
      return result;
    });
  }

  saveRoutine(routine: Routine, pro: boolean) {
    return this.db.transaction(async (db) => {
      if (!compileRoutine(routine).fitsLimit) return false;
      const existing = routine.id == null ? null : await row(db, 'SELECT id FROM WorkoutRoutine WHERE id=?', [routine.id]);
      const creating = existing == null;
      const count = (await row<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM WorkoutRoutine'))!;
      if (creating && !pro && count.n >= 3) return false;
      const id = creating ? localId() : routine.id!;
      const now = new Date().toISOString();
      if (creating) {
        await insert(db, 'WorkoutRoutine', {
          id,
          name: routine.name,
          createdAt: now,
          updatedAt: now,
          readySeconds: routine.ready,
        });
      } else {
        await run(db, 'UPDATE WorkoutRoutine SET name=?, updatedAt=?, readySeconds=? WHERE id=?', [
          routine.name,
          now,
          routine.ready,
          id,
        ]);
        await run(db, 'DELETE FROM RoutineExercise WHERE routineId=?', [id]);
      }
      for (let index = 0; index < routine.items.length; index++) {
        await insert(db, 'RoutineExercise', {
          id: `${id}-${index}`,
          routineId: id,
          orderIndex: index,
          ...exerciseToJson(routine.items[index]),
        });
      }
      if (creating) await this.event('routine_created', { routine }, db);
      return true;
    });
  }

  async deleteRoutine(id: string) {
    await this.db.run('DELETE FROM WorkoutRoutine WHERE id=?', [id]);
  }

  history() {
    return this.db.rows<Session>('SELECT * FROM WorkoutSession ORDER BY startedAt DESC');
  }

  sessionExercises(id: string) {
    return this.db.rows<SessionExercise>(
      'SELECT * FROM WorkoutSessionExercise WHERE sessionId=? ORDER BY orderIndex',
      [id],
    );
  }

  async unlocked() {
    const list = await this.db.rows<{ achievementId: string }>('SELECT achievementId FROM AchievementUnlock');
    return new Set(list.map((item) => item.achievementId));
  }

  async active() {
    const data = await this.db.row('SELECT * FROM ActiveWorkoutSnapshot WHERE id=1 AND schemaVersion=1');
    return data == null ? null : WorkoutSnapshot.fromRow(data);
  }

  async saveSnapshot(snapshot: WorkoutSnapshot) {
    await this.db.use((db) =>
      insert(
        db,
        'ActiveWorkoutSnapshot',
        {
          id: 1,
          sessionId: snapshot.sessionId,
          routineSnapshotJson: JSON.stringify(routineToJson(snapshot.routine)),
          startedAt: snapshot.startedAt.toISOString(),
          savedAt: snapshot.savedAt.toISOString(),
          schemaVersion: 1,
          cursor: snapshot.checkpoint.cursor,
          elapsedMs: snapshot.checkpoint.elapsedMs,
          checkpointJson: JSON.stringify(snapshot.checkpoint),
        },
        'OR REPLACE',
      ),
    );
  }

  async discard(id: string, ex?: Executor) {
    await this.with(ex, (db) => run(db, 'DELETE FROM ActiveWorkoutSnapshot WHERE sessionId=?', [id]));
  }

  discardWithEvent(id: string, routine: Routine) {
    return this.db.transaction(async (db) => {
      await this.discard(id, db);
      await this.event('workout_cancelled', { routine }, db);
    });
  }

  finish(id: string, routine: Routine, startedAt: Date, summary: WorkoutSummary, completed: boolean) {
    return this.db.transaction(async (db): Promise<Session> => {
      const prior = await row<Session>(db, 'SELECT * FROM WorkoutSession WHERE id=?', [id]);
      if (prior != null) return prior;
      const now = new Date();
      const { exercises: details, ...results } = summary;
      const session = {
        id,
        routineId: routine.id,
        routineSnapshotJson: JSON.stringify(routineToJson(routine)),
        startedAt: startedAt.toISOString(),
        endedAt: now.toISOString(),
        localDate: dateKey(startedAt),
        completionStatus: completed ? ('completed' as const) : ('partial' as const),
        recordSource: 'timer',
        ...results,
      };
      await insert(db, 'WorkoutSession', session);
      for (const detail of details) {
        await insert(db, 'WorkoutSessionExercise', {
          ...detail,
          sessionId: id,
          id: `${id}-${detail.orderIndex}`,
          perSetRepsJson: JSON.stringify(detail.perSetRepsJson),
        });
      }
      const exp = completed ? await grantExperience(db, startedAt, now) : 0;
      await run(db, 'UPDATE WorkoutSession SET earnedExperience=? WHERE id=?', [exp, id]);
      await this.discard(id, db);
      await this.event(
        completed ? 'workout_completed' : 'workout_cancelled',
        { routine, duration: results.activeDurationMs },
        db,
      );
      return { ...session, earnedExperience: exp };
    });
  }

  async event(name: string, options: AnalyticsOptions = {}, ex?: Executor) {
    const params: Record<string, string> = {};
    if (options.routine) params.routineType = options.routine.preset ? 'preset' : 'custom';
    if (options.duration != null) {
      params.durationBand =
        options.duration < 300000 ? 'under_5min' : options.duration < 600000 ? '5_to_10min' : '10min_plus';
    }
    await this.with(ex, (db) =>
      insert(db, 'AnalyticsEvent', {
        name,
        occurredAt: new Date().toISOString(),
        paramsJson: JSON.stringify(params),
      }),
    );
  }

  clear() {
    return this.db.transaction(async (db) => {
      for (const table of [
        'WorkoutSession',
        'WorkoutRoutine',
        'UserProfile',
        'CharacterProfile',
        'WeeklyGoalSnapshot',
        'ActiveWorkoutSnapshot',
        'AchievementUnlock',
        'RewardLedger',
        'AnalyticsEvent',
        'AppSettings',
      ]) {
        await run(db, `DELETE FROM ${table}`);
      }
      await run(db, 'INSERT INTO AppSettings (id) VALUES (1)');
    });
  }

  /** Days with a completed session in the week of `date`. */
  static weekDays(sessions: Session[], date: Date) {
    const start = dateKey(weekStart(date));
    const end = dateKey(dayOffset(weekStart(date), 6));
    return new Set(
      sessions
        .filter((item) => item.completionStatus === 'completed' && item.localDate >= start && item.localDate <= end)
        .map((item) => item.localDate),
    ).size;
  }
}
