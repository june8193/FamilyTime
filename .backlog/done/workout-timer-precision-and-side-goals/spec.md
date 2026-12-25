# Spec: 운동 타이머 0초 시작, 좌/우 각각 목표 및 듀얼 원탭 시작

## Problem Statement (문제 정의)

1. 운동 `Category`의 `Activity Type`은 기록 모달을 거쳐 `Active Timer`를 시작하는데, 모달의 분 단위 `시작 시각` 입력값이 초를 `:00`으로 절사한 값을 그대로 전송해 타이머가 0초가 아닌 현재 시각의 초(0~59초+)부터 시작한다.
2. 진행 중 `Active Timer` 보정 시트나 완료된 `Entry` 상세 모달에서 시각을 수정하지 않고 `방향(좌/우)`·`메모`만 저장해도 기존 초가 `:00`으로 덮어써져 30초 스트레칭 같은 짧은 `Entry`의 소요 시간이 소실된다.
3. 타임라인·상세 모달의 소요 시간 표시가 분 단위 반올림만 지원해 30초·1분 30초 같은 짧은 `Entry`의 실제 시간이 누락되거나 왜곡된다.
4. 일반 운동 루틴 항목은 단일 총합 목표만 지원해 방향(`side`)이 있는 `Activity Type`에서 한쪽만 60초 수행해도 `목표 달성`으로 처리되며, `오늘의 운동` 루틴 카드에서 `좌`/`우` 중 원하는 쪽을 원탭으로 바로 `Active Timer` 시작할 수 없다.

## Solution (해결 방안)

1. 기록 모달의 `타이머 시작` 버튼은 모달의 분 단위 `시작 시각` 입력값과 무관하게 항상 **클릭 시점(`0분 00초`)**으로 `Active Timer`를 시작한다.
2. `Active Timer` 보정 시트·`Entry` 상세 모달에서 수정하지 않은 `시작 시각`/`종료 시각`은 원본 ISO의 초를 그대로 보존하고, 상세 모달 `소요 시간`도 유효 시각 기준으로 계산한다.
3. 소요 시간 포맷을 개선해 **1분 미만은 초 단위(`30초`), 1분 이상 10분 미만은 분+초(`1분 30초`, 정분은 `3분`), 10분 이상은 분 반올림(`12분`, `1시간 20분`)**으로 표시한다.
4. 일반 운동 루틴의 방향(`side`) 지원 개별 `Activity Type` 항목에 **`좌/우 각각 목표` (`goal_per_side`)** 옵션을 추가해 양쪽 모두 목표를 채워야 달성 처리하고, 진행바는 각 방향 상한 합산(`50% + 50%`)으로 계산한다.
5. `오늘의 운동` 루틴 카드의 타이머 지원 항목에 **`▶ 좌` · `▶ 우` 듀얼 원탭 시작**(`side` 없는 종목은 `▶ 시작`, 진행 중에는 상단 `Active Timer` 배너로 이동하는 `타이머 보기`)을 추가하고, 미완료/반대편 방향을 스마트 강조한다.

## User Stories (사용자 스토리)

1. As a Member, I want the `타이머 시작` button in the quick-entry modal to always start the `Active Timer` at the exact click timestamp (`0분 00초`), so that elapsed seconds are never polluted by minute truncation or time spent filling out the modal.
2. As a Member, I want non-time edits (such as `side` or `memo`) in the `Active Timer` correction sheet and completed `Entry` detail modal to preserve unmodified original timestamp seconds, while still applying any timestamp I explicitly edit, so that short timed stretching records keep their exact durations.
3. As a Member, I want completed `Entry` durations under 1 minute to display in seconds (`30초`), durations from 1 minute up to under 10 minutes to display in minutes and seconds (`1분 30초`, exact minutes as `3분`), and durations of 10 minutes or more to display in rounded minutes (`12분`, `1시간 20분`) on both the timeline and detail modal, so that short intervals match my routine progress.
4. As a Member, I want to enable `좌/우 각각 목표` on a regular workout routine item targeting a `side`-enabled `Activity Type`, so that both left and right sides must independently meet the target before the item and routine are marked achieved.
5. As a Member, I want per-side progress (`좌 30/30초 · 우 0/30초`, `각 30초`, and a 50%+50% capped progress bar) displayed on `오늘의 운동` routine cards, so that doing 60 seconds on one side alone never shows 100% completion.
6. As a Member, I want dual one-tap start buttons (`▶ 좌` and `▶ 우`) on `side`-enabled timer activities and a single `▶ 시작` button on non-`side` timer activities inside `오늘의 운동` routine cards (with smart highlighting of the incomplete/opposite side, or neutral styling when starting fresh), so that I can start whichever side I choose in a single tap at `0분 00초`.
7. As a Member, I want the one-tap timer start button(s) to switch to a `타이머 보기` button while an `Active Timer` is running for that `Activity Type` and smoothly scroll me to the active timer banner, so that I can quickly stop or adjust the running timer without accidentally triggering duplicates.
8. As a Member, I want existing routines with `goal_per_side` disabled—or whose `Activity Type` later has `side` turned off—to safely fall back to total-goal tracking, so that historical routine configurations remain usable.
9. As a Viewer, I want read-only access on `오늘의 운동` routine cards and `Entry` details with one-tap timer start buttons and time editing controls hidden, so that `Tracker Role` boundaries remain intact.

