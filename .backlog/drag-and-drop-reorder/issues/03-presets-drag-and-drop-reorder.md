# 03 — 빠른 입력 프리셋 관리 드래그 앤 드랍 순서 변경

**Spec:** [spec.md](../spec.md)

**What to build:** `TrackerPresetsSection`의 각 `(activity_type_id, field_key)` 프리셋 목록에 공통 정렬 프리미티브(`SortableList`)를 독립 적용해 기존 `▲`/`▼` 버튼을 제거하고, 전용 드래그 핸들(`⋮⋮`) 및 키보드 정렬 시 낙관적 UI 반영과 `PUT /api/trackers/{tracker_id}/presets/reorder` 저장·실패 롤백을 구현합니다.

**Blocked by:** 01-sortable-list-primitive-and-quick-order-modal

**Status:** ready-for-agent

- [ ] `TrackerPresetsSection`의 각 `(activity_type_id, field_key)` 프리셋 항목에 전용 드래그 핸들(`⋮⋮`)을 배치하고 기존 `▲`/`▼` 버튼을 제거한다.
- [ ] 각 필드 목록을 독립된 정렬 인스턴스로 격리하여 다른 필드나 `Activity Type` 그룹으로 드래그 이동되지 않도록 한다.
- [ ] 드롭 또는 키보드(`ArrowUp`/`ArrowDown`) 이동 시 해당 필드 목록 순서를 낙관적으로 즉시 반영하고 `PUT /api/trackers/{tracker_id}/presets/reorder`를 호출한다.
- [ ] API 호출 실패 시 해당 필드 목록만 이전 순서로 롤백하고 에러 메시지를 표시한다.
- [ ] 해당 필드가 요청 진행 중(`busy`)일 때는 드래그 및 키보드 이동을 비활성화하며, 프리셋 추가·삭제 동작은 기존과 동일하게 유지한다.
- [ ] `TrackerSettingsPresets` 관련 Vitest + RTL 테스트를 드래그/키보드 정렬, 필드 간 격리, 롤백 검증 기준으로 업데이트하고 모두 통과시킨다.
