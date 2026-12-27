# Spec: 로컬 달력 날짜 키 단일화 및 서버 기본 날짜 기준 정리 (`local-date-and-server-tz`)

## Problem Statement (문제 정의)

프론트엔드에서 동일한 로컬 달력 날짜 키(`YYYY-MM-DD`) 계산이 3곳에 서로 다른 구현(`Date` 직접 조합 vs `Temporal` 조건부 분기)으로 복제되어 한 모듈 안에서 두 헬퍼를 혼용하는 마찰이 발생합니다. 또한 백엔드 운동 루틴 활성화 경로는 요청 본문에 날짜가 생략될 때 서버 호스트 로컬 시각 기준(`date.today()`)을 사용하여, 서버와 사용자의 시간대가 다른 환경이나 자정 전후에 날짜 불일치 위험이 있습니다.

## Solution (해결 방안)

프론트엔드의 모든 로컬 날짜 키 계산을 `GEMINI.md` 브라우저 지원 정책(`Temporal` 우선 + `Date` 폴백)을 따르는 단일 모듈로 통합하고, 백엔드 운동 루틴 활성화의 기본 날짜 산출을 통계 집계에서 이미 사용하는 타임존 해석(`resolve_tz`) 기준과 일치시킵니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want every daily tracker view, summary card, routine rule, and AI copy window to agree on what date "today" is in my local calendar, so that entries around midnight never split across conflicting dates.
2. As a `Member` whose device timezone differs from the server host timezone, I want activating a workout routine without an explicit date to resolve "today" using the consistent server timezone resolver rather than the host OS clock, so that activated routines appear on the expected day.

## Implementation Decisions (구현 결정사항)

- **프론트엔드 단일 로컬 날짜 키 모듈**:
  - `YYYY-MM-DD` 로컬 달력 날짜 키 산출을 단일 모듈로 통합합니다.
  - `GEMINI.md` 정책에 따라 `Temporal` 네이티브/폴리필 경로와 `Date` 폴백을 단일 지점에서 처리하고, 기존 3곳의 중복 구현과 혼용 import를 모두 제거합니다.
- **백엔드 기본 활성화 날짜 타임존 일치화**:
  - 운동 루틴 활성화 요청에 명시 날짜가 없을 때 호스트 `date.today()` 대신 통계 집계에서 사용하는 기존 타임존 해석(`resolve_tz`)과 동일한 기준(선택적 타임존 파라미터 또는 기본 타임존 정책)을 사용해 날짜를 계산합니다.
  - 명시적 날짜가 전달된 경우 기존 검증·동작을 유지합니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend Local Date & Tracker Projection Seam (Vitest + fake system time)`: Catches 단일 로컬 날짜 키 모듈의 자정 경계(`23:59` / `00:00`), `Temporal` 유무 폴백, 호출자 전반의 날짜 키 일치 회귀 / Misses 실제 브라우저 OS 타임존 런타임 변경 이벤트.
  - `Backend Workout Routine Activation API Seam (pytest + injected clock/TZ)`: Catches 요청 날짜 생략 시 호스트 UTC/로컬과 KST 자정 경계 간 활성화 날짜 불일치 및 명시 날짜 동작 회귀 / Misses 다중 서버 클러스터 환경의 시계 드리프트.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 프론트엔드 루틴/통계/운동 홈 테스트 및 백엔드 운동 루틴·통계 테스트.

## Out of Scope (범위 제외 사항)

- `Member`별 커스텀 타임존 설정 UI 추가
- 전역 DB 타임스탬프 저장 포맷 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 브라우저 지원 정책을 준수합니다.
