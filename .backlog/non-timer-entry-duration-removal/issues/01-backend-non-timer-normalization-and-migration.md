# 01 — 백엔드 비타이머 기록 정규화 및 기존 DB 마이그레이션

**Spec:** [spec.md](../spec.md)

**What to build:** 비타이머 활동 유형(Activity Type, `supports_timer = False`)의 기록(Entry)을 생성하거나 수정할 때 항상 `ended_at = started_at`으로 정규화하고, 기존 DB에 잘못 저장된 비타이머 기록을 서버 기동 시 1회성으로 보정하는 Alembic `0012` 데이터 마이그레이션을 구현한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 비타이머 활동 유형(기본 제공·커스텀 모두)의 기록 생성 시 `ended_at`이 생략되거나 `null`이거나 non-null(과거·미래 포함)이어도 항상 `ended_at == started_at`으로 저장된다.
- [ ] 비타이머 활동 유형의 기록 수정 시 `started_at`을 과거 또는 미래로 변경할 때 요청에 기존 `ended_at`이 함께 전달되더라도 422 오류 없이 200으로 저장되며 `ended_at == started_at`이 유지된다.
- [ ] 타이머 지원 활동 유형(수면, 모유수유, 커스텀 타이머 유형)은 기존의 `ended_at < started_at` 검증(422), 소요시간 저장, `ended_at = None` 기반 진행 중 타이머(Active Timer) 동작이 그대로 유지된다.
- [ ] Alembic `0012` 데이터 마이그레이션(`down_revision = "0011_tracker_activity_color_overrides"`)이 `supports_timer = 0`인 활동 유형의 기록(소프트 삭제 포함) 중 `ended_at IS NULL` 또는 `ended_at != started_at`인 행을 `ended_at = started_at`으로 업데이트하며, 타이머 활동 유형의 기록은 건드리지 않는다.
- [ ] 마이그레이션의 `downgrade()`는 no-op이며, 기동 시 WAL 백업 생성 후 1회만 실행되고 재실행 시 멱등하게 건너뛴다.
- [ ] 사전 합의된 백엔드 Entries HTTP API 및 기동 마이그레이션 테스트 심을 통해 TDD로 검증되었다.
