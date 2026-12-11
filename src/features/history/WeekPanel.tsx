import { StyleSheet, Text, View } from 'react-native';

import { elapsedLabel, forest, leaf, type } from '../../app/theme';
import { Panel, Row } from '../../app/ui';
import { dateKey, dayOffset } from '../character/progression';
import { weekdaysKo } from '../onboarding/OnboardingPage';

export function WeekPanel({
  week,
  workoutDays,
  goal,
  totalMs,
}: {
  week: Date;
  workoutDays: Set<string>;
  goal: number;
  totalMs?: number;
}) {
  const keys = weekdaysKo.map((_, i) => dateKey(dayOffset(week, i)));
  const count = keys.filter((key) => workoutDays.has(key)).length;
  return (
    <Panel>
      <Row>
        <Text style={[type.subtitle, styles.flex]}>
          이번 주 {count} / {goal}일
        </Text>
        {count >= goal ? <Text style={styles.trophy}>🏆</Text> : null}
      </Row>
      {totalMs != null ? <Text style={type.body}>운동 시간 {elapsedLabel(totalMs)}</Text> : null}
      <Row style={styles.days}>
        {weekdaysKo.map((name, i) => {
          const checked = workoutDays.has(keys[i]);
          return (
            <View
              key={name}
              style={styles.day}
              accessible
              accessibilityLabel={`${name}요일 ${checked ? '운동 완료' : ''}`}
            >
              <View style={[styles.mark, { backgroundColor: checked ? forest : leaf }]}>
                {checked ? <Text style={styles.check}>✓</Text> : <View style={styles.dot} />}
              </View>
              <Text style={type.small}>{name}</Text>
            </View>
          );
        })}
      </Row>
    </Panel>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  trophy: { fontSize: 18 },
  days: { marginTop: 12 },
  day: { flex: 1, alignItems: 'center', gap: 5 },
  mark: { width: 29, height: 29, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  check: { color: '#ffffff', fontWeight: '800', fontSize: 15 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: forest },
});
