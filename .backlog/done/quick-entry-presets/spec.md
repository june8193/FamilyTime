# Spec: 빠른 입력 프리셋 (Quick Entry Presets)

## Problem Statement (문제 정의)

가족 구성원(`Member`)이 `Entry`를 기록할 때 메모나 약명·메뉴·수유량 같은 세부 필드에 매번 비슷한 값을 반복해서 타이핑해야 합니다. 예를 들어 간식 기록 시 `고구마`, `치즈`, `우유`, 투약 기록 시 `타이레놀`과 `5ml`, 이유식 기록 시 자주 먹는 메뉴와 양 등을 매번 입력하는 과정이 모바일 한 손 조작 환경에서 번거롭습니다.

## Solution (해결 방안)

`Tracker × Activity Type × field_key` 단위로 자주 쓰는 필드 값을 프리셋으로 DB에 저장해 가족 구성원 간 공유하고, 기록 시트(신규 `Entry`, `Entry` 수정, `Active Timer` 시트)의 각 입력 필드 아래에 칩 형태로 노출합니다. 1탭 클릭으로 필드에 즉시 값을 채우거나(필드 성격에 따라 쉼표 이어붙이기 토글 또는 덮어쓰기), 인라인(방식 A: 편집 토글)과 `Tracker` 설정 모달에서 프리셋을 추가·삭제·순서 정리할 수 있도록 합니다.

## User Stories (사용자 스토리)

