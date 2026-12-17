# Spec: 트래커 생성 시 가족 구성원 초기 역할 부여

## Problem Statement (문제 정의)

가족 화이트리스트 등록(`Member` 추가)은 로그인 허용만 담당하고, `Tracker`를 생성할 때는 생성자 본인만 `Owner`로 자동 등록됩니다. 이로 인해 `System Admin`이 다른 가족 `Member`를 화이트리스트에 추가한 뒤에도 별도로 `트래커 설정`에서 `Tracker Role`을 부여하지 않으면, 해당 가족 `Member`가 로그인했을 때 기존 `Tracker`가 비공개 처리되어 아무것도 보이지 않는 혼란이 발생합니다.

## Solution (해결 방안)

`Tracker` 생성 API(`POST /api/trackers`)가 선택적으로 초기 `Tracker Role` 목록을 받아 단일 트랜잭션으로 `Tracker`와 멤버십을 함께 생성하도록 확장하고, `Tracker` 생성 모달에서 다른 활성 가족 `Member`별 역할(`미공유` / `Viewer` / `Editor` / `Owner`, 기본값 `미공유`)을 바로 지정할 수 있게 합니다. 또한 공유할 다른 가족 `Member`가 없거나 접근 가능한 `Tracker`가 없는 빈 화면에서도 `트래커 설정`을 통해 권한을 부여할 수 있음을 짧게 안내합니다.

## User Stories (사용자 스토리)

1. As a `Member` creating a `Tracker`, I want to assign `Tracker Role`s (`Owner`, `Editor`, `Viewer`) to other active family `Member`s directly in the `Tracker` creation modal (defaulting to `미공유`), so that family members can access the `Tracker` immediately without an extra settings step.
2. As a `Member` creating a `Tracker`, I want initial `Tracker Role` assignment to be validated and committed atomically with `Tracker` creation, so that invalid or inactive `Member` inputs never leave behind a partially shared `Tracker`.
3. As a `Member` who has not yet whitelisted other family `Member`s, I want a brief guidance message in the `Tracker` creation modal explaining that roles can be granted later in `트래커 설정`, so that I know how to share the `Tracker` after adding family members.
4. As a newly whitelisted `Member` with no assigned `Tracker`s, I want the empty `Tracker` screen to explain that an existing `Tracker` `Owner` can grant access via `트래커 설정`, so that I understand why existing family `Tracker`s are not visible yet.

## Implementation Decisions (구현 결정사항)

- **참조 용어 및 아키텍처**:
  - 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 엄격히 준수합니다 (`Member`, `System Admin`, `Subject`, `Tracker`, `Tracker Role`, `Owner`, `Editor`, `Viewer`).
- **백엔드 API 계약 (`POST /api/trackers`)**:
  - 요청 본문에 선택 필드 `members` (각 항목: `member_id`, `role` — 기본값 빈 배열 `[]`)를 추가하여 기존 호출자와 100% 하위 호환을 유지합니다.
  - 생성자 본인은 항상 `Owner`로 자동 등록됩니다.
  - 유효성 불변식: `members` 내 `member_id` 중복 또는 생성자 본인 `member_id` 포함 시 `422`로 거부합니다. 요청된 `member_id` 중 존재하지 않거나 비활성(`is_active=false`)인 `Member`가 하나라도 있으면 `404`를 반환하고 `Tracker` 및 멤버십을 커밋하지 않고 롤백합니다.
  - `Tracker` 생성, 생성자 `Owner` 멤버십, 추가 `members` 멤버십은 단일 DB 트랜잭션으로 원자적으로 커밋합니다.
- **프론트엔드 `Tracker` 생성 모달**:
  - 모달 오픈 시 활성 가족 `Member` 디렉터리(`GET /api/members/directory`)를 조회해 생성자 본인을 제외한 목록을 표시합니다.
  - 각 구성원 행마다 단일 드롭다운(`미공유` / `Viewer` / `Editor` / `Owner`)을 제공하며 기본값은 `미공유`입니다.
  - 제출 시 `미공유`가 아닌 구성원만 `members` 배열로 직렬화하여 `POST /api/trackers`에 전송합니다.
  - 생성자 외 활성 가족 `Member`가 없으면 *"공유할 다른 가족 구성원이 없습니다. 화이트리스트에 추가한 뒤 '트래커 설정'에서 권한을 부여할 수 있습니다."* 수준의 짧은 안내 문구를 표시합니다.
- **프론트엔드 빈 `Tracker` 화면 안내**:
  - 접근 가능한 `Tracker`가 없을 때 표시되는 빈 상태 화면에, 기존 `Tracker`를 공유받으려면 `Tracker`의 `Owner`가 `트래커 설정`에서 권한을 부여해야 한다는 짧은 안내 문구를 함께 표시합니다.
- **사전 리팩토링(Prefactoring)**:
  - 기존 디렉터리 조회 API, `Tracker` 생성 엔드포인트, 생성 모달 구조가 깔끔하게 분리되어 있어 별도 사전 리팩토링은 필요하지 않습니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부가 아니라 HTTP API 계약/DB 영속성/트랜잭션 롤백 및 UI 사용자 상호작용 결과를 외부 관찰 가능한 동작 기준으로 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API boundary (TestClient + in-memory SQLite ':memory:' with Alembic migrations)`: Catches `POST /api/trackers` `members` schema validation (duplicate/self `member_id` → `422`), missing/inactive `Member` rejection (`404`) with full transaction rollback, atomic `TrackerMembership` creation, and immediate visibility/RBAC for assigned `Member`s / Misses frontend form interaction and browser rendering.
  - `Frontend App/TrackerShell boundary (Vitest + React Testing Library with mocked HTTP boundary)`: Catches `CreateSubjectTrackerModal` directory fetch (excluding current `Member`), default `미공유` dropdown state, `POST /api/trackers` `members` payload assembly, empty-directory helper copy, and empty-tracker sharing guidance copy / Misses real backend DB rollback and real browser visual layout.
- **참고 패턴**: 백엔드는 `:memory:` SQLite + Alembic 격리 픽스처 기반 RBAC 통합 테스트 패턴을 따르고, 프론트엔드는 Vitest + React Testing Library + `fetch` 목킹 기반 셸 통합 테스트 패턴을 따른다.

## Out of Scope (범위 제외 사항)

- `System Admin` 화이트리스트 `Member` 추가 화면에서 기존 `Tracker` 역할을 직접 부여하는 기능
- 가족 전체 기본 공유(자동 `Editor` 부여) 정책 변경
- 기존 `Tracker`의 역할 변경/제거 UX 변경 (`트래커 설정` 모달 유지)

## Further Notes (기타 참고사항)

- `GEMINI.md` TDD 규칙에 따라 구현 시 Red-Green-Refactor와 격리 테스트 원칙을 준수합니다.
