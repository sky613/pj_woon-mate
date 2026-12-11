import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import type { AppFlags } from '../../app/flags';
import { type } from '../../app/theme';
import {
  Button,
  confirm,
  DialogFrame,
  Field,
  ListItem,
  PageList,
  Panel,
  Row,
  Screen,
  showDialog,
  SwitchRow,
  toast,
  Wrap,
} from '../../app/ui';
import type { FakePurchaseRepository } from '../../core/purchases';
import type { WorkoutPlatform } from '../../core/platform';
import { weekdaysKo } from '../onboarding/OnboardingPage';
import type { SettingKey, Settings, WorkoutStore } from '../workout/store';

const pad = (value: number) => String(value).padStart(2, '0');

function timeLabel(minutes: number) {
  const hour = Math.floor(minutes / 60);
  const period = hour < 12 ? '오전' : '오후';
  return `${period} ${hour % 12 === 0 ? 12 : hour % 12}:${pad(minutes % 60)}`;
}

export function SettingsPage({
  store,
  platform,
  flags,
  fakePurchase,
  initial,
  goal: initialGoal,
  name: initialName,
  close,
  openPrivacy,
}: {
  store: WorkoutStore;
  platform: WorkoutPlatform;
  flags: AppFlags;
  fakePurchase: FakePurchaseRepository;
  initial: Settings;
  goal: number;
  name: string;
  close: () => void;
  openPrivacy: () => void;
}) {
  const [settings, setSettings] = useState<Settings>({ ...initial });
  const [goal, setGoal] = useState(initialGoal);
  const [name, setName] = useState(initialName);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [, setFlagVersion] = useState(0);
  useEffect(() => flags.subscribe(() => setFlagVersion((value) => value + 1)), [flags]);

  const mask = settings.notificationDaysMask;
  const minutes = settings.notificationTimeMinutes;
  const reminders = settings.notificationEnabled === 1;

  const set = async (key: SettingKey, enabled: boolean) => {
    try {
      await store.updateSetting(key, enabled ? 1 : 0);
      setSettings((current) => ({ ...current, [key]: enabled ? 1 : 0 }));
    } catch {
      toast('설정을 저장하지 못했어요.');
    }
  };

  const reminder = async ({ enabled, time, days }: { enabled?: boolean; time?: number; days?: number }) => {
    if (reminderBusy) return;
    const setting = enabled ?? reminders;
    const nextTime = time ?? minutes;
    const nextDays = days ?? mask;
    if (setting && nextDays === 0) {
      toast('알림 요일을 하나 이상 골라 주세요.');
      return;
    }
    setReminderBusy(true);
    try {
      const accepted = await platform.scheduleReminder(setting, nextTime, nextDays);
      if (setting && !accepted) {
        await platform.scheduleReminder(false, nextTime, nextDays);
        toast('알림을 켜려면 기기에서 알림 권한을 허용해 주세요.');
      }
      const values = {
        notificationEnabled: setting && accepted ? 1 : 0,
        notificationTimeMinutes: nextTime,
        notificationDaysMask: nextDays,
      };
      await store.db.transaction(async (db) => {
        for (const [key, value] of Object.entries(values)) {
          await store.updateSetting(key as SettingKey, value, db);
        }
      });
      setSettings((current) => ({ ...current, ...values }));
    } catch {
      toast('알림 설정을 저장하지 못했어요.');
    } finally {
      setReminderBusy(false);
    }
  };

  const pickTime = async () => {
    const picked = await showDialog<number>((done) => <TimeDialog initial={minutes} close={done} />);
    if (picked != null) await reminder({ time: picked });
  };

  const rename = async () => {
    const value = await showDialog<string>((done) => <NameDialog initial={name} close={done} />);
    if (value == null) return;
    try {
      await store.changeName(value);
      setName(value);
    } catch {
      toast('이름을 저장하지 못했어요.');
    }
  };

  const changeGoal = async () => {
    const picked = await showDialog<number>((done) => <GoalDialog initial={goal} close={done} />);
    if (picked == null || picked === goal) return;
    try {
      await store.changeGoal(picked);
      setGoal(picked);
    } catch {
      toast('주간 목표를 저장하지 못했어요.');
    }
  };

  const clear = async () => {
    if (deleting) return;
    if (!(await confirm('전체 운동 데이터를 삭제할까요?', '메이트, 루틴, 기록과 설정이 삭제돼요. 구매 권한은 유지돼요.', '계속'))) return;
    if (!(await confirm('한 번 더 확인해 주세요', '삭제한 데이터는 복원할 수 없어요.', '전체 삭제'))) return;
    setDeleting(true);
    try {
      await platform.scheduleReminder(false, minutes, mask);
      await store.clear();
      close();
    } catch {
      setDeleting(false);
      toast('데이터를 삭제하지 못했어요.');
    }
  };

  const toggle = (title: string, key: SettingKey) => (
    <SwitchRow title={title} value={settings[key] === 1} onChange={(enabled) => void set(key, enabled)} />
  );

  return (
    <Screen title="설정" onBack={close}>
      <PageList>
        <Panel>
          {toggle('효과음', 'soundEnabled')}
          {toggle('음성', 'voiceEnabled')}
          {toggle('진동', 'vibrationEnabled')}
          {toggle('카운트다운 효과음', 'countdownSoundEnabled')}
          {toggle('화면 꺼짐 방지', 'keepScreenOn')}
        </Panel>
        <Panel style={{ gap: 6 }}>
          <SwitchRow
            title="운동 알림"
            value={reminders}
            disabled={reminderBusy}
            onChange={(enabled) => void reminder({ enabled })}
          />
          <Button variant="outlined" icon="🕖" label={timeLabel(minutes)} disabled={reminderBusy} onPress={pickTime} />
          <Wrap gap={6}>
            {weekdaysKo.map((day, i) => (
              <Button
                key={day}
                variant="outlined"
                selected={(mask & (1 << i)) !== 0}
                label={day}
                disabled={reminderBusy}
                onPress={() => void reminder({ days: mask ^ (1 << i) })}
              />
            ))}
          </Wrap>
        </Panel>
        <Panel padding={0}>
          <ListItem title="주간 목표 변경" subtitle={`주 ${goal}회 · 변경은 다음 주부터 적용돼요`} trailing="›" onPress={changeGoal} />
          <ListItem title="메이트 이름 변경" subtitle={name} trailing="›" onPress={rename} />
          <ListItem title="개인정보처리방침" trailing="›" onPress={openPrivacy} />
          <ListItem title="전체 데이터 삭제" onPress={deleting ? undefined : clear} />
          <ListItem title="앱 버전" trailing="1.0.0" />
        </Panel>
        {__DEV__ ? (
          <Panel>
            <Text style={type.subtitle}>개발 설정</Text>
            <SwitchRow title="PRO 기능 표시" value={flags.proEnabled} onChange={(value) => flags.setDebugPro(value)} />
            <SwitchRow title="운동 시계 20배" value={flags.accelerated} onChange={(value) => flags.accelerate(value)} />
            <Button
              variant="outlined"
              label="테스트 PRO 부여"
              onPress={async () => {
                await fakePurchase.purchase();
                if (fakePurchase.owned) toast('개발 빌드용 PRO 권한을 부여했어요.');
              }}
            />
          </Panel>
        ) : null}
      </PageList>
    </Screen>
  );
}

