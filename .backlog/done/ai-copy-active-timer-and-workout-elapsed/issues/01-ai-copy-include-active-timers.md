# 01 — AI 복사에 진행 중 타이머(Active Timer) 포함

**Spec:** [spec.md](../spec.md)

**What to build:** 모든 `Category`(`babycare`, `workout`, `diet`, `general`)의 AI 복사(HTTP API 및 MCP)에서 조회 기간과 겹치는 `Active Timer`를 완료된 `Entry`와 함께 조회하여, `## 요약`에는 완료 기록 합계를 유지한 채 별도 `진행 중` 항목을 추가하고, 일별 타임라인에는 `HH:MM ~ 진행 중` 형식(자정 걸침 수면 분할 포함)으로 출력한다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] 모든 `Category`(`babycare`, `workout`, `diet`, `general`)의 AI 복사 조회 시 요청 기간(`[window_start, window_end)`)과 겹치는 `Active Timer`(`ended_at IS NULL`, `deleted_at IS NULL`)가 포함된다.
- [ ] `## 요약` 섹션의 기존 합계 수치(총 수면시간, 총 기록 건수 등)는 완료된 `Entry` 기준을 유지하고, 진행 중인 `Active Timer`가 있을 때 요약 하단에 별도 `진행 중` 줄로 시작 시각과 경과 시간이 표시된다.
- [ ] 일별 타임라인에 진행 중인 `Active Timer`가 `HH:MM ~ 진행 중` 형식과 경과 시간(예: `1시간 1분 경과`)으로 시간순 정렬되어 표시된다.
- [ ] 자정을 넘겨 진행 중인 수면(`sleep`)은 완료 수면과 동일하게 자정 기준으로 분할되어 전날 구간(`HH:MM ~ 24:00`)과 당일 구간(`00:00 ~ 진행 중`)으로 표시되며, `today` 프리셋에서는 당일 구간만 노출된다.
- [ ] 과거 날짜 `custom` 범위 등 `Active Timer` 진행 구간과 겹치지 않는 요청에는 진행 중 타이머가 노출되지 않는다.
- [ ] 기존 통계 대시보드 API는 완료된 `Entry`만 집계하는 동작을 유지하며, MCP `get_tracker_ai_copy` 도구도 HTTP API와 동일한 결과를 반환한다.
- [ ] 사전 합의된 테스트 심(`GET /api/trackers/{tracker_id}/stats/ai-copy` 및 MCP 도구 테스트)으로 위 모든 동작과 엣지 케이스가 검증된다.
