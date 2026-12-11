# Android 빌드 및 출시

Node.js, JDK 17, Android SDK 36을 준비합니다. Android SDK 경로는 `ANDROID_HOME` 환경 변수로 지정합니다. 네이티브 프로젝트는 `app.json`에서 Expo prebuild로 생성합니다.

```sh
npm install
npm run typecheck
npx expo prebuild --platform android
npx expo run:android
```

릴리스 출시는 운영자가 application ID, 버전, 배포 서명 설정을 확정해야 합니다. 서명 자격 증명은 저장소 밖에 두고 빌드 환경에서 전달합니다. EAS Build를 사용하면 `eas build --platform android --profile production`으로 AAB를 생성할 수 있습니다.

기본 릴리스에서는 PRO 기능 플래그가 비활성화되어 있습니다. 실제 스토어 결제를 활성화하기 전에는 [외부 설정 목록](todo_external.md)의 결제 항목을 완료합니다.
