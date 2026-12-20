# Spec: 운동 카테고리 전면 개편 및 식단 카테고리 정리

## Problem Statement (문제 정의)

현재 `workout`(운동)과 `diet`(식단) 카테고리는 `babycare`(육아) 카테고리에서 파생된 홈 레이아웃(`경과 요약 배너`, `일과 가이드`), 추상적 내장 활동 4종(`근력 운동`, `유산소`, `스트레칭/회복`, `기록 측정`), 그리고 고정 막대 차트 기반 통계 화면을 그대로 사용하고 있다.

이로 인해 실제 운동 사용 패턴과 다음과 같은 괴리가 발생한다:
- 푸시업 GTG나 헬스 루틴처럼 **오늘 활성화해 목표를 누적 달성하는 흐름**과, 러닝·수영·풋살처럼 **바로 상세 기록을 남기는 흐름**이 분리되거나 육아용 경과/간격 규칙 UI에 억지로 끼워 맞춰져 있다.
- 기본 제공 4종이 추상적이어서 사용자가 원하는 종목(`푸시업`, `벤치프레스`, `수영`, `풋살/축구` 등)을 자유롭게 구성하고 직전 기록을 프리필해 빠르게 입력하기 어렵다.
- 요약·통계 탭이 근력 볼륨·유산소 막대 차트 위주여서 **운동한 날과 안 한 날을 주간/월간 캘린더로 한눈에 파악**하기 어렵고, `기록 측정(PR)`도 별도 루틴으로 묶어 관리할 수 없다.
- 식단 카테고리 역시 홈 화면에 불필요한 육아용 경과 배너와 일과 가이드가 남아 있고, 요약·통계 탭에 캘린더 뷰가 없다.

## Solution (해결 방안)

1. **운동 2계층 도메인 구조 도입**
   - **상세 활동(Activity Type) 풀 — 완전 사용자 커스텀**: 사용자가 원하는 운동 활동을 직접 생성·관리한다. 기본 필드 템플릿(`세트(중량/횟수)`, `횟수`, `메모`)을 각각 ON/OFF할 수 있으며, 추가 커스텀 필드(숫자/텍스트/선택지/체크박스) 및 홈 `바로 기록` 노출 여부를 자유롭게 설정한다.
   - **운동 루틴(Workout Routine) — 2가지 유형**:
     - **일반 운동 루틴** (`홈트 GTG`, `헬스 상체` 등): 루틴 기본 정보(이름·색상·메모·노출 순서)와 배치된 상세 활동별 일일 목표(`없음` / `횟수` / `세트` / `시간(분)` / `건수(완료)`) 및 항목 메모를 설정한다.
     - **기록 측정 루틴** (`체력 측정 (PR)` 등): 측정할 상세 활동과 측정 단위(`회`/`kg`/`초`/`분`/`km`/`m`)를 배치한다. 오늘 활성화 시 각 항목의 기존 최고 기록(PR)을 참조하며 측정값을 입력한다.
2. **운동 홈 화면 재설계 (통합 `오늘의 운동` + `타임라인`)**
   - 육아 잔재(`경과 요약 배너`, `일과 가이드`, 분리된 `빠른 기록 바`)를 제거한다.
   - 단일 **`오늘의 운동`** 섹션 상단에 **대기 루틴 활성화 칩**과 **단독 운동 바로 기록 버튼**을 함께 배치하고, 하단에 **오늘 활성화된 루틴 카드**(하루 다중 루틴 동시 활성화 가능)를 표시한다.
   - 루틴 항목 또는 단독 운동을 탭하면 직전 입력값이 자동 프리필된 **상세 기록 모달**이 열려 즉시 기록·누적된다.
3. **운동 요약·통계 탭 — 캘린더 중심 전면 개편**
   - 기존 고정 막대 차트를 제거하고 **주간/월간 캘린더**를 최상단에 배치한다.
   - 날짜 클릭 시 **선택 날짜 운동 내역**을 바로 조회하며, 하단에 **기간 요약(운동 일수·연속 달성·총 기록·활동별 요약)**과 **종목별 기록 측정(PR) 카드**, `AI 운동 복사`를 제공한다.
4. **식단 카테고리 정리**
   - 식단 홈 화면에서 `경과 요약 배너`와 `일과 가이드`를 제거하고 **[오늘 식단 요약 바(식사·수분·음주)]** + **[빠른 기록]** + **[타임라인]**으로 단순화한다.
   - 식단 요약·통계 탭 최상단에 **주간/월간 캘린더**(식사·수분·음주 표시 및 날짜 클릭 시 식단 내역)를 추가하고, 하단의 기존 음주·수분·식사 통계 지표는 유지한다.

## User Stories (사용자 스토리)

1. As a Member, I want to create and customize workout Activity Types by toggling `세트`, `횟수`, `메모` template fields and adding custom fields or standalone quick-log visibility, so that I can log any sport or exercise in my own structure.
2. As a Member, I want to create and manage Workout Routines of type `일반 운동` (with per-activity daily goals) or `기록 측정` (with measurement units), so that I can organize both daily training plans and PR test sessions.
3. As a Member, I want a unified `오늘의 운동` home section where I can activate multiple routines for today, tap standalone workouts directly, and open prefilled detail modals, so that my workout logging is fast and free of babycare clutter.
4. As a Member, I want a weekly/monthly calendar in Workout `요약·통계` with selected-day entry details, period/activity summaries, and consolidated PR cards, so that I can see workout days vs rest days at a glance.
5. As a Member, I want Diet Home to show a clean `오늘 식단 요약 바`, `빠른 기록`, and `타임라인` without babycare elapsed/routine-guide banners, so that diet logging stays focused.
6. As a Member, I want a weekly/monthly calendar at the top of Diet `요약·통계` with selected-day details while keeping existing alcohol/water/meal metrics below, so that I can review daily diet and drinking patterns visually.

