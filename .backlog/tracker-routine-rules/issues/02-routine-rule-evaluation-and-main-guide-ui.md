# 02 — 일과 규칙 평가 엔진 및 메인 기록 화면(방안 A) 구현

**Spec:** [spec.md](../spec.md)

**What to build:** 백엔드에서 조회한 일과 규칙과 현재 `Entry`·`Active Timer` 상태를 기반으로 각 규칙의 상태(`inactive`, `upcoming`, `active`, `overdue`, `restricted`)를 실시간 평가하고, 메인 기록 화면에 **방안 A** UI(경과 요약 배너 아래 전용 일과 가이드 영역 + 접기/펼치기 다음 권장 요약 + 빠른 기록 버튼 `권장`/`초과`/`제한` 배지 및 강조 링 연동)와 SSE 실시간 갱신을 구현합니다.

**Blocked by:** 01-routine-rules-schema-and-api

**Status:** ready-for-agent

- [ ] 클라이언트 평가 로직이 경과 시간(`start` / `end_or_start` 기준 시각, `upcoming`·`active`·`overdue`·`restricted` 전이, 선택적 `active_window` 필터)과 하루 고정 시간대(자정 넘김 `start > end` 포함)를 로컬 타임존 기준으로 정확히 계산합니다.
- [ ] 규칙이 비활성(`is_enabled === false`)이거나 대상 활동의 `Active Timer`가 진행 중이면 해당 규칙의 강조가 자동으로 억제(`inactive`)됩니다.
- [ ] 1분 주기 타이머 및 `Entry`/`Active Timer`/SSE(`routine_rules_updated`) 변경 시 일과 가이드와 빠른 기록 버튼 배지가 즉시 재평가·갱신됩니다.
- [ ] 평상시(`upcoming`만 존재)에는 접기/펼치기 가능한 다음 권장 요약 바가 표시되고, 조건 도달 시 `권장`/`초과`/`제한` 색상 카드가 표시됩니다.
- [ ] 빠른 기록 버튼에 `restricted` > `overdue` > `active` 우선순위로 배지와 강조 링이 표시되며, `제한` 상태에서도 버튼 클릭 시 기록 입력 자체는 차단되지 않습니다.
- [ ] 프론트엔드 App/Tracker Page 테스트 심(fake timers + mocked HTTP/SSE)으로 모든 상태 전이와 방안 A UI 동작을 검증합니다.
