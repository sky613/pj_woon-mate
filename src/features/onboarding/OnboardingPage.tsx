import { useState } from 'react';
import { Text } from 'react-native';

import { type } from '../../app/theme';
import { Button, Field, Gap, PageList, ProgressBar, Screen, SwitchRow, toast, Wrap } from '../../app/ui';
import { BearScene } from '../character/BearScene';

export const goalNames: Record<string, string> = {
  habit: '운동 습관 만들기',
  stamina: '체력 기르기',
  strength: '근력 운동',
  gentle: '가볍게 몸 움직이기',
};

export const weekdaysKo = ['월', '화', '수', '목', '금', '토', '일'];

export type Onboard = (goal: string, weekly: number, name: string, reminders: boolean) => Promise<void>;

export function OnboardingPage({ finish }: { finish: Onboard }) {
  const [step, setStep] = useState(0);
  const [weekly, setWeekly] = useState(3);
  const [goal, setGoal] = useState('habit');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [alert, setAlert] = useState(false);
  const [restNotice, setRestNotice] = useState(false);
  const [busy, setBusy] = useState(false);

  const week = (value: number) => {
    setWeekly(value);
    if (value >= 6 && !restNotice) {
      setRestNotice(true);
      toast('쉬는 날도 성장의 일부예요');
    }
  };

  const submit = async () => {
    if (busy) return;
    if (name.trim().length === 0) {
      setNameError('이름을 1~10자로 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      await finish(goal, weekly, name.trim(), alert);
    } catch {
      toast('메이트를 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="운메이트" onBack={step === 0 || busy ? undefined : () => setStep(step - 1)}>
      <PageList>
        <ProgressBar value={(step + 1) / 4} height={5} />
        {step === 0 ? (
          <>
            <Gap size={0} />
            <BearScene motion="Wave" height={235} />
            <Text style={type.display}>{'오늘도 우리 같이\n운동하자.'}</Text>
            <Text style={type.bodyLarge}>나만의 운동 리듬에 맞춰 곰 메이트와 함께 움직여요.</Text>
          </>
        ) : step === 1 ? (
          <>
            <Text style={type.headline}>어떤 운동을 함께할까요?</Text>
            {Object.entries(goalNames).map(([key, label]) => (
              <Button
                key={key}
                variant="outlined"
                align="left"
                selected={goal === key}
                icon={goal === key ? '●' : '○'}
                label={label}
                onPress={() => setGoal(key)}
              />
            ))}
          </>
        ) : step === 2 ? (
          <>
            <Text style={type.headline}>한 주에 며칠 만날까요?</Text>
            <Wrap>
              {[1, 2, 3, 4, 5, 6, 7].map((count) => (
                <Button
                  key={count}
                  variant="outlined"
                  selected={weekly === count}
                  label={`주 ${count}회`}
                  onPress={() => week(count)}
                />
              ))}
            </Wrap>
          </>
        ) : (
          <>
            <BearScene motion="Wave" height={165} />
            <Text style={type.headline}>메이트 이름을 지어 주세요</Text>
            <Field
              label="곰 이름"
              placeholder="예: 모리"
              value={name}
              maxLength={10}
              returnKeyType="done"
              error={nameError}
              helper={`${name.length}/10`}
              onChangeText={(text) => {
                setName(text);
                setNameError(null);
              }}
              onSubmitEditing={submit}
            />
            <SwitchRow
              title="운동 알림 받기"
              subtitle="매일 오후 7시 · 설정에서 변경할 수 있어요"
              value={alert}
              onChange={setAlert}
            />
          </>
        )}
        <Gap size={0} />
        <Button
          disabled={busy}
          label={step === 0 ? '시작하기' : step === 3 ? '메이트 만나기' : '다음'}
          onPress={step === 3 ? submit : () => setStep(step + 1)}
        />
      </PageList>
    </Screen>
  );
}
