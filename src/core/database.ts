import * as SQLite from 'expo-sqlite';

export type Row = Record<string, any>;
export type Value = string | number | null;
export type Executor = SQLite.SQLiteDatabase;

const schemaVersion = 1;

export async function rows<T = Row>(db: Executor, sql: string, args: Value[] = []) {
  return db.getAllAsync<T>(sql, args);
}

export async function row<T = Row>(db: Executor, sql: string, args: Value[] = []) {
  return db.getFirstAsync<T>(sql, args);
}

export async function run(db: Executor, sql: string, args: Value[] = []) {
  return db.runAsync(sql, args);
}

export async function insert(
  db: Executor,
  table: string,
  values: Record<string, Value>,
  conflict = '',
) {
  const keys = Object.keys(values);
  const slots = keys.map(() => '?').join(', ');
  return db.runAsync(
    `INSERT ${conflict} INTO ${table} (${keys.join(', ')}) VALUES (${slots})`,
    keys.map((key) => values[key]),
  );
}

/**
 * One SQLite connection with a serial queue. Work inside `transaction` receives the
 * connection directly so nested calls do not wait on the queue.
 */
export class LocalDatabase {
  private queue: Promise<unknown> = Promise.resolve();
  private opened: Promise<Executor> | null = null;

  constructor(
    private readonly file: string,
    private readonly schema: string[],
  ) {}

  private open() {
    this.opened ??= (async () => {
      const db = await SQLite.openDatabaseAsync(this.file);
      await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
      const version =
        (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
      if (version === 0) {
        await db.withTransactionAsync(async () => {
          for (const statement of this.schema) await db.execAsync(statement);
          await db.execAsync(`PRAGMA user_version = ${schemaVersion}`);
        });
      } else if (version !== schemaVersion) {
        throw new Error(`No migration from ${version} to ${schemaVersion}`);
      }
      return db;
    })().catch((error) => {
      this.opened = null;
      throw error;
    });
    return this.opened;
  }

  use<T>(task: (db: Executor) => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => task(await this.open()));
    this.queue = result.catch(() => undefined);
    return result;
  }

  transaction<T>(task: (db: Executor) => Promise<T>): Promise<T> {
    return this.use(async (db) => {
      await db.execAsync('BEGIN');
      try {
        const value = await task(db);
        await db.execAsync('COMMIT');
        return value;
      } catch (error) {
        await db.execAsync('ROLLBACK').catch(() => undefined);
        throw error;
      }
    });
  }

  rows<T = Row>(sql: string, args: Value[] = []) {
    return this.use((db) => rows<T>(db, sql, args));
  }
  row<T = Row>(sql: string, args: Value[] = []) {
    return this.use((db) => row<T>(db, sql, args));
  }
  run(sql: string, args: Value[] = []) {
    return this.use((db) => run(db, sql, args));
  }
}

