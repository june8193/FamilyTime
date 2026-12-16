# 0001. 공통 Entry 테이블 + JSON details 하이브리드 스키마

Status: accepted

## Context

`FamilyTime`은 v1의 `장현 육아`를 시작으로 추후 `장준 식단`, `장준 운동`, `홍성은 운동` 등 다중 카테고리로 확장된다. 각 카테고리·활동 유형마다 요구하는 세부 속성(수유 ml, 모유 좌/우, 운동 무게/횟수 등)이 다르고, 사용자가 UI에서 새 활동 유형과 커스텀 입력 필드를 직접 생성·편집할 수 있어야 한다.

## Decision

모든 기록의 공통 속성(`id`, `tracker_id`, `activity_type_id`, `started_at`, `ended_at`, `memo`, `created_by`, `updated_by`)은 단일 `Entry` 테이블의 정규화 컬럼으로 통합하고, 활동 유형별 가변 속성은 `details` JSON 컬럼에 저장한다. 활동 유형은 코드로 정의·검증되는 불변의 사전 정의 유형(`built-in`)과, DB에 저장된 필드 스키마(`field_schema`)에 따라 동적으로 검증되는 사용자 커스텀 유형(`custom`)의 하이브리드 구조로 운영한다.

## Considered Options

- **카테고리별 전용 확장 테이블 분리 (`feeding_details`, `workout_details` 등)**: DB 레벨 제약과 SQL 조인에는 유리하나, 새 카테고리·활동 유형 추가 시마다 테이블·마이그레이션이 증가하고 사용자 커스텀 필드를 수용하기 어렵다.
- **완전 자유 스키마(검증 없는 JSON)**: 구현은 가장 단순하나, 육아 통계·AI 일과 복사 포맷의 데이터 일관성을 보장할 수 없다.

## Consequences

- 타임라인 조회, 실시간 진행 중 타이머 공유, AI 일과 복사 쿼리가 단일 `Entry` 테이블로 단순화된다.
- 추후 식단·운동 카테고리 추가나 사용자 커스텀 활동 유형 생성 시 DB 스키마 마이그레이션 없이 확장 가능하다.
- `details` JSON 내부의 정합성은 DB 제약이 아닌 애플리케이션(서버) 계층의 스키마 검증(사전 정의 코드 스키마 + 커스텀 `field_schema` 동적 검증)이 책임진다.
