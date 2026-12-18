# 01 — 다음 규칙 바 상시 표시 및 경과 시간 제한 규칙 upcoming 지원

**Spec:** [spec.md](../spec.md)

**What to build:** 일과 가이드의 `다음 권장` 바를 `다음 규칙`으로 명칭 변경하고, 예정(`upcoming`) 규칙이 1개 이상 있으면 활성 카드(`권장`·`초과`·`제한`)가 표시 중일 때도 활성 카드 아래에 항상 함께 표시되도록 변경합니다. 동시에 경과 시간 기반(`elapsed_interval`) 제한(`restricted`) 규칙도 `min_minutes` 도달 전에 `upcoming`으로 평가하고, 접힌 요약 바와 펼침 목록 항목 모두에 `권장`/`제한` 배지를 표시합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 경과 시간 기반(`elapsed_interval`) 규칙에서 `elapsedMinutes < min_minutes`일 때 `recommended`뿐 아니라 `restricted` 규칙도 `upcoming` 상태로 평가되고 `nextAtMs`가 계산됩니다(`max_minutes` 초과 시 `restricted`는 기존처럼 `inactive`, `active_window` 밖·대상 `Active Timer` 실행 중도 `inactive`).
- [ ] 빠른 기록 버튼 배지 매핑(`buildQuickActionStatusMap`)은 `upcoming` 상태의 제한·권장 규칙을 무시하고 기존처럼 `restricted > overdue > active`만 반영합니다.
- [ ] 일과 가이드 영역의 `다음 권장` 라벨이 `다음 규칙`으로 변경됩니다.
- [ ] 예정(`upcoming`) 규칙이 1개 이상이면 활성 카드(`권장`·`초과`·`제한`)가 표시 중일 때도 활성 카드 아래에 `다음 규칙` 바가 항상 함께 표시되며, 예정 규칙이 0개이면 숨겨집니다.
- [ ] `다음 규칙` 접힌 1줄 요약 바와 펼침 목록의 각 항목에 작은 `권장` / `제한` 배지가 함께 표시됩니다.
- [ ] 사전 합의된 프론트엔드 평가 엔진 및 `App`/가이드 테스트 심으로 모든 상태 전이·동시 표시·배지 렌더링·빠른 기록 비회귀를 검증합니다.