export const workoutSchema = [
  'CREATE TABLE UserProfile (id INTEGER PRIMARY KEY CHECK(id=1), goalType TEXT NOT NULL, weeklyGoal INTEGER NOT NULL CHECK(weeklyGoal BETWEEN 1 AND 7), onboardingCompleted INTEGER NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL)',
  "CREATE TABLE CharacterProfile (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, characterType TEXT NOT NULL DEFAULT 'bear', totalExperience INTEGER NOT NULL DEFAULT 0, equippedSkinId TEXT, equippedRoomId TEXT, createdAt TEXT NOT NULL)",
  'CREATE TABLE WorkoutRoutine (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, isPreset INTEGER NOT NULL DEFAULT 0, readySeconds INTEGER NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL)',
  'CREATE TABLE RoutineExercise (id TEXT PRIMARY KEY NOT NULL, routineId TEXT NOT NULL REFERENCES WorkoutRoutine(id) ON DELETE CASCADE, exerciseId TEXT NOT NULL, orderIndex INTEGER NOT NULL, sets INTEGER NOT NULL, repetitions INTEGER, phaseASeconds INTEGER NOT NULL, holdSeconds INTEGER NOT NULL, phaseBSeconds INTEGER NOT NULL, timedHoldSeconds INTEGER, restSeconds INTEGER NOT NULL, transitionSeconds INTEGER NOT NULL)',
  "CREATE TABLE WorkoutSession (id TEXT PRIMARY KEY NOT NULL, routineId TEXT, routineSnapshotJson TEXT NOT NULL, localDate TEXT NOT NULL, startedAt TEXT NOT NULL, endedAt TEXT NOT NULL, activeDurationMs INTEGER NOT NULL, restDurationMs INTEGER NOT NULL, pausedDurationMs INTEGER NOT NULL, readyDurationMs INTEGER NOT NULL, transitionDurationMs INTEGER NOT NULL, completedSets INTEGER NOT NULL, completedRepetitions INTEGER NOT NULL, skippedSets INTEGER NOT NULL, skippedRepetitions INTEGER NOT NULL, restExtendedSeconds INTEGER NOT NULL, restSkippedCount INTEGER NOT NULL, earnedExperience INTEGER NOT NULL DEFAULT 0, completionStatus TEXT NOT NULL CHECK(completionStatus IN ('completed', 'partial')), recordSource TEXT NOT NULL DEFAULT 'timer')",
  'CREATE INDEX SessionDate ON WorkoutSession(localDate, completionStatus)',
  'CREATE TABLE WorkoutSessionExercise (id TEXT PRIMARY KEY NOT NULL, sessionId TEXT NOT NULL REFERENCES WorkoutSession(id) ON DELETE CASCADE, exerciseId TEXT NOT NULL, orderIndex INTEGER NOT NULL, configuredSets INTEGER NOT NULL, configuredRepetitions INTEGER, completedSets INTEGER NOT NULL, completedRepetitions INTEGER NOT NULL, skippedSets INTEGER NOT NULL, skippedRepetitions INTEGER NOT NULL, perSetRepsJson TEXT NOT NULL, activeDurationMs INTEGER NOT NULL, restDurationMs INTEGER NOT NULL)',
  'CREATE TABLE ActiveWorkoutSnapshot (id INTEGER PRIMARY KEY CHECK(id=1), sessionId TEXT NOT NULL, routineSnapshotJson TEXT NOT NULL, startedAt TEXT NOT NULL, savedAt TEXT NOT NULL, schemaVersion INTEGER NOT NULL, cursor INTEGER NOT NULL, elapsedMs INTEGER NOT NULL, checkpointJson TEXT NOT NULL)',
  'CREATE TABLE WeeklyGoalSnapshot (weekStart TEXT PRIMARY KEY NOT NULL, goal INTEGER NOT NULL CHECK(goal BETWEEN 1 AND 7))',
  'CREATE TABLE AchievementUnlock (achievementId TEXT PRIMARY KEY NOT NULL, unlockedAt TEXT NOT NULL)',
  'CREATE TABLE RewardLedger (id INTEGER PRIMARY KEY, rewardKey TEXT NOT NULL UNIQUE, experience INTEGER NOT NULL, awardedAt TEXT NOT NULL)',
  'CREATE TABLE AppSettings (id INTEGER PRIMARY KEY CHECK(id=1), soundEnabled INTEGER NOT NULL DEFAULT 1, voiceEnabled INTEGER NOT NULL DEFAULT 0, vibrationEnabled INTEGER NOT NULL DEFAULT 1, countdownSoundEnabled INTEGER NOT NULL DEFAULT 1, keepScreenOn INTEGER NOT NULL DEFAULT 1, notificationEnabled INTEGER NOT NULL DEFAULT 0, notificationTimeMinutes INTEGER NOT NULL DEFAULT 1140, notificationDaysMask INTEGER NOT NULL DEFAULT 127, safetyNoticeDismissed INTEGER NOT NULL DEFAULT 0)',
  'INSERT INTO AppSettings (id) VALUES (1)',
  'CREATE TABLE AnalyticsEvent (id INTEGER PRIMARY KEY, name TEXT NOT NULL, occurredAt TEXT NOT NULL, paramsJson TEXT NOT NULL)',
];

export const purchaseSchema = [
  'CREATE TABLE PurchaseEntitlement (productId TEXT NOT NULL, purchaseStatus TEXT NOT NULL, verificationStatus TEXT NOT NULL, source TEXT NOT NULL, lastVerifiedAt TEXT, PRIMARY KEY(productId, source))',
];
