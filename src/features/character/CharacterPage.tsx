import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { elapsedLabel, leaf, type } from '../../app/theme';
import { ListItem, PageList, Panel, ProgressBar } from '../../app/ui';
import type { Session } from '../workout/store';
import { BearScene } from './BearScene';
import { achievements, levelFor, threshold } from './progression';

const lines = ['오늘도 반가워!', '우리의 속도로 가면 돼.', '함께 움직이는 시간이 좋아.'];

export function CharacterPage({
  name,
  exp,
  sessions,
  unlocked,
  interacted,
}: {
  name: string;
  exp: number;
  sessions: Session[];
  unlocked: Set<string>;
  interacted: () => void;
}) {
  const [line, setLine] = useState(0);
  const [waving, setWaving] = useState(false);
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const touch = () => {
    const now = Date.now();
    if (now - last.current < 1000) return;
    last.current = now;
    clearTimeout(timer.current);
    setLine((value) => (value + 1) % lines.length);
    setWaving(true);
    timer.current = setTimeout(() => setWaving(false), 1100);
    interacted();
  };

  const level = levelFor(exp);
  const floor = threshold(level);
  const next = threshold(level + 1);
  const days = new Set(sessions.filter((row) => row.completionStatus === 'completed').map((row) => row.localDate)).size;
  const active = sessions.reduce((value, row) => value + row.activeDurationMs, 0);
  return (
    <PageList>
      <BearScene motion={waving ? 'Wave' : 'Idle'} level={level} onTap={touch} />
      <Text style={[type.subtitle, type.center]}>{lines[line]}</Text>
      <Panel color={leaf}>
        <Text style={type.title}>
          {name} · 레벨 {level}
        </Text>
        <View style={styles.bar}>
          <ProgressBar value={(exp - floor) / (next - floor)} height={8} />
        </View>
        <Text style={type.body}>다음 레벨까지 {next - exp} EXP</Text>
      </Panel>
      <Panel>
        <Text style={type.body}>함께 운동한 날 {days}일</Text>
        <Text style={type.body}>누적 세션 {sessions.length}회</Text>
        <Text style={type.body}>누적 운동 시간 {elapsedLabel(active)}</Text>
      </Panel>
      <Text style={type.title}>업적</Text>
      {Object.entries(achievements).map(([id, title]) => {
        const done = unlocked.has(id);
        return (
          <Panel key={id} padding={0}>
            <ListItem
              leading={<Text style={styles.icon}>{done ? '🏆' : '🔒'}</Text>}
              title={title}
              subtitle={done ? '달성' : '아직 잠겨 있어요'}
            />
          </Panel>
        );
      })}
    </PageList>
  );
}

const styles = StyleSheet.create({
  bar: { marginTop: 10, marginBottom: 5 },
  icon: { fontSize: 20 },
});
