# 04 — 통계 차트, 24시간 일과 블록 및 오늘의 요약 색상 연동

**Spec:** [spec.md](../spec.md)

**What to build:** 통계 API의 `RoutineBlockItem`에 선택적 `subtype`을 포함시키고, `StatsDashboard`, `RoutineBlockStrip`, `TodaySummaryCard`의 24시간 일과 블록·범례 및 일별 수면·분유·기저귀 막대 차트에 커스터마이징된 활동/세부 유형 색상을 연동합니다.

**Blocked by:** `01-palette-extension-and-color-overrides-api`

**Status:** ready-for-agent

- [ ] 백엔드 통계 응답의 `RoutineBlockItem`에 선택적 `subtype` 필드(`밤잠`/`낮잠`, `소변`/`대변`/`혼합`, `좌`/`우` 등)를 포함해 반환한다.
- [ ] `RoutineBlockStrip`과 범례(`StatsDashboard`, `TodaySummaryCard`)가 `Activity Type` 목록의 대표 색상 및 세부 유형 색상 오버라이드를 반영하여 블록과 범례 색상을 렌더링한다.
- [ ] 일별 수면 추이(`밤잠`/`낮잠`) 및 일별 분유량 추이 막대 차트가 커스터마이징된 색상을 사용한다.
- [ ] 일별 기저귀 추이(`소변`/`대변`/`혼합`) 막대 차트는 해당 세부 유형 색상이 커스터마이징된 경우 그 색상을 사용하고, 미지정 상태에서는 기존 3색 구분(`teal`/`amber`/`purple`)을 유지한다.
- [ ] 백엔드 통계 API 테스트와 프론트엔드 `StatsDashboard`·`RoutineBlockStrip`·`TodaySummaryCard` 테스트가 통과한다.
