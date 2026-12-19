# 01 — 트래커 카테고리 도입 및 Subject 제거 (백엔드·마이그레이션)

**Spec:** [spec.md](../spec.md)

**What to build:** `GLOSSARY.md`에서 `Subject`를 제거하고 `Tracker`/`Category` 정의를 갱신하며, Alembic 마이그레이션(`trackers.birth_date` 추가·기존 `subjects.birth_date` 이관·`subject_id` 및 `subjects` 테이블 제거), `/api/trackers` 중심 CRUD API, `babycare`·`workout`·`general` 카테고리 검증(생성 시 선택, 변경 불가)을 백엔드 엔드투엔드로 구현합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `GLOSSARY.md`에서 `Subject (대상자)` 항목을 제거하고 `Tracker`와 `Category` (`babycare`, `workout`, `general`) 정의를 갱신한다.
- [ ] Alembic 마이그레이션을 작성하여 `trackers.birth_date` (nullable Date)를 추가하고, 기존 `subjects.birth_date` 데이터를 연결된 `babycare` 트래커로 무손실 이관한 뒤 `trackers.subject_id` 및 `subjects` 테이블을 제거한다.
- [ ] `/api/subjects` 엔드포인트를 제거하고 `/api/trackers` 중심 계약으로 정리한다 (`GET /api/trackers`, `POST /api/trackers`에서 `category`·`name`·`birth_date?`·`members` 수신, `PATCH /api/trackers/{id}`에서 `name` 및 `babycare`의 `birth_date` 수정 지원).
- [ ] `Tracker.category`가 `babycare` | `workout` | `general`만 허용하고, 허용되지 않은 카테고리는 `422`를 반환하며, 생성 후 카테고리 변경 시도가 차단됨을 보장한다.
- [ ] `ai_copy` 등 기존 `tracker.subject.birth_date` 참조를 `tracker.birth_date`로 전환하여 육아 트래커의 생후 일수/개월 수 표시가 동일하게 동작한다.
- [ ] 사전 합의된 백엔드 테스트 심(`TestClient` + `:memory:` SQLite with Alembic migrations)으로 마이그레이션 데이터 보존, 트래커 CRUD, 카테고리 검증, `Tracker Role` RBAC를 검증한다.
