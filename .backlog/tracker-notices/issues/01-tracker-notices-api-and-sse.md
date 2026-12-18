# 01 — 트래커 공지 데이터 모델, CRUD/정렬 API 및 SSE 브로드캐스트

**Spec:** [spec.md](../spec.md)

**What to build:** `Tracker`별 독립 공지(`Notice`)를 SQLite에 영속화하고, `Tracker Role` RBAC 및 입력 검증이 적용된 CRUD·순서변경 REST API와 쓰기 시 `notices_updated` SSE 브로드캐스트가 동작하는 백엔드 엔드투엔드 경로를 구현합니다. (도메인 용어집 `GLOSSARY.md`에 `Notice` 용어 추가 포함)

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `GLOSSARY.md`에 `Notice (트래커 공지)` 도메인 용어를 추가한다.
- [ ] `tracker_notices` 테이블 모델과 Alembic 마이그레이션을 생성한다 (`id`, `tracker_id` CASCADE FK, `content`, `level`, `display_order`, `created_by`, `updated_by`, `created_at`, `updated_at`).
- [ ] `GET /api/trackers/{tracker_id}/notices`가 `Owner`/`Editor`/`Viewer`에게 `(display_order, id)` 순으로 목록을 반환하고 미할당 `Member`에게는 `404`를 반환한다.
- [ ] `POST`, `PATCH /{notice_id}`, `DELETE /{notice_id}`, `PUT /reorder`가 `Owner`/`Editor`에게만 허용되고 `Viewer`에게는 `403`, 미할당 `Member`에게는 `404`를 반환한다.
- [ ] `content` 공백-only 거부·최대 300자 제한(줄바꿈 유지), `level`(`normal` | `warn`) 검증, `Tracker`당 최대 20건 제한(`422`), `PUT /reorder` 전체 ID 집합 검증이 동작한다.
- [ ] 모든 쓰기(`POST`/`PATCH`/`DELETE`/`PUT reorder`) 성공 시 해당 `Tracker`의 SSE 브로커로 `notices_updated` 이벤트(`tracker_id`, `reason`, `notice_id?`)가 브로드캐스트된다.
- [ ] 사전 합의된 백엔드 테스트 심(`TestClient` + `:memory:` SQLite with Alembic migrations + SSE)으로 RBAC, 검증, 영속성, SSE 발행을 모두 검증한다.