function NameDialog({ initial, close }: { initial: string; close: (value?: string) => void }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    if (value.trim().length === 0) {
      setError('이름을 1~10자로 입력해 주세요.');
      return;
    }
    close(value.trim());
  };
  return (
    <DialogFrame
      title="메이트 이름 변경"
      actions={
        <>
          <Button variant="text" label="취소" onPress={() => close()} />
          <Button label="저장" onPress={save} />
        </>
      }
    >
      <Field
        label="곰 이름"
        value={value}
        autoFocus
        maxLength={10}
        error={error}
        helper={`${value.length}/10`}
        onChangeText={(text) => {
          setValue(text);
          setError(null);
        }}
        onSubmitEditing={save}
      />
    </DialogFrame>
  );
}

function GoalDialog({ initial, close }: { initial: number; close: (value?: number) => void }) {
  const [goal, setGoal] = useState(initial);
  return (
    <DialogFrame
      title="주간 목표 변경"
      actions={
        <>
          <Button variant="text" label="취소" onPress={() => close()} />
          <Button label="저장" onPress={() => close(goal)} />
        </>
      }
    >
      <Text style={type.body}>다음 주부터 적용돼요.</Text>
      <Wrap gap={6}>
        {[1, 2, 3, 4, 5, 6, 7].map((count) => (
          <Button key={count} variant="outlined" selected={goal === count} label={`주 ${count}회`} onPress={() => setGoal(count)} />
        ))}
      </Wrap>
    </DialogFrame>
  );
}

function TimeDialog({ initial, close }: { initial: number; close: (value?: number) => void }) {
  const [hour, setHour] = useState(pad(Math.floor(initial / 60)));
  const [minute, setMinute] = useState(pad(initial % 60));
  const h = /^\d{1,2}$/.test(hour) ? Number(hour) : -1;
  const m = /^\d{1,2}$/.test(minute) ? Number(minute) : -1;
  const valid = h >= 0 && h <= 23 && m >= 0 && m <= 59;
  return (
    <DialogFrame
      title="알림 시간"
      actions={
        <>
          <Button variant="text" label="취소" onPress={() => close()} />
          <Button label="저장" disabled={!valid} onPress={() => close(h * 60 + m)} />
        </>
      }
    >
      <Row style={{ gap: 12, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
        <Field
          label="시 (0~23)"
          value={hour}
          keyboardType="number-pad"
          maxLength={2}
          error={h < 0 || h > 23 ? '0~23' : null}
          onChangeText={(text) => setHour(text.replace(/\D/g, ''))}
        />
        </View>
        <View style={{ flex: 1 }}>
        <Field
          label="분 (0~59)"
          value={minute}
          keyboardType="number-pad"
          maxLength={2}
          error={m < 0 || m > 59 ? '0~59' : null}
          onChangeText={(text) => setMinute(text.replace(/\D/g, ''))}
        />
        </View>
      </Row>
    </DialogFrame>
  );
}

export function PrivacyPage({ close }: { close: () => void }) {
  return (
    <Screen title="개인정보처리방침" onBack={close}>
      <PageList>
        <Text style={type.body}>운메이트는 회원가입 없이 사용할 수 있어요.</Text>
        <Text style={type.body}>
          메이트 이름, 설정, 운동 기록, 성장 정보와 앱 내 이용 이벤트는 이 기기에 저장돼요. 이용 이벤트에는 이름이나 건강 정보를 담지 않아요.
        </Text>
        <Text style={type.body}>운메이트는 자체 서버로 데이터를 보내지 않아요. 음성 안내는 기기의 음성 엔진을 사용해요.</Text>
        <Text style={type.body}>
          스토어 결제를 사용하는 경우 Google Play가 결제를 처리해요. 전체 데이터 삭제는 운동 데이터에 적용되며 구매 권한은 유지돼요.
        </Text>
      </PageList>
    </Screen>
  );
}
