# 04 — 식단/수면 AI 복사(HTTP API 및 MCP) 수면 요약·타임라인 통합

**Spec:** [spec.md](../spec.md)

**What to build:** `diet` `Category`의 AI 복사(HTTP API 및 MCP `get_tracker_ai_copy`)를 `식단/수면 일지` 형식으로 확장하여 완료 수면 요약(총 수면시간·밤잠/낮잠), 자정 분할 완료 수면 타임라인 통합, 진행 중 수면 `Active Timer`(요약 `진행 중` 줄 및 타임라인 `HH:MM ~ 진행 중` 자정 분할)를 엔드투엔드로 제공한다.

**Blocked by:** 01-diet-sleep-activity-and-category-label

**Status:** resolved

- [ ] `diet` AI 복사(HTTP API 및 MCP `get_tracker_ai_copy`)의 문서 제목이 `# {tracker_name} 식단/수면 일지`로 출력되고, 기록이 없을 때 `- 기록된 식단·수면 내역이 없습니다.`를 출력한다.
- [ ] `## 요약` 섹션에 완료된 수면 기준 `- 총 수면시간: ... (밤잠 ... / 낮잠 ...)` 줄이 포함되며, 진행 중인 수면 `Active Timer`가 완료 수면 합계를 오염시키지 않는다.
- [ ] 일별 타임라인에서 자정(`00:00`) 분할된 완료 수면 구간(`HH:MM ~ HH:MM 수면 (밤잠/낮잠, ...)`)이 식사·간식·음주 항목과 시간순으로 통합 출력된다.
- [ ] 진행 중인 수면 `Active Timer`가 `## 요약`의 별도 `진행 중` 줄과 일별 타임라인의 `HH:MM ~ 진행 중`(자정 걸침 시 전날 `HH:MM ~ 24:00` 및 당일 `00:00 ~ 진행 중` 분할)으로 출력된다.
- [ ] Backend HTTP 및 MCP 테스트가 모든 수면·식단·진행 중 타이머 케이스를 검증하고 `babycare`, `workout`, `general` AI 복사 포맷에 회귀가 없음을 확인한다.