## Implementation Decisions (구현 결정사항)

- **단일 `Entry` 테이블 + JSON `details` 유지 (`ADR-0001` 준수)**:
  - 모든 운동·식단 기록은 기존 `Entry` 테이블에 저장하며, `details` JSON 스키마 검증은 서버 `ActivityTypeSpec` 계층이 담당한다.
  - 커스텀 `ActivityTypeSpec`은 `workout_sets` 필드 타입과 선택적 템플릿 필드(`sets`, `reps`, `memo`) 구성을 지원하며, `기록 측정` 루틴에서 기록된 `Entry`는 `details` 내 측정 메타(`is_benchmark: true`, `metric_value`, `unit`)를 일관되게 검증·저장한다.
- **프로토타입 확정 도메인 모델 (`workout_diet_redesign_prototype.html` 기준)**:
  - **커스텀 운동 활동 구조**:
    ```ts
    templateFields: { sets: boolean; reps: boolean; memo: boolean }
    customFields: Array<{ key: string; label: string; type: 'number' | 'text' | 'select' | 'boolean'; unit?: string; options?: string[] }>
    standalone: boolean // true면 홈 '오늘의 운동' 상단 바로 기록 버튼 노출
    ```
  - **운동 루틴 및 배치 항목 구조**:
    ```ts
    routine_type: 'regular' | 'benchmark'
    activated_date: string | null // 'YYYY-MM-DD' (오늘 날짜와 일치하면 활성화)
    items: Array<{
      activity_type_id: number
      display_order: number
      goal_type?: 'none' | 'reps' | 'sets' | 'minutes' | 'count' // regular 전용
      goal_value?: number | null
      metric_unit?: '회' | 'kg' | '초' | '분' | 'km' | 'm' // benchmark 전용
      note?: string | null
    }>
    ```
- **하위 호환성 (기존 내장 4종 유지)**:
  - 기존 `strength`, `cardio`, `mobility`, `benchmark` 내장 활동 유형과 과거 기록은 깨지지 않도록 유효성을 유지하되, 사용자가 트래커 설정에서 비활성화/숨김 처리할 수 있다.
  - `기록 측정(PR)` 통계 집계는 기존 내장 `benchmark` 기록과 새 `기록 측정` 루틴 기록을 `(exercise_name / activity_name, unit)` 기준으로 통합해 최고 기록(PR), 최근 기록, 직전 대비 증감을 산출한다.
- **카테고리별 설정·홈 분기**:
  - `workout`과 `diet` 트래커에서는 `경과 요약 배너` 및 `일과 가이드`를 렌더링하지 않으며, 트래커 설정에서도 `경과 요약`과 `일과 규칙` 탭/섹션을 숨긴다.
  - `workout` 트래커 설정에는 **`운동 루틴`** 관리 서브탭을 제공한다.
- **권한(RBAC) 및 동시성**:
  - `Owner`와 `Editor`는 활동 유형·루틴 생성/수정/삭제 및 오늘 루틴 활성화·해제, 기록 작성이 가능하고, `Viewer`는 조회 전용이다.
  - 기존 SSE 실시간 동기화 및 `InMemoryTrackerTransport` 계약과 일관되게 동작한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 HTTP API 계약과 사용자 관점의 외부 관찰 동작(UI 렌더링, 상태 전이, 집계 결과)을 검증한다.
- **사전 합의된 테스트 심 (Pre-agreed Testing Seams)**:
  1. **Backend HTTP API 심 (`FastAPI TestClient` + 격리 SQLite DB 세션)**:
     - *Catches*: DB 마이그레이션 정합성, RBAC 권한 위반, `ActivityTypeSpec`(`workout_sets`·템플릿 ON/OFF) 검증 오류, 루틴 CRUD/오늘 활성화 상태 전이 버그, 캘린더·활동별·PR 집계 불일치.
     - *Misses*: 프론트엔드 렌더링, 반응형 레이아웃, 브라우저 네이티브 `<dialog>` 포커스/접근성 동작.
  2. **Frontend `TrackerShell` + `InMemoryTrackerTransport` 통합 심**:
     - *Catches*: 카테고리별 홈/설정 분기(육아 잔재 제거 확인), 통합 `오늘의 운동` 루틴 활성화·해제·목표 진행률 계산, 상세 모달 직전값 프리필 및 저장→타임라인/캘린더 반영, 주간/월간 캘린더 전환 및 날짜 클릭 내역 표시, 식단 요약 바·캘린더 회귀.
     - *Misses*: 실제 HTTP 직렬화·SSE 멀티탭 동기화, 실제 모바일 브라우저 CSS 렌더링.
- **참고할 기존 테스트 패턴(Prior art)**:
  - 백엔드: `test_workout_backend`, `test_workout_stats_and_ai_copy`, `test_diet_backend`
  - 프론트엔드: `WorkoutLogging`, `WorkoutStatsAndAiCopy`, `DietLogging`

## Out of Scope (범위 제외 사항)

- `babycare` 및 `general` 카테고리의 홈 레이아웃·통계 구조 변경
- 요일별 루틴 자동 예약, 푸시 알림, 소셜 공유/랭킹 기능
- 식단 기본 활동 유형(`식사`/`간식`/`수분`/`음주`)의 완전 커스텀 전환 및 수분 원탭 버튼 추가

## Further Notes (기타 참고사항)

- `GEMINI.md`의 브라우저 지원 정책(iOS Safari Standalone PWA, Android Chrome, 주요 데스크톱 브라우저) 및 모바일 우선 반응형 레이아웃을 준수한다.
- 모든 테스트는 격리된 DB/인메모리 환경에서 실행한다.
