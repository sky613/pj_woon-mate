import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { leaf, type } from '../../app/theme';
import { Button, PageList, Panel, Screen } from '../../app/ui';
import type { PurchaseRepository, StoreStatus } from '../../core/purchases';
import type { WorkoutStore } from '../workout/store';

const statusText: Record<StoreStatus, string> = {
  idle: '스토어 상품을 확인하고 있어요.',
  loading: '스토어 상품을 확인하고 있어요.',
  unavailable: '이 기기에서 스토어 상품을 확인할 수 없어요.',
  requesting: '결제 확인을 기다리고 있어요.',
  pending: '결제 확인을 기다리고 있어요.',
  success: '구매가 처리됐어요.',
  cancelled: '구매가 취소됐어요.',
  failed: '스토어 요청을 처리하지 못했어요.',
  restoring: '구매 내역을 확인 중이에요.',
  restored: '',
  ready: '평생 이용권',
};

export function PremiumPage({
  repository,
  store,
  isPro,
  close,
}: {
  repository: PurchaseRepository;
  store: WorkoutStore;
  isPro: boolean;
  close: () => void;
}) {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const unsubscribe = repository.subscribe(() => setVersion((value) => value + 1));
    void store.event('premium_viewed').catch(() => undefined);
    void repository.refresh();
    return unsubscribe;
  }, [repository, store]);

  const status = repository.status;
  const waiting = status === 'loading' || status === 'requesting' || status === 'pending' || status === 'restoring';
  const price = repository.localizedPrice;
  return (
    <Screen title="운메이트 PRO" onBack={close}>
      <PageList>
        <Panel color={leaf}>
          <Text style={{ fontSize: 34 }}>🏅</Text>
          <Text style={type.headline}>루틴을 제한 없이 저장해요</Text>
          <Text style={type.body}>한 번 구매로 나만의 루틴 저장 개수를 늘릴 수 있어요.</Text>
        </Panel>
        {isPro ? (
          <Text style={type.body}>PRO 사용 중</Text>
        ) : (
          <>
            <Text style={type.body}>
              {status === 'restored'
                ? repository.owned
                  ? '보유 구매가 확인됐어요.'
                  : '보유 구매가 없어요.'
                : statusText[status]}
            </Text>
            {price != null ? (
              <Button
                label={`${price} 구매하기`}
                disabled={waiting || repository.owned}
                onPress={async () => {
                  await store.event('purchase_started').catch(() => undefined);
                  await repository.purchase();
                }}
              />
            ) : null}
          </>
        )}
        <Button variant="outlined" label="구매 복원" disabled={waiting} onPress={() => void repository.restore()} />
        {status === 'unavailable' || status === 'failed' ? (
          <Button variant="text" label="상품 다시 확인" onPress={() => void repository.refresh()} />
        ) : null}
      </PageList>
    </Screen>
  );
}
