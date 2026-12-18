# 01 — 일과 규칙 DB 스키마, REST API 및 SSE 브로드캐스트 구현

**Spec:** [spec.md](../spec.md)

**What to build:** `Tracker`별 일과 규칙(`routine_rules`)을 영속화하는 DB 스키마(Alembic 마이그레이션 포함), 생성·조회·부분 수정(ON/OFF 토글 포함)·순서 변경·삭제 REST API, `Tracker Role` RBAC, 그리고 쓰기 시 `Tracker` SSE 브로커로 `routine_rules_updated` 이벤트를 발행하는 백엔드 종단 경로를 구축합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `routine_rules` 테이블 및 Alembic 마이그레이션이 추가되어 `Tracker` 삭제 시 CASCADE로 함께 정리됩니다.
- [ ] `GET /api/trackers/{tracker_id}/routine-rules`는 `Owner`/`Editor`/`Viewer`에게 `(display_order, id)` 순으로 규칙 목록을 반환하고 미할당 `Member`에게 `404`를 반환합니다.
- [ ] `POST`, `PATCH`, `DELETE`, `PUT /reorder`는 `Owner`/`Editor`에게만 허용되고 `Viewer`에게 `403`, 미할당 `Member`에게 `404`를 반환합니다.
- [ ] 경과 시간(`elapsed_interval`)과 고정 시간대(`daily_window`)의 교차 검증(`source_activity_type_ids` 1개 이상 및 소속·활성 검증, `min_minutes < max_minutes <= 2880`, `HH:MM` 형식, `active_window` 쌍 검증, `Tracker`당 최대 30개 상한)이 실패하면 `422`를 반환합니다.
- [ ] `PUT /reorder`가 해당 `Tracker`의 전체 규칙 ID 집합과 일치하지 않으면 `422`를 반환하고, 일치하면 `display_order`를 `0..N-1`로 영속화합니다.
- [ ] 모든 쓰기(`POST`/`PATCH`/`DELETE`/`PUT reorder`) 성공 시 해당 `Tracker` SSE 구독자에게 `routine_rules_updated` 이벤트가 발행됨을 HTTP API & SSE 테스트 심으로 검증합니다.
