# 아키텍처

Expo(React Native, TypeScript) 앱입니다. `src/App.tsx`는 의존성 초기화, 하단 탭, 간단한 화면 스택과 복구 시트를 관리합니다. `src/app/ui.tsx`는 공용 컴포넌트와 대화상자·시트·스낵바를 띄우는 `OverlayHost`를 제공합니다.

- `src/features/workout/routine.ts`의 컴파일러와 `engine.ts`의 엔진이 순수 TypeScript로 타임라인, 카운터 및 이벤트를 계산합니다.
- `WorkoutPage`가 주기 타이머, `AppState` 수명 주기, 피드백, 저장을 연결합니다. `src/core/platform.ts`가 expo-audio 효과음, expo-speech TTS, expo-notifications 주간 알림, expo-haptics 진동과 expo-keep-awake 화면 유지를 관리합니다.
- `BearScene`은 운동의 단계와 진행률을 받아 에셋 메타데이터에서 프레임을 고릅니다.
- `WorkoutStore`는 expo-sqlite 기본 디렉터리의 `woonmate.sqlite`를 열고 기록, 성장, 설정과 로컬 이벤트를 저장합니다. `ProgressionService`는 저장 트랜잭션에서 보상과 업적을 결정합니다.
- `EntitlementStore`는 별도의 `woonmate_purchase.sqlite`를 사용합니다. 운동 데이터 삭제는 이 파일에 접근하지 않습니다.

## 저장 규칙

expo-sqlite로 열고 `PRAGMA user_version`이 0이면 버전 1 스키마를 생성합니다. 스키마 SQL은 `src/core/database.ts`에 있습니다. 모든 쿼리는 연결별 직렬 큐를 거치며, 트랜잭션 안의 작업은 전달받은 연결을 직접 사용합니다. 버전을 올릴 때는 기존 데이터를 보존하는 순차 마이그레이션을 `LocalDatabase.open`에 추가합니다. 아직 버전 1에서 출발하는 업그레이드 경로는 없습니다.

세션은 루틴 스냅샷과 운동별 결과를 자체적으로 보관합니다. 운동 완료 기록, EXP, 업적, 스냅샷 제거를 하나의 트랜잭션에 넣습니다. `RewardLedger.rewardKey`의 UNIQUE 제약은 같은 일간·주간·업적 보상 키의 이중 지급을 방지합니다.

세션의 날짜는 운동 시작 시점의 로컬 날짜입니다. 주간 범위는 월요일부터 일요일입니다. 주간 목표는 그 주의 최초 운동 시작 시 확정합니다. 첫 운동보다 일찍 목표를 바꾸면 변경 직전 값이 이번 주에 적용됩니다.

시드 루틴과 운동 정의는 TypeScript 상수 데이터로 관리합니다. 시드 루틴을 복제해 사용자 루틴으로 저장할 수 있습니다.
