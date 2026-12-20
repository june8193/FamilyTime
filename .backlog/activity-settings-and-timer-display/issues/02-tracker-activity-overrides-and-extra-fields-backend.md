# 02 — 트래커별 활동 오버라이드·추가 필드·AI 복사 백엔드 API

**Spec:** [spec.md](../spec.md)

**What to build:** `Tracker`별 기본 `Activity Type` 오버라이드(이름, `supports_timer`, `is_active`, `copy_previous_entry`, 추가 커스텀 필드 스키마)와 커스텀 `Activity Type`의 `copy_previous_entry` 저장을 위한 DB 마이그레이션, 통합 수정 API, 병합 스키마 기반 `Entry`/프리셋 검증, 그리고 변경된 이름·추가 필드가 반영되는 AI 복사 포매터를 구현합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `Tracker`별 기본 활동 오버라이드 테이블(`tracker_id`, `activity_type_id`, `name`, `supports_timer`, `is_active`, `copy_previous_entry`, `extra_field_schema`)과 커스텀 활동 `copy_previous_entry` 컬럼을 추가하는 Alembic 마이그레이션이 적용되며, 다른 `Tracker`의 기본 활동에 영향을 주지 않고 격리된다.
- [ ] `PATCH /api/trackers/{tracker_id}/activity-types/{activity_type_id}`가 기본 활동(오버라이드 저장)과 커스텀 활동 모두에서 `name`, `supports_timer`, `is_active`, `copy_previous_entry`, `color`, `field_schema` 수정을 지원한다(`Owner`/`Editor` 허용, `Viewer` `403`).
- [ ] 기본 활동의 추가 커스텀 필드가 핵심 기본 필드 키와 충돌하면 `422`로 거부하며, 핵심 기본 필드 검증·통계 집계·세부 색상·일과 규칙 필터는 그대로 유지된다.
- [ ] 진행 중인 `Active Timer`가 있는 활동의 `supports_timer`를 `false`로 끄려 하면 `409 Conflict`로 차단하고, `is_active: false`로 비활성화한 기본 활동은 활성 활동 목록과 신규 기록 생성에서 제외되되 기존 기록 조회·통계는 유지된다.
- [ ] `GET /api/trackers/{tracker_id}` 및 `GET /api/trackers/{tracker_id}/activity-types` 응답에 오버라이드가 병합된 유효 `name`, `supports_timer`, `is_active`, `copy_previous_entry`, `field_schema`가 반환되고, `Entry` 생성·수정 및 프리셋 검증이 기본 핵심 필드 + 추가 커스텀 필드를 모두 수용한다.
- [ ] AI 복사 마크다운 생성 시 전용 포매터가 있는 기본 활동(육아·운동 포함)도 변경된 활동 이름과 추가 커스텀 필드 값을 함께 출력한다.
- [ ] 백엔드 마이그레이션·API·검증·AI 복사 테스트가 모두 통과한다.
