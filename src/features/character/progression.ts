import { insert, row, run, type Executor } from '../../core/database';

const pad = (value: number, size = 2) => String(value).padStart(size, '0');

export function dateKey(date: Date) {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dayOffset(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Monday of the local week. */
export function weekStart(date: Date) {
  const weekday = ((date.getDay() + 6) % 7) + 1;
  return dayOffset(date, 1 - weekday);
}

export const achievements: Record<string, string> = {
  first: '첫 운동',
  days_7: '함께 운동한 날 7일',
  days_30: '함께 운동한 날 30일',
  days_100: '함께 운동한 날 100일',
  week_first: '첫 주간 목표 달성',
  sessions_10: '함께한 세션 10회',
  sessions_50: '함께한 세션 50회',
};

export function threshold(level: number) {
  return 100 * (level - 1) + 25 * (level - 1) * (level - 2);
}

export function levelFor(experience: number) {
  let level = 1;
  while (threshold(level + 1) <= experience) level++;
  return level;
}

/** Runs inside the session-saving transaction. */
export async function grantExperience(db: Executor, startedAt: Date, endedAt: Date) {
  const date = dateKey(startedAt);
  const week = weekStart(startedAt);
  const weekKey = dateKey(week);
  const now = endedAt.toISOString();

  const award = async (key: string, exp: number) => {
    const result = await insert(db, 'RewardLedger', { rewardKey: key, experience: exp, awardedAt: now }, 'OR IGNORE');
    return result.changes === 1 ? exp : 0;
  };
  const unlock = async (id: string, exp: number) => {
    const granted = await award(`achievement:${id}`, exp);
    if (granted > 0) await insert(db, 'AchievementUnlock', { achievementId: id, unlockedAt: now });
    return granted;
  };

  let earned = await award(`daily:${date}`, 50);
  const total = (await row<{ sessions: number; days: number }>(
    db,
    "SELECT COUNT(*) AS sessions, COUNT(DISTINCT localDate) AS days FROM WorkoutSession WHERE completionStatus='completed'",
  ))!;
  earned += await unlock('first', 25);
  for (const mark of [7, 30, 100]) {
    if (total.days >= mark) earned += await unlock(`days_${mark}`, 50);
  }
  for (const mark of [10, 50]) {
    if (total.sessions >= mark) earned += await unlock(`sessions_${mark}`, 50);
  }
  const weekly = (await row<{ days: number }>(
    db,
    "SELECT COUNT(DISTINCT localDate) AS days FROM WorkoutSession WHERE completionStatus='completed' AND localDate BETWEEN ? AND ?",
    [weekKey, dateKey(dayOffset(week, 6))],
  ))!;
  const goal = await row<{ goal: number }>(db, 'SELECT goal FROM WeeklyGoalSnapshot WHERE weekStart=?', [weekKey]);
  if (goal != null && weekly.days >= goal.goal) {
    const weeklyAward = await award(`weekly:${weekKey}`, 50);
    earned += weeklyAward + (await unlock('week_first', 50));
    if (weeklyAward > 0) {
      await insert(db, 'AnalyticsEvent', { name: 'weekly_goal_completed', occurredAt: now, paramsJson: '{}' });
    }
  }
  await run(db, 'UPDATE CharacterProfile SET totalExperience=totalExperience+? WHERE id=1', [earned]);
  return earned;
}
