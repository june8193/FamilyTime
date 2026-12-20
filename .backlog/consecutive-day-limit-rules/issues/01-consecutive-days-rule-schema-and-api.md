# 01 — 연속 사용일 제한 규칙(consecutive_days) 스키마·API 및 장기 이력 조회

**Spec:** [spec.md](../spec.md)

**What to build:** `RoutineRule` 모델·Alembic 마이그레이션·요청/응답 스키마·라우터에 `rule_type="consecutive_days"`, `max_consecutive_days`(1~90), `rest_days`(1~90)를 추가하고, 페이지네이션 밖의 과거 이력을 제공하는 읽기 전용 장기 이력 조회 엔드포인트까지 백엔드 계약을 완성합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Alembic 마이그레이션으로 `routine_rules` 테이블에 nullable 정수 컬럼 `max_consecutive_days`와 `rest_days`가 추가되며 기존 규칙 데이터와 하위 호환됨
- [ ] `POST`/`PATCH` 요청에서 `consecutive_days` 규칙의 필수 조건(`intent="restricted"`, `source_activity_type_ids` ≥ 1, `1 <= max_consecutive_days <= 90`, `1 <= rest_days <= 90`)과 금지 필드(`target_activity_filters`는 `{}`, `target_count`/`anchor`/`min_minutes`/`max_minutes`/`active_window_*`/`daily_*`는 `null`)가 검증됨
- [ ] `consecutive_days`에서 `intent="recommended"` 요청 및 `elapsed_interval`/`daily_window`/`count_interval`에서 `max_consecutive_days` 또는 `rest_days` 설정 시 `422`로 거부됨
- [ ] `source_activity_filters` 및 선택적 `target_activity_type_ids`에 대해 기존 `Activity Type` 소속·활성 여부·허용 `select` 옵션 검증이 동일하게 적용됨
- [ ] `GET /api/trackers/{tracker_id}/routine-rules/history` 엔드포인트가 `Tracker` 멤버(`Owner`/`Editor`/`Viewer`)에게 활성 `consecutive_days` 규칙의 필요 조회 기간 내 대상 활동 미삭제 `Entry` 목록을 반환하고, 해당 규칙이 없으면 빈 목록을 반환하며, 미할당 사용자에게는 `404`를 반환함
- [ ] `Tracker Role` RBAC(`Owner`/`Editor` 쓰기, `Viewer` `403`, 미할당 `404`) 및 SSE `routine_rules_updated` 브로드캐스트가 정상 동작하고 백엔드 테스트가 통과함
