# 02 — 매일 시간대(daily_window) upcoming 평가 및 내일 예정·보조줄 표기

**Spec:** [spec.md](../spec.md)

**What to build:** 매일 시간대 기반(`daily_window`) 권장·제한 규칙이 지정 시간대 밖일 때도 다음 `daily_start` 도래 시각(`nextAtMs`)을 계산해 `upcoming`으로 평가하고, `다음 규칙` UI에서 다음 날 예정 시각을 `내일 HH:MM 예정`(2일 이상 뒤는 `M/D HH:MM 예정`)으로 표기하며 펼침 목록 항목 하단에 `매일 {daily_start} ~ {daily_end} · {남은 시간} 남음` 보조줄을 표시합니다.

**Blocked by:** 01-next-rules-bar-and-restricted-elapsed

**Status:** ready-for-agent

- [ ] `daily_window` 규칙(`recommended` 및 `restricted`)이 유효한 `daily_start !== daily_end`를 가지며 현재 로컬 시각이 `[daily_start, daily_end)` 밖일 때(비활성·고아 대상·대상 `Active Timer` 실행 중 제외) `upcoming`으로 평가됩니다.
- [ ] `daily_window`의 `nextAtMs`가 현재 로컬 시각이 `daily_start` 이전이면 오늘의 `daily_start`, `daily_start` 이상이면 내일의 `daily_start`로 계산됩니다(당일 구간 및 자정 넘김 구간 모두 포함).
- [ ] `다음 규칙` 요약 바와 펼침 목록에서 `nextAtMs`의 로컬 날짜가 오늘이면 `HH:MM 예정`, 내일이면 `내일 HH:MM 예정`, 2일 이상 뒤면 `M/D HH:MM 예정`으로 표시됩니다.
- [ ] `다음 규칙` 펼침 목록의 `daily_window` 항목 하단에 `매일 {daily_start} ~ {daily_end} · {남은 시간} 남음` 보조줄이 표시됩니다(`elapsed_interval` 항목은 기존 `기준: ...` 보조줄 유지).
- [ ] 사전 합의된 프론트엔드 평가 엔진 및 `App`/가이드 테스트 심으로 당일·내일 넘김·자정 넘김·유효하지 않은 시간대(`inactive`) 및 UI 표기를 검증합니다.
