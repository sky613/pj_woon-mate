# 에셋 명세

`assets/characters/bear/bear.png`는 투명 RGBA PNG 스프라이트 시트입니다. 프레임은 64×64 px, 원점은 좌측 상단이며 인덱스는 행 우선으로 0부터 셉니다. 발 기준점은 프레임 내 (32, 59)입니다. 점프는 이 기준점에 맞춰 프레임 내부에서 표현합니다.

`assets/characters/bear/animations.json`에 `frameSize`, `columns`, `anchor`, `animations`를 저장합니다. 각 애니메이션에 `frames`가 있으며 반복 동작은 `phaseA`, `hold`, `phaseB` 배열을 추가합니다. 시간 유지형은 `hold` 배열을 루프합니다. 프레임 목록은 타이밍을 조정하려고 같은 인덱스를 여러 번 참조할 수 있습니다.

| 애니메이션 | 프레임 수 | 구간 |
| --- | ---: | --- |
| Idle, Ready, Rest, DrinkWater, Celebrate, Wave, Stretch, Wipe | 각 4 | 전체 루프 |
| Squat, PushUp, DumbbellCurl, Crunch | 각 5 | phaseA 3, hold 1, phaseB 3 |
| Plank | 4 | hold 4 |

캐릭터를 교체할 때 PNG와 JSON의 이름을 유지하면 렌더러 수정 없이 적용할 수 있습니다. 운동방 배경과 레벨 소품은 `BearScene.tsx`에서 픽셀 박스로 그립니다.

곰 원화, 사운드와 앱 아이콘(`assets/icons/bear.png`, 1024×1024)은 `python tool/generate_assets.py`로 재생성합니다. 사운드는 모노 22,050 Hz, 16-bit PCM WAV로 자체 합성했습니다. `assets/audio`의 `tick.wav`, `rep.wav`, `set.wav`, `countdown.wav`, `complete.wav`가 각 이벤트에 대응합니다. PNG와 WAV에 외부 원본을 사용하지 않았습니다.