## Implementation Decisions (구현 결정사항)

- **핵심 스키마 및 도메인 계약** (프로토타입 `workout_timer_prototype.html` 확정):

  ```ts
  // WorkoutRoutineItem 확장 (DB: workout_routine_items.goal_per_side BOOLEAN NOT NULL DEFAULT 0)
  type WorkoutRoutineItemGoalExtension = {
    goal_per_side?: boolean // 기본값 false
  }

  // 좌/우 각각 목표 판정 불변식 (goal_per_side === true && side === true && goalValue > 0)
  const leftAchieved = leftValue >= goalValue
  const rightAchieved = rightValue >= goalValue
  const achieved = leftAchieved && rightAchieved
  const progressRatio =
    (Math.min(leftValue, goalValue) + Math.min(rightValue, goalValue)) / (goalValue * 2)

  // recommendedSide 강조 규칙 (side === true)
  // 1) goal_per_side 활성화 && 한쪽만 미완료 (leftAchieved !== rightAchieved) -> 미완료 방향
  // 2) 그 외 직전 Entry의 side가 존재하면 -> 반대편 (getOppositeSide)
  // 3) 직전 Entry가 없고 양쪽 0이면 -> null (두 버튼 동일 중립 스타일)

  // formatDurationBetween 구간 규칙
  // totalSeconds <= 0         -> null
  // totalSeconds < 60         -> `${totalSeconds}초`
  // 60 <= totalSeconds < 600  -> rem === 0 ? `${mins}분` : `${mins}분 ${rem}초`
  // totalSeconds >= 600       -> 분 단위 반올림 (예: `12분`, `1시간 20분`)
  ```

- **모달 `타이머 시작` 0초 고정**: 기록 모달의 `타이머 시작` 액션은 `draft.startedAt` 대신 항상 클릭 시점의 정확한 ISO 타임스탬프(`new Date().toISOString()`)를 전송한다. `기록 저장` 액션은 기존처럼 `draft.startedAt`을 사용한다.
- **미수정 시각 원본 초 보존**: `Active Timer` 보정 시트와 `Entry` 상세 모달은 마운트 시점의 분 단위 입력 초기값을 기억하고, 저장 시 각 시각 입력값이 초기값과 동일하면 원본 ISO 타임스탬프(초 포함)를 그대로 유지한다. 변경된 시각만 입력값 기준으로 변환한다. 상세 모달의 `소요 시간` 표시도 유효 시각(미수정 시 원본 ISO) 기준으로 계산한다.
- **DB 마이그레이션 및 서버 검증 불변식**:
  - Alembic 마이그레이션으로 `workout_routine_items`에 `goal_per_side` (`BOOLEAN`, `NOT NULL`, 기본값 `0`) 컬럼을 추가해 기존 행을 `false`로 보존한다.
  - `goal_per_side=true`는 다음 조건 중 하나라도 해당하면 `422`로 거부한다: `routine_type == "benchmark"`, `muscle_group_id` 지정, `goal_type == "none"`, 대상 `Activity Type`의 `template_fields.side`가 `true`가 아님.
  - 루틴 설정 모달은 일반 루틴의 개별 `Activity Type` 항목이 `side: true`이고 `goal_type !== 'none'`일 때만 `좌/우 각각 목표` 체크박스를 노출하고, 조건을 벗어나면 `false`로 초기화한다.
  - 추후 `Activity Type`에서 `side` 옵션이 비활성화되면 프론트엔드 프로젝션은 안전하게 총합 목표로 폴백한다.
