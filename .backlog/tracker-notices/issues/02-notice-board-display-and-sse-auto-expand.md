# 02 — 기록 화면 상단 공지 박스(안 A), 접기/펼치기 및 SSE 자동 펼침

**Spec:** [spec.md](../spec.md)

**What to build:** 메인 기록 화면의 `Tracker` 헤더 바로 아래에 안 A 상단 컴팩트 공지 박스를 렌더링하고, 기기별 접기/펼치기(`localStorage`) 및 0건 상태 처리, SSE `notices_updated`와 포그라운드 재동기화 시 실시간 갱신 및 추가·수정 감지 시 접힘 자동 해제가 동작하도록 구현합니다.

**Blocked by:** 01-tracker-notices-api-and-sse

**Status:** ready-for-agent

- [ ] 트래커 스냅샷 조회 및 SSE 구독에 공지 목록 조회와 `notices_updated` 이벤트 리스너가 통합되어, 타 `Member`의 변경 및 포그라운드 복귀(`visibilitychange`/`online`) 시 즉시 최신 목록으로 갱신된다.
- [ ] 공지가 1건 이상일 때 `Tracker` 헤더 바로 아래(경과 요약 배너 위)에 상단 공지 박스가 기본 펼침 상태로 표시되며, 모든 항목의 `[주의]`/`[안내]` 배지와 줄바꿈이 유지된 `content`가 탭 없이 바로 보인다.
- [ ] 공지 박스 헤더를 클릭해 접기/펼치기를 전환할 수 있고(접힘 시 첫 공지 1줄 요약 + `외 N건` 표시), 접힘 상태가 트래커별 `localStorage`에 유지된다.
- [ ] 공지를 접어둔 상태에서 SSE 또는 재동기화로 새 공지 추가나 기존 공지 수정이 감지되면 접힘 상태가 자동으로 해제되어 공지 박스가 다시 펼쳐진다.
- [ ] 공지가 0건일 때 공지 박스는 숨겨지고, `Owner`/`Editor`에게만 `Tracker` 헤더 우측에 `+ 공지` 버튼이 표시된다(`Viewer`에게는 비노출).
- [ ] `largeTextMode` 및 모바일 좁은 화면에서 텍스트 넘침 없이 가독성을 유지하며, 사전 합의된 프론트엔드 테스트 심(`Vitest` + RTL with mocked HTTP & `EventSource`)으로 모든 동작을 검증한다.
