# 02 — 트래커 공지 관리 드래그 앤 드랍 순서 변경

**Spec:** [spec.md](../spec.md)

**What to build:** `TrackerNoticesManager`에 공통 정렬 프리미티브(`SortableList`)를 적용해 기존 `↑`/`↓` 버튼을 제거하고, 전용 드래그 핸들(`⋮⋮`) 및 키보드(`ArrowUp`/`ArrowDown`) 정렬 시 낙관적 UI 반영과 `PUT /api/trackers/{tracker_id}/notices/reorder` 저장·실패 롤백을 구현합니다.

**Blocked by:** 01-sortable-list-primitive-and-quick-order-modal

**Status:** ready-for-agent

- [ ] `TrackerNoticesManager` 각 `Notice` 항목에 전용 드래그 핸들(`⋮⋮`)을 배치하고 기존 `위로 이동`(`↑`)/`아래로 이동`(`↓`) 버튼을 제거한다.
- [ ] 드롭 또는 키보드(`ArrowUp`/`ArrowDown`) 이동 시 목록 순서를 낙관적으로 즉시 반영하고 `PUT /api/trackers/{tracker_id}/notices/reorder`를 호출한다.
- [ ] API 호출 실패 시 이전 순서로 롤백하고 에러 메시지를 표시한다.
- [ ] 인라인 수정 모드(`editingId !== null`)이거나 요청 진행 중(`busy`)일 때는 드래그 및 키보드 이동을 비활성화한다.
- [ ] 인라인 `수정`·`삭제` 버튼 클릭이 드래그와 간섭하지 않고 정상 동작하며, `role="status"` 이동 안내가 제공된다.
- [ ] `TrackerNoticeManagement` 관련 Vitest + RTL 테스트를 드래그/키보드 정렬 및 롤백 검증 기준으로 업데이트하고 모두 통과시킨다.
