# 02 — Entry·Preset·RoutineRule 라우터 검증 및 조회 전환

**Spec:** [spec.md](../spec.md)

**What to build:** `entries`, `presets`, `routine_rules` 세 라우터에 중복되어 있던 `Activity Type` 조회 헬퍼(`_resolve_activity_type` 등)와 분산된 필드·프리셋·필터 검증 호출을 단일 명세 모듈로 전환합니다.

**Blocked by:** `01-activity-type-spec-module`

**Status:** ready-for-agent

- [ ] `entries` 및 `presets` 라우터가 중복된 `_resolve_activity_type` 함수 대신 명세 모듈의 `Tracker` 조회를 사용한다.
- [ ] `presets` 스키마·라우터가 독자적 `PresetFieldKind` 검증 대신 명세 모듈의 통합 프리셋 검증을 사용한다.
- [ ] `routine_rules` 라우터가 `Activity Type` ID 및 `source_activity_filters` 검증 시 명세 모듈의 조회 및 필터 도출을 사용한다.
- [ ] 기존 `test_entries_api`, `test_presets_api`, `test_routine_rules` 계약 테스트가 모두 통과한다.
