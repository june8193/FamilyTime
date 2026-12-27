# 01 — 큰글씨 모드 완전 삭제

**Spec:** [spec.md](../spec.md)

**What to build:** 앱 내부 `큰 글씨 모드` 상태, `localStorage` 키, 설정 스위치 UI, 전용 CSS 변수·셀렉터, 하위 뷰 prop drilling 및 삼항 폰트 분기, 관련 테스트 검증을 완전히 삭제한다. 단 iOS 입력 자동 줌 방지 규칙(`max(1rem, 1em)`), `meta[name="text-scale"]`, 모바일 줄바꿈 방어 클래스는 유지한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 프로덕션 코드 14개 파일 및 테스트 10개 파일(총 24개 파일 기준)에서 `largeTextMode`, `LARGE_TEXT_STORAGE_KEY`, `data-large-text`, `--ft-text-scale`, `큰 글씨 모드` 참조가 완전히 제거된다.
- [ ] iOS Safari 입력 포커스 자동 확대 방지(`max(1rem, 1em)`), `<meta name="text-scale" content="scale">`, `min-w-0`/`flex-wrap`/`break-words` 줄바꿈 방어 코드는 그대로 유지된다.
- [ ] 프론트엔드 타입체크, 린트, 전체 테스트가 통과한다.
