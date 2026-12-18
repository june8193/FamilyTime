# 01 — 일과 규칙 기준 활동 세부 필터 DB 스키마 및 API 구현

**Spec:** [spec.md](../spec.md)

**What to build:** `routine_rules` 테이블에 `source_activity_filters` JSON 컬럼을 추가하고, `GET`/`POST`/`PATCH` API에서 사전 정의(`수면`, `기저귀`, `모유수유`) 및 커스텀 `select` 필드에 대한 세부 필터 영속화·정규화·교차 검증을 제공합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Alembic 마이그레이션으로 `routine_rules`에 `source_activity_filters` JSON 컬럼(기본값 `{}`)이 추가되고 기존 규칙이 빈 객체로 호환됩니다.
- [ ] `POST` 및 `PATCH`가 `source_activity_filters`를 정규화(중복 옵션 값 제거, 빈 필터 정리)하여 저장하고 `GET` 응답에 포함합니다.
- [ ] `daily_window` 규칙에 비어 있지 않은 `source_activity_filters`가 전달되거나, `source_activity_type_ids`에 없는 활동 ID가 필터 키로 전달되면 `422`를 반환합니다.
- [ ] 사전 정의(`sleep.sleep_type`, `diaper.diaper_type`, `breastfeeding.side`) 및 커스텀 `Activity Type`의 `select` 필드·옵션에 일치하지 않는 필터 키·값이나 빈 옵션 배열이 전달되면 `422`를 반환합니다.
- [ ] `PATCH` 부분 수정 시 `source_activity_type_ids`만 변경되거나 `rule_type`이 변경되어 기존 `source_activity_filters`와 불변식이 깨지는 경우에도 교차 검증으로 차단(`422`)합니다.
- [ ] 기존 `Tracker Role` RBAC(`Owner`/`Editor` 쓰기, `Viewer` `403`, 미할당 `404`)와 SSE `routine_rules_updated` 브로드캐스트가 유지됨을 FastAPI HTTP API & SSE 테스트 심으로 검증합니다.
