import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { elapsedLabel, leaf, type } from '../../app/theme';
import {
  Button,
  confirm,
  Field,
  ListItem,
  PageList,
  Panel,
  Row,
  Screen,
  SheetFrame,
  showDialog,
  toast,
  Wrap,
} from '../../app/ui';
import {
  compileRoutine,
  defaultExercise,
  definitionOf,
  exercises,
  presets,
  routineExercise,
  RoutineFormatError,
  type Routine,
  type RoutineExercise,
} from '../workout/routine';

export type RoutineStarter = (routine: Routine) => Promise<void>;

export function RoutineList({
  routines,
  start,
  edit,
  remove,
}: {
  routines: Routine[];
  start: RoutineStarter;
  edit: (routine: Routine | null) => void;
  remove: (routine: Routine) => Promise<void>;
}) {
  const card = (routine: Routine) => (
    <Panel key={routine.id ?? routine.name}>
      <Text style={type.subtitle}>{routine.name}</Text>
      <Text style={[type.body, styles.top]}>{routine.items.map((item) => definitionOf(item).name).join(' · ')}</Text>
      <Text style={type.small}>{elapsedLabel(compileRoutine(routine).durationMs)}</Text>
      <Wrap gap={0}>
        <Button variant="text" icon="▶" label="시작" onPress={() => void start(routine)} />
        {routine.preset ? (
          <Button
            variant="text"
            label="복제"
            onPress={() => edit({ id: null, name: `${routine.name} 복제`, ready: routine.ready, preset: false, items: routine.items })}
          />
        ) : (
          <>
            <Button variant="text" label="편집" onPress={() => edit(routine)} />
            <Button
              variant="text"
              label="삭제"
              onPress={async () => {
                if (await confirm('루틴을 삭제할까요?', routine.name, '삭제')) await remove(routine);
              }}
            />
          </>
        )}
      </Wrap>
    </Panel>
  );
  return (
    <PageList>
      <Button icon="+" label="나만의 루틴 만들기" onPress={() => edit(null)} />
      <Text style={type.title}>기본 루틴</Text>
      {presets.map(card)}
      <Text style={type.title}>내 루틴</Text>
      {routines.length === 0 ? (
        <Panel>
          <Text style={type.body}>내 운동 리듬으로 루틴을 만들어 보세요.</Text>
        </Panel>
      ) : null}
      {routines.map(card)}
    </PageList>
  );
}

type NumberKey = 'sets' | 'reps' | 'a' | 'hold' | 'b' | 'timed' | 'rest' | 'transition';
interface Draft {
  key: number;
  id: string;
  values: Record<NumberKey, string>;
}

let draftKey = 1;
const numberKeys: NumberKey[] = ['sets', 'reps', 'a', 'hold', 'b', 'timed', 'rest', 'transition'];

function toDraft(item: RoutineExercise): Draft {
  const values = {} as Record<NumberKey, string>;
  for (const key of numberKeys) values[key] = String(item[key]);
  return { key: draftKey++, id: item.exerciseId, values };
}

const parse = (text: string) => (/^\d{1,3}$/.test(text) ? Number.parseInt(text, 10) : -1);

function fromDraft(draft: Draft): RoutineExercise {
  const values: Partial<RoutineExercise> = {};
  for (const key of numberKeys) values[key] = parse(draft.values[key]);
  return routineExercise(draft.id, values);
}