- **듀얼 원탭 타이머 시작 및 상태 전이**:
  - `오늘의 운동` 루틴 카드의 개별 활동 행 및 운동 부위 목표의 하위 활동 행 중 `supports_timer === true`인 항목에 적용한다(`Viewer` 권한에서는 숨김, 타이머 활동에는 `⚡` 버튼 미노출 유지).
  - `startDirectTimer`는 선택적 `detailsOverride`를 허용해 사용자가 누른 방향(`{ side: '좌' }` 또는 `{ side: '우' }`)을 낙관적 UI·중복 탭 잠금·409 충돌 롤백/재동기화와 함께 그대로 전송한다.
  - `buildDirectEntryPayload`는 `copy_previous_entry`가 켜져 있어도 `skipCopyPrevious` 필드(`side`)를 직전 값으로 덮어쓰지 않고 기본/추천값을 유지한다.
  - 원탭 시작 전 제한 규칙(restricted rule) 확인을 거친다.
  - `Active Timer`가 실행 중일 때는 `▶ ...` 버튼(들) 대신 `타이머 보기` 버튼을 노출하며 클릭 시 상단 `Active Timer` 배너로 부드럽게 스크롤한다(기존 단일 `진행 중` 배지 및 `+ 기록` 버튼 유지).
- **ADR-0001 준수**: `Entry.details`의 `side` JSON 구조와 `Active Timer` 유일성 불변식을 그대로 유지한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 사용자 관점의 공개 인터페이스와 외부 관찰 동작(API 응답/검증, 마이그레이션 적용, UI 렌더링, 상태 전이, 포맷 결과)을 검증한다.
- **사전 합의된 테스트 심 (Pre-agreed Testing Seams)**:
  1. **Backend HTTP API 심 (`FastAPI TestClient` + 격리 SQLite DB 세션 + Alembic 마이그레이션 검증)**: Catches `workout_routine_items.goal_per_side` 마이그레이션·저장·조회, `benchmark`/`muscle_group`/`goal_type='none'`/비방향 `Activity Type`에 대한 `422` 검증 누락, 기존 루틴 하위호환(`goal_per_side=false`) 회귀 / Misses 프론트엔드 0초 타이머 시작, 모달 미수정 시각 원본 초 보존, `< 10분` 타임라인 포맷, 루틴 카드의 좌/우 진행바·듀얼 원탭 버튼 UI.
  2. **Frontend `TrackerShell` + `InMemoryTrackerTransport` 통합 심 (및 모달/타임라인 컴포넌트 공개 인터페이스 심)**: Catches 기록 모달 `타이머 시작` 0초 시작, `ActiveTimerSheet`/`EntryDetailModal` 미수정 시각 원본 초 보존 및 `소요 시간` 표시, `< 10분` 소요 시간 포맷 경계값, 루틴 설정의 `좌/우 각각 목표` 토글·저장, `오늘의 운동` 카드의 50%+50% 진행률·달성 판정·`▶ 좌`/`▶ 우`/`▶ 시작`/`타이머 보기` 동작·제한 규칙 확인·`Viewer` 읽기 전용 제약 / Misses 실제 네트워크 HTTP 직렬화·SSE 멀티탭 동기화, 실제 iOS Safari/Android Chrome 스크롤·레이아웃 렌더링.
- **참고할 기존 테스트 패턴(Prior art)**:
  - 백엔드: 운동 루틴 API 검증 테스트 및 DB 백업·마이그레이션 검증 테스트 스위트
  - 프론트엔드: `ActiveTimerSheet`, `EntryDetailModal`, `EntryTimeline`, 운동 루틴 설정, `오늘의 운동` 홈, 라이브 스토어, 활동 카탈로그 테스트 스위트

## Out of Scope (범위 제외 사항)

- 좌/우 비대칭 개별 목표값 입력(예: 좌 30초, 우 45초)
- 카운트다운·알람 타이머 기능
- 시작/종료 시각 입력칸의 초 단위(`step="1"`) 직접 편집 UI
- 비타이머(`supports_timer: false`) 원탭 즉시 기록(`⚡`)의 좌/우 듀얼 버튼 확장
- 실제 운영 `준 운동` `Tracker`의 기존 루틴 데이터 수동 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 규칙(Red-Green-Refactor), 격리 테스트 원칙, 모바일 우선 반응형 및 브라우저 지원/폴백 정책을 준수한다.
- UI 참조 프로토타입: `workout_timer_prototype.html`
