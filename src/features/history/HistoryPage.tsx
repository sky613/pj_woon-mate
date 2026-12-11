import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { amber, elapsedLabel, leaf, type } from '../../app/theme';
import { Loading, PageList, Panel, Row, Screen, Wrap } from '../../app/ui';
import { dateKey, dayOffset, weekStart } from '../character/progression';
import { weekdaysKo } from '../onboarding/OnboardingPage';
import { definitionOf, type Routine } from '../workout/routine';
import { sessionRoutine, type Session, type SessionExercise, type WorkoutStore } from '../workout/store';
import { WeekPanel } from './WeekPanel';

export function Status({ complete }: { complete: boolean }) {
  return (
    <View style={[styles.status, { backgroundColor: complete ? leaf : amber }]}>
      <Text style={type.small}>{complete ? '완료' : '중도 종료'}</Text>
    </View>
  );
}

export function HistoryPage({
  sessions,
  goal,
  openSession,
}: {
  sessions: Session[];
  goal: number;
  openSession: (session: Session) => void;
}) {
  const now = new Date();
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const week = weekStart(now);
  const weekDays = new Set(weekdaysKo.map((_, i) => dateKey(dayOffset(week, i))));
  const days = new Set(sessions.filter((row) => row.completionStatus === 'completed').map((row) => row.localDate));
  const weeklyMs = sessions
    .filter((row) => weekDays.has(row.localDate))
    .reduce((value, row) => value + row.activeDurationMs, 0);
  const start = dateKey(month);
  const end = dateKey(new Date(month.getFullYear(), month.getMonth() + 1, 1));
  const monthSessions = sessions.filter((row) => row.localDate >= start && row.localDate < end);
  const monthMs = monthSessions.reduce((value, row) => value + row.activeDurationMs, 0);
  const current = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth();
  const shift = (offset: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1));

  return (
    <PageList>
      <WeekPanel week={week} workoutDays={days} goal={goal} totalMs={weeklyMs} />
      <Panel>
        <Row>
          <Text style={[type.subtitle, styles.flex]}>
            {month.getFullYear()}년 {month.getMonth() + 1}월
          </Text>
          <Arrow label="이전 달" glyph="‹" onPress={() => shift(-1)} />
          <Arrow label="다음 달" glyph="›" disabled={current} onPress={() => shift(1)} />
        </Row>
        <Text style={type.body}>
          {monthSessions.length}회 · 운동 시간 {elapsedLabel(monthMs)}
        </Text>
        <Calendar month={month} days={days} />
      </Panel>
      <Text style={type.title}>운동 기록</Text>
      {monthSessions.length === 0 ? (
        <Panel>
          <Text style={type.body}>이 달에는 기록이 없어요.</Text>
        </Panel>
      ) : null}
      {monthSessions.map((session) => (
        <Panel key={session.id} padding={0}>
          <Pressable accessibilityRole="button" onPress={() => openSession(session)} style={styles.session}>
            <View style={styles.flex}>
              <Text style={type.bodyLarge}>{sessionRoutine(session).name}</Text>
              <Text style={type.small}>
                {session.localDate} · {elapsedLabel(session.activeDurationMs)}
              </Text>
            </View>
            <Status complete={session.completionStatus === 'completed'} />
          </Pressable>
        </Panel>
      ))}
    </PageList>
  );
}

function Arrow({ label, glyph, disabled, onPress }: { label: string; glyph: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.arrow, disabled && styles.disabled]}
    >
      <Text style={type.headline}>{glyph}</Text>
    </Pressable>
  );
}

function Calendar({ month, days }: { month: Date; days: Set<string> }) {
  const lastDay = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = (month.getDay() + 6) % 7;
  const rows = Math.ceil((offset + lastDay) / 7);
  return (
    <View style={styles.calendar}>
      <Row>
        {weekdaysKo.map((name) => (
          <Text key={name} style={[type.small, styles.cell, type.center]}>
            {name}
          </Text>
        ))}
      </Row>
      {Array.from({ length: rows }, (_, row) => (
        <Row key={row}>
          {Array.from({ length: 7 }, (_, col) => {
            const day = row * 7 + col + 1 - offset;
            if (day < 1 || day > lastDay) return <View key={col} style={styles.cell} />;
            const checked = days.has(dateKey(new Date(month.getFullYear(), month.getMonth(), day)));
            return (
              <View
                key={col}
                accessible
                accessibilityLabel={`${day}일${checked ? ' 운동 완료' : ''}`}
                style={[styles.cell, styles.day, checked && { backgroundColor: leaf }]}
              >
                <Text style={type.body} numberOfLines={1} adjustsFontSizeToFit>
                  {day}
                </Text>
              </View>
            );
          })}
        </Row>
      ))}
    </View>
  );
}

export function SessionDetails({ store, session, close }: { store: WorkoutStore; session: Session; close: () => void }) {
  const [details, setDetails] = useState<SessionExercise[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    store.sessionExercises(session.id).then(
      (rows) => live && setDetails(rows),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [store, session.id]);
  const routine = sessionRoutine(session);
  return (
    <Screen title="운동 상세" onBack={close}>
      <PageList>
        <Text style={type.headline}>{routine.name}</Text>
        <Wrap>
          <Text style={type.body}>{session.localDate}</Text>
          <Status complete={session.completionStatus === 'completed'} />
        </Wrap>
        <Panel>
          <Text style={type.body}>운동 {elapsedLabel(session.activeDurationMs)}</Text>
          <Text style={type.body}>휴식 {elapsedLabel(session.restDurationMs)}</Text>
          <Text style={type.body}>획득 EXP {session.earnedExperience}</Text>
          <Text style={type.body}>
            건너뛴 세트 {session.skippedSets} · 반복 {session.skippedRepetitions}
          </Text>
        </Panel>
        {failed ? (
          <Text style={type.body}>운동 상세를 불러오지 못했어요.</Text>
        ) : details == null ? (
          <View style={styles.loading}>
            <Loading />
          </View>
        ) : (
          details.map((row) => <ExerciseDetail key={row.orderIndex} row={row} routine={routine} />)
        )}
      </PageList>
    </Screen>
  );
}

function ExerciseDetail({ row, routine }: { row: SessionExercise; routine: Routine }) {
  const item = routine.items[row.orderIndex];
  const definition = definitionOf(item);
  return (
    <Panel>
      <Text style={type.subtitle}>{definition.name}</Text>
      <Text style={type.body}>
        세트 {row.completedSets} / {row.configuredSets} 완료
      </Text>
      <Text style={type.body}>
        {row.configuredRepetitions != null
          ? `반복 ${row.completedRepetitions} / ${item.sets * item.reps} 완료`
          : `세트당 유지 ${item.timed}초`}
      </Text>
      <Text style={type.body}>
        운동 {elapsedLabel(row.activeDurationMs)} · 휴식 {elapsedLabel(row.restDurationMs)}
      </Text>
      <Text style={type.body}>
        {definition.timed
          ? `설정 · 휴식 ${item.rest}초`
          : `설정 · ${definition.a} ${item.a}초 / 유지 ${item.hold}초 / ${definition.b} ${item.b}초 / 휴식 ${item.rest}초`}
      </Text>
    </Panel>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  status: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5 },
  session: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.3 },
  calendar: { marginTop: 10 },
  cell: { flex: 1, margin: 2 },
  day: { minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  loading: { height: 80 },
});
