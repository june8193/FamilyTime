# 02 — 세부 필터 기반 일과 규칙 평가 엔진 및 수면 프리셋 갱신

**Spec:** [spec.md](../spec.md)

**What to build:** 클라이언트 일과 규칙 평가 엔진이 각 기준 `Activity Type`의 가장 최근 `Entry`를 `source_activity_filters`와 대조해 평가하도록 확장하고, 1클릭 추천 프리셋의 `낮잠 깨시`와 `밤잠 권장`을 `수면(밤잠)`·`수면(낮잠)` 세부 필터 기반으로 갱신합니다.

**Blocked by:** 01-source-detail-filters-schema-and-api

**Status:** ready-for-agent

- [ ] `elapsed_interval` 규칙 평가 시 각 기준 `Activity Type`의 삭제되지 않은 가장 최근 `Entry`를 찾고, 해당 활동에 `source_activity_filters`가 있으면 최신 `Entry.details`가 일치할 때만 기준 시각 후보로 채택합니다.
- [ ] `수면(낮잠)` 기준 규칙에서 가장 최근 `수면` `Entry`가 `밤잠`으로 바뀌면 이전 낮잠 기준 규칙이 자동으로 `inactive`로 평가됩니다.
- [ ] 단일 필드 내 다중 선택 값은 OR로, 서로 다른 필드 간 조건은 AND로 매칭하며, 유효하지 않거나 누락된 세부 필드 값은 예외 없이 비매칭으로 안전 처리합니다.
- [ ] `Active Timer` 진행 중 억제 동작은 기존과 동일하게 대상 `Activity Type` 단위로 유지됩니다.
- [ ] 추천 프리셋 `낮잠 깨시`는 기준 `수면(밤잠)` 종료 후 `120~180분`(`07:00~19:00`), `밤잠 권장`은 기준 `수면(낮잠)` 종료 후 `180~240분`(`16:00~22:00`)의 `elapsed_interval` 페이로드로 생성되며, 프론트엔드 평가 및 앱 테스트 심으로 검증합니다.
