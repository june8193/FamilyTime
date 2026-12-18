# Spec: 백엔드 Activity Type 명세 및 Tracker 조회 모듈 통합

## Problem Statement (문제 정의)

현재 백엔드에서 사전 정의 `Activity Type`의 세부 스키마가 `Entry` 검증용 Pydantic 모델 내부에 갇혀 있어, 다른 백엔드 모듈들이 동일한 규칙을 각자 중복 선언하고 있습니다.

1. 프리셋 모듈이 `1..2000` 정수, `30.0..45.0` 체온 등 동일한 필드 경계를 별도 `PresetFieldKind`로 재구현하고 있습니다.
2. ORM 모델과 `Tracker` 스키마 모듈이 `sleep`, `diaper`, `breastfeeding` 선택 옵션을 각각 중복 정의하고 있으며, `Tracker` 색상 라우터는 커스텀 `select` `Activity Type`의 서브타입 색상 설정을 임의로 차단하고 있습니다.
3. `entries`, `presets`, `routine_rules`, `trackers` 4개 라우터가 `Tracker`에 속한 `Activity Type`을 조회·검증하는 동일한 SQL 쿼리를 각자 복사해 사용하고 있습니다.

## Solution (해결 방안)

사전 정의 `Activity Type` 명세와 커스텀 `field_schema` 해석을 단일 **백엔드 `Activity Type` 명세 및 `Tracker` 조회 모듈**로 통합합니다. 하나의 필드 명세에서 `Entry` `details` 검증, `EntryFieldPreset` 값 검증, 일과 규칙 선택 필터 옵션, 서브타입 색상 허용 키, 그리고 `Tracker` 범위 내 `Activity Type` SQL 조회까지 모두 파생시킵니다.

## User Stories (사용자 스토리)

1. As a `Tracker` `Owner` or `Editor`, I want 커스텀 `select` 필드를 가진 `Activity Type`에도 사전 정의 유형과 동일하게 서브타입별 색상을 지정할 수 있기를 원합니다, so that 커스텀 활동도 일관된 시각 구분을 가집니다.
2. As a `Member`, I want `Entry` 입력값 검증과 빠른 입력 프리셋 값 검증이 항상 동일한 범위 규칙(`1..2000`, `30.0..45.0` 등)을 적용하기를 원합니다, so that 프리셋으로 저장한 값을 실제 기록 시 거부당하는 일이 없습니다.
3. As a maintainer, I want 새로운 `Category`나 `Activity Type` 제약을 추가할 때 5개 백엔드 파일을 수정하지 않고 단일 명세 모듈만 수정하기를 원합니다, so that 규칙 불일치와 중복 조회 코드를 제거할 수 있습니다.

## Implementation Decisions (구현 결정사항)

- **단일 `Activity Type` 명세 엔진 (`ADR-0001` 준수)**:
  - 사전 정의 `Activity Type`은 코드에 정의된 불변 명세로, 커스텀 `Activity Type`은 DB `field_schema`로 유지하되 두 유형 모두 동일한 필드 명세 인터프리터로 실행합니다.
  - 하나의 필드 명세에서 (1) `Entry` `details` 및 `memo` 정규화/검증, (2) `EntryFieldPreset` 지원 필드 및 값 검증(별도 `PresetFieldKind` 제거), (3) 일과 규칙 `allowed_select_filters()`, (4) 허용되는 서브타입 색상 키 집합(커스텀 `select` 필드 포함)을 파생합니다.
- **통합 `Tracker` 범위 `Activity Type` 조회**:
  - `Tracker` 내 기본·커스텀 `Activity Type` 조회, 활성 여부 확인, 다중 ID 유효성 검증을 명세 모듈의 조회 함수로 통합하여 4개 라우터의 중복 SQL 헬퍼를 제거합니다.
- **하위 호환성**:
  - 기존 HTTP 요청/응답 스키마 및 에러 상태 코드 계약은 유지하되, 커스텀 `select` `Activity Type`의 서브타입 색상 허용만 일관되게 개방합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 개별 Pydantic 내부 모델이 아니라 명세 모듈의 공개 인터페이스를 통해 `Entry` 검증, 프리셋 검증 일치, 필터/서브타입 도출, `Tracker` 범위 조회 결과를 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Activity Type Specification & Lookup 공개 인터페이스 (pytest in-process + in-memory SQLite)`: Catches 기본·커스텀 `Entry` 세부 검증, 프리셋 경계값(`1..2000`, `30.0..45.0`) 일관성, 선택 필터·서브타입 색상 허용 키 도출, `Tracker` 범위 조회·비활성/타 트래커 격리 / Misses FastAPI HTTP 422 직렬화 및 `Tracker Role` 인가.
  - `백엔드 라우터 계약 심 (pytest TestClient)`: Catches `entries`, `presets`, `routine_rules`, `trackers` HTTP 상태 코드 및 응답 계약 회귀 / Misses 세부 필드 조합 전수 검증(명세 인터페이스 테스트로 커버).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 기존 `test_entries_api`, `test_presets_api`, `test_routine_rules`, `test_activity_type_colors` pytest 스위트.

## Out of Scope (범위 제외 사항)

- Alembic DB 스키마 마이그레이션
- 기존 기본 `Activity Type` 코드명이나 `details` JSON 키 변경
- 프론트엔드 `Activity Type` 동적 스키마 동기화

## Further Notes (기타 참고사항)

- `arch-04` 백엔드 원장 모듈도 이 모듈의 `Tracker` 범위 `Activity Type` 조회 및 `Entry` `details` 검증을 그대로 사용하게 됩니다.
