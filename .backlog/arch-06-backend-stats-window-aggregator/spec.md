# Spec: 백엔드 Tracker 기간 집계 모듈 통합

## Problem Statement (문제 정의)

현재 백엔드의 통계 엔진과 AI 상담 복사 모듈이 동일한 10개 육아 `Category` 지표(`formula_ml`, `formula_count`, `breastfeeding_count`, `breastfeeding_minutes`, `baby_food_count`, `night_sleep_minutes`, `nap_sleep_minutes`, `diaper_pee_count`, `diaper_poop_count`, `diaper_mixed_count`)를 각자 독립적인 누적기와 수면 자정 분할 루프로 계산하고 있습니다. 이로 인해 다음과 같은 문제가 발생합니다.

1. 라우터 조회 조건(`started_at < window_end_utc` vs `started_at <= win_end_utc`)과 자정 수면 클램핑 방식(분할 전 클램핑 vs 분할 후 범위 외 폐기)이 미묘하게 달라 통계 대시보드 수치와 AI 상담 복사 수치가 어긋날 수 있습니다.
2. 기간 유효성 검증(`start_date > end_date`, 90일 초과)이 두 곳에 중복되어 있으며, AI 상담 계산 모듈 내부에서 FastAPI `HTTPException`을 직접 발생시켜 HTTP 전송 계층이 도메인 계산으로 누수되어 있습니다.

## Solution (해결 방안)

기간 검증(`ValueError` 발생), 자정 수면 인터벌 클램핑 및 분할, 10개 지표 누적을 단일 **`in-process` `Tracker` 기간 집계 모듈**로 통합합니다. 통계 응답(KPI 일평균·일별 시계열·24시간 루틴 블록)과 AI 상담용 Markdown 생성기는 이 단일 집계 결과를 받아 직렬화하는 얇은 출력 포매터로 전환합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want 요약·통계 대시보드에 표시되는 수면·수유·기저귀 수치와 AI 상담 복사 Markdown에 출력되는 수치가 어떤 자정·기간 경계에서도 100% 일치하기를 원합니다, so that 상담 자료와 대시보드를 신뢰하고 함께 활용할 수 있습니다.
2. As a maintainer, I want 기간 검증, 자정 클램핑, 10개 지표 누적 로직을 단일 모듈과 단일 테스트 스위트에서 관리하기를 원합니다, so that 타임존·DST·자정 경계 버그를 한 번만 수정해도 양쪽 모두에 즉시 반영됩니다.

## Implementation Decisions (구현 결정사항)

- **단일 `Tracker` 기간 집계 모듈 (`in-process`)**:
  - 기간 검증(`start_date > end_date`, 최대 90일)을 통합하고, 잘못된 입력 시 FastAPI `HTTPException` 대신 순수 도메인 `ValueError`를 발생시킵니다.
  - `[window_start_utc, window_end_utc)` 반열린 구간 조회 경계와 단일 자정 수면 인터벌 클램핑·분할 규칙을 적용해 일별 10개 지표 누적 결과를 산출합니다.
- **얇은 출력 포매터 및 라우터 정리**:
  - 통계 엔진은 집계 결과로부터 KPI 순환 평균, 일별 시계열, 24시간 루틴 블록을 포맷팅합니다.
  - AI 상담 복사 모듈은 동일한 집계 결과로부터 Markdown 요약과 기록 목록을 포맷팅합니다.
  - 통계 라우터는 `Tracker Role` 검증과 통일된 기간 쿼리 실행, 그리고 도메인 `ValueError`를 HTTP 400으로 매핑하는 역할만 수행합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 누적기 구조가 아니라 기간 집계 모듈 인터페이스를 통해 날짜 검증, 자정 걸침 수면 분할·클램핑, 10개 지표 합산, 두 포매터 결과의 수치 일치를 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Tracker Window Aggregator 공개 인터페이스 (pytest in-process)`: Catches 날짜 범위 검증(`start > end`, 90일 초과), 자정 걸침 수면 클램핑·분할, 10개 지표 누적, 통계/AI 상담 수치 100% 일치 / Misses SQLite 기간 쿼리 조건 및 HTTP 400/403 매핑.
  - `Stats & AI Copy HTTP 라우터 심 (pytest TestClient)`: Catches `Tracker Role` 인가, SQLite 기간 조회 경계 통일, `ValueError -> 400` 매핑, 응답 JSON/Markdown 계약 / Misses 모든 자정·경계 수식 조합(집계 모듈 테스트로 커버).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 기존 `test_stats_api`, `test_ai_copy_api` pytest 스위트.

## Out of Scope (범위 제외 사항)

- 프론트엔드 `TodaySummaryCard` 및 `StatsDashboard` 중복 `/stats` 호출 통합(별도 UI 최적화 과제로 유지)
- 새로운 통계 지표 또는 새로운 `Category` 통계 추가
- AI 상담 Markdown 문구/포맷 변경

## Further Notes (기타 참고사항)

- `ADR-0001`의 `Entry.details` 하이브리드 스키마를 전제로, 육아 `Category` 집계를 단일 내부 모듈에 격리합니다.
