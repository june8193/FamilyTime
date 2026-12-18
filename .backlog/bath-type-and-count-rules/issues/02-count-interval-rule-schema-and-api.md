# 02 — 횟수 누적 일과 규칙(count_interval) 스키마·마이그레이션 및 API

**Spec:** [spec.md](../spec.md)

**What to build:** `RoutineRule` 모델·Alembic 마이그레이션·요청/응답 스키마·라우터에 `rule_type="count_interval"`, `target_activity_filters`(JSON, 기본 `{}`), `target_count`(1~99)를 추가하고, 생성·조회·부분 수정·정렬·삭제·교차 검증·`Tracker Role` RBAC·SSE 브로드캐스트까지 백엔드 계약을 완성합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Alembic 마이그레이션으로 `routine_rules` 테이블에 `target_activity_filters`(기본 `{}`)와 `target_count`(nullable) 컬럼이 추가되며 기존 `elapsed_interval`/`daily_window` 데이터와 하위 호환됨
- [ ] `POST`/`PATCH` 요청에서 `count_interval` 규칙의 필수 필드(`source_activity_type_ids` ≥ 1, `target_activity_type_ids` ≥ 1, `1 <= target_count <= 99`)와 금지 필드(`anchor`, `min_minutes`, `max_minutes`, `daily_start`, `daily_end`는 `null`)가 검증됨
- [ ] `target_activity_filters`가 `target_activity_type_ids` 소속 여부 및 각 `Activity Type`의 허용 `select` 필드·옵션으로 검증되며, 중복 제거 및 빈 옵션 배열 거부가 적용됨
- [ ] `source`와 `target`의 활동 ID 집합 및 정규화된 세부 필터가 완전히 동일한 경우 `422`로 거부됨
- [ ] `elapsed_interval`/`daily_window` 규칙에서 `target_activity_filters`가 비어 있지 않거나 `target_count`가 `null`이 아니면 `422`로 거부됨
- [ ] `Tracker Role` RBAC(`Owner`/`Editor` 쓰기, `Viewer` `403`, 미할당 `404`) 및 SSE `routine_rules_updated` 브로드캐스트가 정상 동작하고 백엔드 API 테스트가 통과함