1. As an `Editor` or `Owner`, I want to tap field-level preset chips in entry forms (new `Entry`, `Entry` detail edit, and `Active Timer` sheets), so that I can fill recurring values in one tap without retyping.
2. As an `Editor` or `Owner`, I want text/narrative fields (`메모`, `메뉴`, `진료 내용`, custom `text`) to append/toggle comma-separated values on chip tap while numeric and single-item fields (`수유량`, `양`, `체온`, `약명`, `용량`, `병원명`, custom `number`) replace the current value, so that multi-item snacks/notes and single quantities both feel natural.
3. As an `Editor` or `Owner`, I want to save a newly typed value as a preset via a quick `+ "<값>" 저장` button or add one inline with `+ 추가`, so that new recurring items are captured on the spot and shared with my family.
4. As an `Editor` or `Owner`, I want inline chip deletion protected behind an `편집`/`완료` toggle (Prototype Variant A) that reveals `×` buttons only while editing, so that I do not accidentally delete presets during fast one-handed mobile taps.
5. As an `Owner`, I want a bulk preset management view in `Tracker` settings grouped by `Activity Type` and field with add, delete, and `▲`/`▼` reordering, so that I can keep shared presets tidy for all family `Member`s.
6. As a `Viewer` or unassigned `Member`, I want preset editing controls hidden for `Viewer`s and all preset endpoints blocked for unassigned `Member`s, so that `Tracker Role` boundaries remain strictly enforced.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `Subject`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`).
  - 기존 공통 `Entry` + JSON `details` 하이브리드 스키마([ADR-0001](../../docs/adr/0001-hybrid-entry-json-schema.md))를 유지하며, 프리셋은 별도 테이블로 관리합니다.
- **데이터 모델 (`entry_field_presets`)**:
  - 컬럼: `id`, `tracker_id` (CASCADE), `activity_type_id` (CASCADE), `field_key` (String 64), `value` (String 120, 앞뒤 공백 제거 후 비어 있지 않아야 함), `display_order` (Int, default 0), `created_by` (`Member` FK, SET NULL), `created_at`, `updated_at`.
  - 유니크 제약: `(tracker_id, activity_type_id, field_key, value)` — 동일 필드 내 중복 값은 `409 Conflict`로 거부합니다.
  - 필드당 최대 개수 제한: 30개 (초과 시 `422` 반환).
- **지원 대상 필드(`field_key`) 및 서버 검증**:
  - 모든 `Activity Type` 공통: `memo`
  - 사전 정의(`built-in`) `babycare` 유형:
    - `formula`: `amount_ml`
    - `baby_food`: `menu`, `amount_g`
    - `medication`: `medicine_name`, `dosage`, `temperature_c`
    - `hospital`: `hospital_name`, `diagnosis`, `temperature_c`
    - *(이미 고정 선택 버튼 UI를 가진 `sleep_type`, `side`, `diaper_type` 및 커스텀 `select`/`boolean` 필드는 제외)*
  - 커스텀 `Activity Type`: `field_schema` 중 `type`이 `text` 또는 `number`인 필드의 `key`.
  - 숫자 필드 값은 기존 `Entry` 제약과 일관되게 유한 숫자로 검증합니다 (`amount_ml`/`amount_g` 양수 `1..2000`, `temperature_c` `30.0..45.0`, 커스텀 `number` 유한 실수).
- **API 계약 및 `Tracker Role` RBAC**:
  - `GET /api/trackers/{tracker_id}/presets` (선택 쿼리 `activity_type_id`): `Owner`/`Editor`/`Viewer` 허용, 미할당 `Member`는 `404`. `(activity_type_id, field_key, display_order, id)` 순으로 반환.
  - `POST /api/trackers/{tracker_id}/presets`: `Owner`/`Editor` 허용(`Viewer` `403`). `{ activity_type_id, field_key, value }`를 받아 `display_order`를 기존 최대값 + 1로 부여. 중복 시 `409`.
  - `DELETE /api/trackers/{tracker_id}/presets/{preset_id}`: `Owner`/`Editor` 허용(`Viewer` `403`). 해당 `Tracker` 소속이 아니면 `404`.
  - `PUT /api/trackers/{tracker_id}/presets/reorder`: `Owner`/`Editor` 허용(`Viewer` `403`). `{ activity_type_id, field_key, preset_ids }`를 받아 해당 필드의 프리셋 전체 ID 집합과 일치하는지 검증 후 `display_order`를 `0..N-1`로 일괄 갱신.
- **클릭 동작 및 인라인 UX (UI 프로토타입 방식 A 확정)**:
  - *출처: 대화 중 검증한 인터랙티브 UI 프로토타입(`방식 A · 편집 토글` 확정)*
  - `append` 모드(`memo`, `menu`, `diagnosis`, 커스텀 `text`): 쉼표(`,`) 기준 토큰 파싱 후 이미 포함 시 제거(토글), 미포함 시 끝에 추가하여 `", "`로 결합.
  - `replace` 모드(`amount_ml`, `amount_g`, `temperature_c`, `medicine_name`, `dosage`, `hospital_name`, 커스텀 `number`): 현재 입력값을 해당 프리셋 값으로 교체.
  - 인라인 UX(방식 A): 평소에는 칩 탭 입력 전용으로 유지하고, 현재 입력창에 프리셋에 없는 값이 있으면 `+ "<값>" 저장` 버튼을 노출합니다. `+ 추가` 버튼으로 인라인 입력을 열 수 있으며, 등록된 프리셋이 1개 이상일 때만 우측에 `편집`/`완료` 토글을 표시해 토글이 켜진 상태에서만 각 칩의 `×` 삭제가 동작합니다.
  - `Viewer`(read-only) 모드에서는 프리셋 칩 입력 및 편집 UI를 숨깁니다.
  - 사용자가 직접 저장한 프리셋만 표시합니다 (최근 입력값 자동 제안 및 기본 프리셋 자동 시드 없음).

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항이 아니라 `Tracker Role` RBAC 격리, 서버 필드/값/중복/상한 검증, 인라인 클릭(이어붙이기 토글 vs 덮어쓰기) 및 방식 A 편집 토글, `Tracker` 설정 일괄 관리·순서 변경의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches RBAC 격리(`Owner`/`Editor` 쓰기 vs `Viewer` `403` vs 미할당 `404`), 사전 정의·커스텀 `field_key` 및 숫자/공백 검증, 중복(`409`)·상한(`422`)·CASCADE 삭제, 순서 변경(`reorder`) 영속성 / Misses 모바일 좁은 화면의 칩 줄바꿈 및 브라우저 포커스 동작.
  - `Frontend App/Tracker Page boundary (Vitest + React Testing Library with mocked HTTP)`: Catches 신규·수정·진행 중 타이머 시트의 프리셋 칩 렌더링, 이어붙이기 토글 vs 덮어쓰기 동작, `+ "<값>" 저장` 및 `+ 추가` 인라인 등록, 방식 A `편집`/`완료` 삭제 토글, `Viewer` 읽기 전용 숨김, `Tracker` 설정 모달의 일괄 추가·삭제·순서 변경 반영 / Misses 실제 SQLite 제약 오류 및 모바일 실기기 터치 간격.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드의 역할별 SQLite/TestClient 테스트 패턴과 프론트엔드의 `App` 레벨 Vitest + RTL HTTP 목 테스트 패턴을 그대로 따릅니다.

## Out of Scope (범위 제외 사항)

- `Entry` 단위 다중 필드 묶음 프리셋(템플릿)
- 최근 입력값 자동 제안 및 기본 프리셋 자동 시드
- `Member` 개인별 비공개 프리셋
- 칩 클릭 시 확인 없이 즉시 `Entry` 저장(원탭 자동 저장)

## Further Notes (기타 참고사항)

- 프리셋 변경은 실시간 SSE 동기화 대상에는 포함하지 않으며, 시트 오픈 또는 `Tracker` 설정 오픈/갱신 시 최신 목록을 조회해 반영합니다.
