# Spec: 얕은 재수출 모듈 정리 및 Activity Type·루틴 규칙 계약 테스트 (`shallow-reexports-and-activity-contract`)

## Problem Statement (문제 정의)

단순 재수출만 수행하는 6줄짜리 pass-through 모듈과 단일 배열 필터만 담은 11줄짜리 극소 모듈이 존재해 탐색 점프를 늘리고 있습니다. 또한 최근 확장된 `side`, `duration_seconds`, `goal_per_side`, `is_benchmark` 규칙이 백엔드 명세/스키마와 프론트엔드 카탈로그·인메모리 테스트 어댑터에 이중 구현되어 있어, 향후 변경 시 양쪽이 조용히 어긋날(drift) 위험이 있습니다.

## Solution (해결 방안)

삭제 테스트에서 실익이 없는 얕은 모듈 2개를 원래 소유 모듈로 흡수·제거해 탐색 깊이를 줄이고, 백엔드(`Activity Type` 명세·운동 루틴 스키마)와 프론트엔드(카탈로그·인메모리 어댑터) 사이의 핵심 규칙 일치를 자동 검증하는 계약 테스트를 추가합니다.

## User Stories (사용자 스토리)

1. As a maintainer, I want trivial pass-through re-export and micro helper modules removed into their owning modules, so that understanding routine filters and workout routine item cleanup requires fewer file hops.
2. As a maintainer, I want automated contract tests checking core built-in `Activity Type` fields, `side`, `duration_seconds`, `goal_per_side`, and `is_benchmark` rules across backend and frontend, so that schema drift fails fast in tests instead of slipping into production.

## Implementation Decisions (구현 결정사항)

- **얕은 모듈 흡수·제거**:
  - 루틴 규칙 필터 함수들을 단순 재수출하는 pass-through 모듈을 제거하고 모든 호출자가 소유 모듈에서 직접 import하도록 정리합니다.
  - 근육 부위 삭제 시 루틴 항목 정리 단일 헬퍼 모듈을 소유 도메인 모듈로 흡수하고 제거합니다.
- **ADR-0001 준수 계약 테스트**:
  - ADR-0001의 "서버가 `Entry.details` 정합성 검증을 책임진다"는 결정을 유지하면서, 백엔드 `Activity Type` 핵심 명세·루틴 검증 규칙과 프론트엔드 카탈로그·인메모리 어댑터가 공유해야 하는 핵심 계약(`side`, `duration_seconds`, `goal_per_side`, `is_benchmark`, `built-in` 활동 코드/옵션 등)의 일치를 교차 검증하는 테스트를 추가합니다.
  - 런타임 동적 스키마 배포 API로 개편하지 않습니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Cross-Stack Activity Contract & Full Suite Seam (Vitest + pytest contract checks)`: Catches 얕은 모듈 제거 후 import 회귀 및 백엔드 명세/루틴 스키마와 프론트엔드 카탈로그/인메모리 어댑터 간 핵심 규칙(`side`, `duration_seconds`, `goal_per_side`, `is_benchmark`) 불일치 / Misses 백엔드→프론트 런타임 코드 자동 생성 또는 실제 네트워크 직렬화 변경.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 프론트엔드 카탈로그/인메모리 어댑터 테스트 및 백엔드 `Activity Type`/운동 루틴 스키마 테스트.

## Out of Scope (범위 제외 사항)

- 백엔드에서 프론트엔드로 `Activity Type` 규칙 전체를 내려주는 동적 API 개편
- 코드 생성기(OpenAPI/JSON Schema codegen) 신규 도입

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 ADR-0001 원칙을 준수합니다.
