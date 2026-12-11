# 수익화 구조

`woonmate_pro_lifetime`은 비소모성 구매 상품으로 설계했습니다. PRO에는 사용자 루틴 저장 개수 제한을 해제하는 권한이 있습니다. FREE로 돌아가면 기존 루틴을 편집할 수 있고, 기존 개수가 3개 이상인 경우 새 루틴 저장이 제한됩니다.

릴리스의 `kProEnabled`(`src/app/flags.ts`) 기본값은 false입니다. 이 값에서 앱의 PRO 진입점과 스토어 초기화가 비활성화됩니다. 개발 빌드(`__DEV__`)에서는 설정에서 PRO 화면을 표시할 수 있고, FakePurchaseRepository로 로컬 권한을 부여할 수 있습니다. 개발용 권한은 릴리스 적용 조건에서 제외됩니다.

StorePurchaseRepository는 현지화 가격, 구매 스트림, 요청 상태와 복원을 관리합니다. 활성화된 빌드는 expo-iap의 `getAvailablePurchases`로 초기 조회와 복원 과정에서 보유 구매를 다시 조회합니다. 성공한 조회에서 상품이 사라진 경우 로컬 스토어 권한을 철회합니다. 기본 verifier가 모든 스토어 구매를 미검증으로 저장하므로, 실제 결제 이벤트만으로 PRO를 부여하지 않습니다. 출시 전 권한 검증 전략과 Play Console 상품 설정이 필요합니다.
