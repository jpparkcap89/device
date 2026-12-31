# 율포초 정보기기 유지보수

- 화면: `index.html` → https://device.yulpo.es.kr (GitHub Pages)
- 백엔드·DB: 구글 앱스 스크립트 + 구글 시트. `gas/Code.gs` 를 앱스 스크립트의 `Code.gs` 에 붙여 넣고 기존 배포를 새 버전으로 업데이트합니다.
- 사용자 비밀번호로 현황 보기·접수와 상태 변경·조치 입력(🔧 관리)을, 관리자 비밀번호로 연락처·사진 보기와 삭제·설정을 할 수 있습니다.
- 로그인한 화면의 QR에는 사용자 비밀번호가 들어 있어, 찍으면 비밀번호 입력 없이 들어옵니다. 사용자 비밀번호를 바꾸면 QR도 바뀌고 예전 QR은 못 씁니다.
- 비밀번호는 앱스 스크립트의 스크립트 속성 `USER_PASSWORD`, `ADMIN_PASSWORD` 에만 두고 저장소에는 올리지 않습니다.

QR 그리기: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT License, (c) 2009 Kazuhiko Arase)

일부 UI는 [Lucian UX/UI Prompt](https://lucianlabs.dev/uxui-prompt/) (MIT License, (c) 2026 Seokwoooo) #050 #080 #228 #416 #426 을 옮겨 썼습니다.
