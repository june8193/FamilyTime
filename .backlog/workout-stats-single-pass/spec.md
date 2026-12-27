# Spec: 운동 통계·AI 복사 단일 패스 집계 심화 (`workout-stats-single-pass`)

## Problem Statement (문제 정의)

`workout` `Category`의 통계 집계와 AI 복사 생성 경로가 분리되어, AI 복사 생성이 통계 집계 결과를 받은 직후 일별 `Entry` 목록을 다시 순회하며 초 단위 시간·수동 `duration_seconds` 사용 여부·근육 부위명 매핑·벤치마크 건수를 중복 계산하고 있습니다. 또한 `Entry.details` 해석 제외 키가 백엔드와 프론트엔드에 이중으로 선언되어 있고, `Category`별 AI 복사 디스패치 경로에도 매핑 테이블과 조건 분기가 혼재되어 있어 규칙 변경 시 누락 및 수치 불일치 위험이 큽니다.

## Solution (해결 방안)

운동 윈도우 통계 집계 모듈이 AI 복사에 필요한 초 단위 합산, 수동 `duration_seconds` 사용 여부, 근육 부위 정보, 벤치마크 건수를 단일 패스로 함께 산출하도록 깊게 만들고, AI 복사 모듈은 중복 순회 없이 완성된 집계 결과만 받아 `Category`별 단일 디스패치 표를 통해 마크다운 포맷팅만 담당하게 정리합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want workout stats dashboards and workout AI copy output to compute duration totals, muscle group attribution, and benchmark counts from the exact same aggregation pass, so that copied summaries never drift from displayed stats.
2. As a maintainer, I want `duration_seconds` > timer elapsed > `duration_minutes` priority and `is_benchmark` detection to live in one authoritative workout aggregation module, so that future workout metric rules require changing only one place.
3. As a maintainer, I want `Category`-specific AI copy dispatch to go through a single uniform dispatch table without mixed special-case branching, so that adding or modifying a `Category` is easy to follow.

## Implementation Decisions (구현 결정사항)

- **단일 패스 운동 집계 심화**:
  - 운동 윈도우 집계 결과는 기존 통계 응답에 더해 AI 복사가 필요로 하는 활동별 초 단위 합산, 수동 `duration_seconds` 사용 플래그, 근육 부위명 매핑, 벤치마크 건수를 단일 패스로 계산하여 반환합니다.
  - 시간 계산 우선순위 불변식: `duration_seconds` > 타이머 경과 시간 > `duration_minutes`.
- **AI 복사 모듈 역할 단순화**:
  - AI 복사 모듈은 일별 `Entry` 목록을 재순회하여 집계를 재계산하지 않고, 심화된 운동 집계 결과만 소비해 포맷팅을 수행합니다.
  - `Category`별 AI 복사 빌더 디스패치는 매핑 표와 별도 `if` 분기가 섞이지 않도록 단일 디스패치 표로 통일합니다.
  - `Entry.details` 해석 제외 키 집합의 출처를 단일화해 중복 정의가 드리프트하지 않도록 관리합니다.
- **동작 보존**: 외부 API 응답 스키마와 생성되는 AI 복사 마크다운 텍스트 형식은 변경하지 않습니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 통계 응답 수치 및 AI 복사 마크다운 출력이 리팩토링 전과 동일하게 유지되며, `duration_seconds`/타이머/`duration_minutes` 우선순위, 근육 부위 매핑, 벤치마크 건수, 모든 `Category` 디스패치가 일관되게 동작하는지 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Backend Stats & AI Copy Integration Seam (pytest + FastAPI stats/AI copy service and router tests)`: Catches 활동별 초 단위 시간·근육 부위·벤치마크 수·수동 `duration_seconds` 표시·4개 `Category`(`babycare`/`workout`/`diet`/`general`) AI 복사 출력 및 통계 집계 간 불일치 회귀 / Misses 프론트엔드 차트 렌더링 및 대용량 데이터셋 실측 성능.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 백엔드 통계 및 AI 복사 테스트 스위트.

## Out of Scope (범위 제외 사항)

- 통계 응답 JSON 스키마 변경
- AI 복사 마크다운 문구·포맷 개편
- 프론트엔드 통계 화면 UI 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 격리된 테스트 DB 원칙을 준수합니다.
