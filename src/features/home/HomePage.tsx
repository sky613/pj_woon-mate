import { Text } from 'react-native';

import { amber, type } from '../../app/theme';
import { Button, PageList, Panel } from '../../app/ui';
import { BearScene } from '../character/BearScene';
import { dateKey, dayOffset, weekStart } from '../character/progression';
import { WeekPanel } from '../history/WeekPanel';
import { presets, type Routine } from '../workout/routine';
import { sessionRoutine, type Session } from '../workout/store';

function dialog(now: Date, days: Set<string>, currentCount: number, goal: number, goalType: string) {
  const hour = now.getHours();
  const greeting =
    hour < 6 ? '편안한 밤이야.' : hour < 12 ? '좋은 아침이야!' : hour < 18 ? '반가워!' : hour < 22 ? '하루 끝에 만나서 좋아.' : '편안한 밤이야.';
  const latest = [...days].sort().pop();
  const away =
    latest != null && Math.floor((now.getTime() - new Date(`${latest}T00:00:00`).getTime()) / 86400000) >= 7;
  const line = days.has(dateKey(now))
    ? '오늘도 함께 움직였어. 이제 편히 쉬자.'
    : currentCount >= goal
      ? '이번 주 목표를 이뤘어. 우리 호흡이 잘 맞네!'
      : away
        ? '다시 만나서 좋아. 오늘은 편한 속도로 해 보자.'
        : goalType === 'stamina'
          ? '숨이 편한 속도로 10분 함께할까?'
          : goalType === 'strength'
            ? '스쿼트부터 천천히 시작해 보자.'
            : goalType === 'gentle'
              ? '가볍게 5분만 같이 움직여 볼까?'
              : '짧게라도 오늘의 리듬을 같이 만들어 볼까?';
  return `${greeting} ${line}`;
}

export function HomePage({
  name,
  level,
  goalType,
  goal,
  sessions,
  openEditor,
  start,
}: {
  name: string;
  level: number;
  goalType: string;
  goal: number;
  sessions: Session[];
  openEditor: () => void;
  start: (routine: Routine) => void;
}) {
  const today = new Date();
  const week = weekStart(today);
  const days = new Set(sessions.filter((row) => row.completionStatus === 'completed').map((row) => row.localDate));
  const count = [0, 1, 2, 3, 4, 5, 6].filter((offset) => days.has(dateKey(dayOffset(week, offset)))).length;
  const ordered = goalType === 'stamina' || goalType === 'strength' ? [...presets].reverse() : presets;
  return (
    <PageList>
      <WeekPanel week={week} workoutDays={days} goal={goal} />
      <BearScene level={level} height={220} />
      <Panel color={amber} padding={14}>
        <Text style={type.subtitle}>{name}</Text>
        <Text style={type.body}>{dialog(today, days, count, goal, goalType)}</Text>
      </Panel>
      {ordered.map((routine, index) => (
        <Button
          key={routine.id}
          variant={index === 0 ? 'filled' : 'outlined'}
          icon={index === 0 ? '▶' : undefined}
          label={`${routine.name.split(' ')[0]} 운동 시작`}
          onPress={() => start(routine)}
        />
      ))}
      {sessions.length > 0 ? (
        <Button
          variant="outlined"
          icon="↻"
          label="지난 운동 다시 하기"
          onPress={() => start(sessionRoutine(sessions[0]))}
        />
      ) : null}
      <Button variant="text" label="나만의 운동 설정" onPress={openEditor} />
    </PageList>
  );
}
