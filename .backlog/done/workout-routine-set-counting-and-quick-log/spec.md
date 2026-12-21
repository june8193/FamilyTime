# Spec: 운동 루틴 세트 수 집계 개선 및 원탭 즉시 기록

## Problem Statement (문제 정의)

1. `푸시업`처럼 `세트(중량/횟수)` 대신 `횟수(reps)` 템플릿으로 기록하는 커스텀 운동 `Activity Type`은 `Entry`의 `details`에 `sets` 배열이 없어, 루틴 목표가 `세트`일 때 기록을 남겨도 진행률이 `0 / N세트`에 머물고 요약·통계 `total_sets`에도 0세트로 집계된다.
2. `오늘의 운동` 루틴 카드의 각 항목이 클릭 가능하지만 명시적 버튼 단서가 없어 읽기 전용 진행률처럼 보이며, 반복 세트(GTG 등)를 매번 모달로 입력해야 하는 마찰이 크다.

## Solution (해결 방안)

1. `details.sets` 배열이 없는 단건 `Entry`를 루틴 `세트` 목표 진행률에서는 1건 = 1세트로, 요약·통계(`total_sets`) 및 `AI 운동 복사`에서는 `sets` 배열이 있거나 `reps > 0`인 운동 기록을 1세트로 일관되게 집계한다.
2. `오늘의 운동` 루틴 카드 항목에 명시적 액션 버튼(`+ 기록`, 기록 측정 루틴은 `+ 측정`)과 직전 기록(`prefill.latest_by_activity`) 기반 원탭 즉시 저장 버튼(`⚡ 10회` / `⚡ N세트` / `⚡ 직전 기록`)을 제공한다.

## User Stories (사용자 스토리)

1. As a Member, I want my reps-only workout Entry (e.g., 푸시업 10회) to increment a routine card's `sets` goal by 1 set and count as 1 set in workout stats, so that GTG and bodyweight set routines track progress accurately.
2. As a Member, I want explicit `+ 기록` / `+ 측정` buttons on every workout routine card item, so that I immediately recognize how to log an activity from the 기록 tab.
3. As a Member, I want a one-tap quick-log button showing my last logged value (e.g., `⚡ 10회`) on regular routine items once I have logged at least once, so that I can record repeated sets in one tap without opening a modal.
4. As a Member, I want one-tap logging to reuse my last numeric details without copying one-off memos, prevent duplicate taps, show a confirmation toast, and immediately update routine progress and the timeline.
5. As a Viewer, I want routine cards to remain read-only with action buttons disabled/hidden appropriately, so that RBAC boundaries are preserved.

## Implementation Decisions (구현 결정사항)

- **ADR-0001 준수**: 기존 단일 `Entry` 테이블과 JSON `details` 구조를 유지하며 DB 스키마 변경 없이 집계 및 UI 계층에서 해결한다.
- **세트 수 집계 규칙**:
  - 루틴 진행률(`goal_type === 'sets'`): `details.sets`가 비어 있지 않은 배열이면 `sets.length`, 아니면 해당 활동 `Entry` 1건당 `1`세트로 집계.
  - 요약·통계(`total_sets`) 및 `AI 운동 복사`: `details.sets`에 유효한 세트가 있으면 그 개수, 없고 `details.reps > 0`이면 `1`세트, 그 외(`풋살/축구` 등 메모/유산소 전용 기록 및 `기록 측정` 벤치마크 `Entry`)는 `0`세트.
- **원탭 즉시 저장 버튼 노출 및 레이블 규칙** (프로토타입 `workout_routine_card_ux_prototype.html` 안 2 확정):
  - 대상: 일반 운동 루틴(`routine_type === 'regular'`) 항목 중 `Tracker Role`이 `Owner`/`Editor`이고, `supports_timer === false`이며, `prefill.latest_by_activity`에 해당 `Activity Type`의 직전 기록이 존재하는 경우.
  - 레이블 우선순위: `details.reps > 0` → `⚡ {reps}회`, `details.sets.length > 0` → `⚡ {sets.length}세트`, 그 외 직전 `details` 존재 시 → `⚡ 직전 기록`.
  - 직전 기록이 아직 없거나 `supports_timer === true`인 경우 원탭 버튼은 숨기고 `+ 기록` 버튼만 표시.
  - 기록 측정 루틴(`routine_type === 'benchmark'`) 항목은 원탭 버튼 없이 `+ 측정` 버튼만 표시.
- **원탭 저장 동작**:
  - 직전 기록의 `details`를 그대로 사용하고 `memo`는 `null`, `started_at`은 현재 시각으로 `Entry`를 즉시 생성한다(제한 규칙 확인이 필요한 경우 기존 확인 모달 흐름을 따른다).
  - 요청 진행 중 해당 항목의 중복 탭을 방지하고, 저장 성공 시 상태 토스트를 표시하며 루틴 진행률·타임라인·`prefill`이 즉시 갱신된다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항이 아닌 사용자 관점의 외부 관찰 동작(UI 렌더링, 상태 전이, 통계/진행률 집계 결과)을 검증한다.
- **사전 합의된 테스트 심 (Pre-agreed Testing Seams)**:
  1. **Backend HTTP API 심 (`FastAPI TestClient` + 격리 SQLite DB 세션)**: Catches `reps` 기반 `Entry`·`sets` 배열 `Entry`·메모 전용/벤치마크 `Entry` 간 통계(`total_sets`) 및 `AI 운동 복사` 집계 불일치 / Misses 프론트엔드 UI 렌더링, 원탭 버튼 레이블·노출 조건, 모바일 터치/CSS 레이아웃.
  2. **Frontend `TrackerShell` + `InMemoryTrackerTransport` 통합 심**: Catches `오늘의 운동` 루틴 `sets` 목표 진행률 계산, 직전 기록 유무·타이머 여부에 따른 원탭 버튼 노출/레이블, 원탭 즉시 저장→진행률 `+1세트`·타임라인·토스트 반영, `+ 기록`/`+ 측정` 모달 오픈, `Viewer` 읽기 전용 제약 / Misses 실제 HTTP 직렬화·SSE 멀티탭 동기화, 실제 모바일 Safari/Chrome 렌더링.
- **참고할 기존 테스트 패턴(Prior art)**:
  - 백엔드: `test_workout_stats_and_ai_copy`
  - 프론트엔드: `WorkoutHome.test.tsx`, `WorkoutLogging.test.tsx`

## Out of Scope (범위 제외 사항)

- 루틴 항목별 고정 기본값 설정 스키마 추가
- 기록 탭에서 루틴 구성(활동 편입) 편집 UI
- 원탭 생성 전용 Undo-delete 토스트 구현
- `babycare`·`diet`·`general` 트래커 홈 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 규칙(Red-Green-Refactor), 격리 테스트 원칙, 모바일 우선 반응형 및 브라우저 지원 정책을 준수한다.
