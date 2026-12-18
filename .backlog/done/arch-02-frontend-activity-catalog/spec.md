# Spec: 프론트엔드 Activity Type 카탈로그 및 Entry 초안 코덱 통합

## Problem Statement (문제 정의)

현재 9개 사전 정의(built-in) `Activity Type`의 필드 구조, 폼 상태 변환, 타임라인 요약 포맷, 프리셋 지원 필드, 일과 규칙 필터 필드, 서브타입 색상 키 및 옵션 목록이 8개의 프론트엔드 모듈에 각자 `switch`/사전 형태로 분산되어 있습니다. 또한 `Entry` 상세 수정 모달과 `Active Timer` 시트가 17개 속성을 가진 거대한 폼 상태를 수동으로 조립하면서 서로 다른 기본값·해석 로직을 갖게 되어, `Active Timer` 시트에서 기존에 저장된 `details` 속성이 유실되는 버그가 발생합니다.

## Solution (해결 방안)

사전 정의 `Activity Type`과 커스텀 `Activity Type`을 **동일한 선언형 필드 디스크립터 모델**로 표현하는 단일 **`Activity Type` 카탈로그 및 `Entry` 초안 코덱 모듈**을 구축합니다. 모든 입력 폼, 모달, 프리셋, 필터, 색상 설정, 타임라인 요약이 이 단일 카탈로그에서 규칙을 파생하고 하나의 초안 수화·직렬화 코덱을 공유하도록 통합합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want `Active Timer`를 수정하거나 종료할 때 기존에 입력한 세부 속성(분유량, 기저귀 종류 등)이 누락 없이 그대로 표시되기를 원합니다, so that 타이머 종료 시 매번 세부 내용을 다시 입력하지 않아도 됩니다.
2. As a `Member`, I want 사전 정의 `Activity Type`과 커스텀 `Activity Type` 모두 일관된 입력 필드, 프리셋 칩, 요약 포맷으로 동작하기를 원합니다, so that 어떤 유형의 `Entry`를 기록하든 예측 가능한 경험을 얻을 수 있습니다.
3. As a maintainer, I want 새로운 `Category`(예: 식단, 운동)나 `Activity Type`을 추가할 때 8개 파일을 수정하는 대신 단일 카탈로그 정의만 추가하기를 원합니다, so that 변경 국소성(locality)을 확보하고 규칙 불일치를 방지할 수 있습니다.

## Implementation Decisions (구현 결정사항)

- **단일 선언형 카탈로그 모델 (`ADR-0001` 정합)**:
  - 사전 정의 `Activity Type`도 커스텀 `field_schema`와 동일한 필드 디스크립터(필드 키, 라벨, 타입, 선택 옵션, 단위, 최소/최대 범위, 프리셋 적용 방식, 서브타입 색상 지원 여부, 타임아웃 임계치, 요약 포맷 규칙)로 선언합니다.
  - 수면 유형의 시각 기반 `낮잠`/`밤잠` 자동 제안과 모유 수유의 반대쪽(`좌`/`우`) 추천 배지처럼 도메인 고유 UX가 있는 부분만 카탈로그 내 명시적 훅으로 유지합니다.
- **통일된 `Entry` 초안(Draft) 상태 및 단일 코덱**:
  - 17개 개별 속성을 나열한 기존 `EntryFormState`를 제거하고 `startedAt`, `endedAt`, `memo`, 단일 키-값 `details` 맵으로 구성된 균일한 `Entry` 초안 상태로 대체합니다.
  - `Entry` 상세 모달, `Active Timer` 시트, 새 `Entry` 기록 시트 모두 카탈로그의 단일 수화(hydrate)·직렬화(serialize) 코덱을 사용합니다.
- **단일 스키마 기반 필드 렌더러 및 메타 파생**:
  - `Entry` 입력 필드 섹션의 230여 줄에 달하는 사전 정의 `Activity Type`별 수동 JSX 분기를 제거하고, 사전 정의와 커스텀 모두를 처리하는 단일 스키마 기반 필드 렌더러로 통합합니다.
  - 프리셋 지원 필드, 일과 규칙 선택 필터 필드, 서브타입 색상 옵션 및 키, 빠른 기록 기본값, 타임라인 요약 문자열을 모두 카탈로그에서 파생하고 기존 중복 상수 사전을 삭제합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 디스크립터 표현 방식이 아니라 카탈로그·코덱 인터페이스를 통한 초안 수화↔직렬화 왕복 정합성, `Active Timer` 세부 속성 보존, 요약 포맷, 메타데이터 파생 결과를 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Activity Type Catalog & Entry Draft Codec 공개 인터페이스 (Vitest in-process)`: Catches 기본·커스텀 `Activity Type` 전체의 초안 수화↔직렬화 왕복 정합성, `Active Timer` 세부 속성 보존, 빠른 기록 기본값/프리필, 타임라인 요약 포맷, 프리셋/필터/서브타입 메타 파생 / Misses DOM 폼 입력 바인딩 및 브라우저 포커스 동작.
  - `Entry 폼/모달 통합 심 (Vitest + RTL)`: Catches 입력 필드 스키마 렌더링, `Entry` 상세 모달 및 `Active Timer` 시트의 실제 입력·수정·저장 payload 일치 / Misses 백엔드 `details` JSON 검증(백엔드 테스트로 커버).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 기존 `BabycareLogging`, `CustomActivityTypes`, `activityColor` Vitest 테스트 패턴.

## Out of Scope (범위 제외 사항)

- 새로운 `Category`(식단, 운동 등)의 실제 제품 기능 추가
- 백엔드 `ActivityTypeResponse` 스키마 변경
- 프리셋·색상 설정 UI의 시각 디자인 변경

## Further Notes (기타 참고사항)

- 카탈로그·코덱 모듈 도입 → 폼 렌더러/시트/모달 전환 → 분산 상수 및 구 폼 타입 제거의 확장-축소 순서로 진행합니다.