export function RoutineEditor({
  initial,
  save,
  start,
  proEnabled,
  close,
}: {
  initial: Routine | null;
  save: (routine: Routine) => Promise<boolean>;
  start: RoutineStarter;
  proEnabled: boolean;
  close: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '내 운동');
  const [ready, setReady] = useState(String(initial?.ready ?? 3));
  const [items, setItems] = useState<Draft[]>(() => (initial?.items ?? [routineExercise('squat')]).map(toDraft));
  const [validate, setValidate] = useState(false);
  const [busy, setBusy] = useState(false);

  const routine: Routine = {
    id: initial?.id ?? null,
    name: name.trim() || '내 운동',
    ready: parse(ready),
    preset: false,
    items: items.map(fromDraft),
  };
  const plan = (() => {
    try {
      return compileRoutine(routine);
    } catch (error) {
      if (error instanceof RoutineFormatError) return null;
      throw error;
    }
  })();

  const update = (key: number, field: NumberKey, text: string) =>
    setItems((list) =>
      list.map((item) => (item.key === key ? { ...item, values: { ...item.values, [field]: text.replace(/\D/g, '').slice(0, 3) } } : item)),
    );
  const move = (index: number, offset: number) =>
    setItems((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + offset, 0, item);
      return next;
    });

  const add = async () => {
    const id = await showDialog<string>(
      (choose) => (
        <SheetFrame>
          {Object.values(exercises).map((definition) => (
            <ListItem
              key={definition.id}
              title={definition.name}
              subtitle={definition.equipment ? '덤벨 필요' : undefined}
              onPress={() => choose(definition.id)}
            />
          ))}
        </SheetFrame>
      ),
      { sheet: true },
    );
    if (id) setItems((list) => [...list, toDraft(defaultExercise(id))]);
  };

  const submit = async (persist: boolean) => {
    if (busy) return;
    setValidate(true);
    if (name.trim().length === 0) return;
    if (plan?.fitsLimit !== true) {
      toast(items.length === 0 ? '운동을 하나 이상 추가해 주세요.' : '운동은 최대 120분까지 설정할 수 있어요.');
      return;
    }
    setBusy(true);
    try {
      if (!persist) {
        await start(routine);
      } else if (await save(routine)) {
        close();
      } else {
        toast(proEnabled ? '최대 3개까지 저장할 수 있어요. PRO에서는 제한 없이 저장할 수 있어요.' : '최대 3개까지 저장할 수 있어요');
      }
    } catch {
      toast('처리할 수 없었어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  const number = (label: string, value: string, min: number, max: number, change: (text: string) => void) => {
    const n = parse(value);
    return (
      <Field
        key={label}
        label={label}
        value={value}
        keyboardType="number-pad"
        maxLength={3}
        helper={`${min}~${max}`}
        error={validate && (n < min || n > max) ? `${min}~${max} 범위로 입력해 주세요.` : null}
        onChangeText={change}
      />
    );
  };

  return (
    <Screen title="나만의 운동 설정" onBack={close}>
      <PageList>
        <Field
          label="루틴 이름"
          value={name}
          maxLength={35}
          onChangeText={setName}
          error={validate && name.trim().length === 0 ? '루틴 이름을 입력해 주세요.' : null}
          helper={`${name.length}/35`}
        />
        {number('준비 시간 (초)', ready, 0, 15, (text) => setReady(text.replace(/\D/g, '').slice(0, 3)))}
        <Panel color={leaf}>
          <Text style={type.subtitle}>
            {plan == null
              ? '예상 시간 · 설정을 확인해 주세요'
              : `예상 시간 · ${elapsedLabel(plan.durationMs)}${plan.fitsLimit ? '' : ' (120분 초과)'}`}
          </Text>
        </Panel>
        {items.map((item, index) => {
          const definition = exercises[item.id];
          const set = (field: NumberKey) => (text: string) => update(item.key, field, text);
          return (
            <Panel key={item.key} style={styles.exercise}>
              <Row>
                <Text style={[type.subtitle, styles.flex]}>{definition.name}</Text>
                <Icon label="위로 이동" glyph="↑" disabled={index === 0} onPress={() => move(index, -1)} />
                <Icon label="아래로 이동" glyph="↓" disabled={index + 1 === items.length} onPress={() => move(index, 1)} />
                <Icon
                  label="운동 삭제"
                  glyph="✕"
                  onPress={() => setItems((list) => list.filter((draft) => draft.key !== item.key))}
                />
              </Row>
              {number('세트', item.values.sets, 1, 20, set('sets'))}
              {definition.timed ? (
                number('유지 시간 (초)', item.values.timed, 5, 600, set('timed'))
              ) : (
                <>
                  {number('반복', item.values.reps, 1, 100, set('reps'))}
                  {number(`${definition.a} 시간 (초)`, item.values.a, 1, 30, set('a'))}
                  {number('동작 유지 시간 (초)', item.values.hold, 0, 30, set('hold'))}
                  {number(`${definition.b} 시간 (초)`, item.values.b, 1, 30, set('b'))}
                </>
              )}
              {number('세트 사이 휴식 (초)', item.values.rest, 0, 600, set('rest'))}
              {index + 1 < items.length
                ? number('다음 운동까지 전환 (초)', item.values.transition, 0, 60, set('transition'))
                : null}
            </Panel>
          );
        })}
        <Button variant="outlined" icon="+" label="운동 추가" disabled={items.length >= 10} onPress={add} />
        <Button label="루틴 저장" disabled={busy} onPress={() => void submit(true)} />
        <Button variant="outlined" label="저장 없이 시작" disabled={busy} onPress={() => void submit(false)} />
      </PageList>
    </Screen>
  );
}

function Icon({ label, glyph, disabled, onPress }: { label: string; glyph: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.icon, disabled && styles.disabled]}
    >
      <Text style={type.title}>{glyph}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { marginTop: 4 },
  exercise: { gap: 9 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.3 },
});
