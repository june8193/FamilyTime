# Spec: 운동 트래커 오늘의 운동 UI/UX 개선 (완료 간략 표시 · 인라인 타이머 · 2단 레이아웃)

## Problem Statement (문제 정의)

`workout` `Category` `Tracker` 홈 화면의 `오늘의 운동` 섹션에서 `Member`가 실제 운동 중 다음 세 가지 불편을 겪고 있습니다.

1. **완료된 항목·루틴의 시각적 과부하**: 목표를 달성한 `Activity Type`·부위 항목과 모든 항목이 끝난 루틴 카드가 미완료 항목과 동일한 부피(진행률 바, 상태 배지, 액션 버튼, `오늘 해제` 버튼)로 계속 펼쳐져 있어 남은 운동에 집중하기 어렵습니다.
2. **진행 중 `Active Timer` 가시성 단절**: 루틴 내부 항목(직접 활동 또는 부위 하위 활동)에서 타이머를 시작해도 `Active Timer` 배너가 화면 상단에 렌더링되어 스크롤 위치에서 보이지 않고, 해당 행에는 정적 `진행 중` 배지와 `타이머 보기` 버튼만 남아 경과시간 확인·종료 후 반대쪽 시작 흐름이 끊깁니다.
3. **모바일 화면의 버튼 이탈(Overflow)**: 타이머와 좌/우(`side`) 속성이 함께 있는 항목에서 상태 배지(좌/우·경과시간·목표 수치)와 액션 버튼(`▶ 좌`, `▶ 우`, `+ 기록`)이 `shrink-0`가 걸린 단일 행 컨테이너에 묶여 있어, 좁은 모바일 화면(예: `360px`, 터치 `44px` 타겟)에서 버튼이 카드 우측 밖으로 밀려나갑니다.

## Solution (해결 방안)

백엔드 API나 DB 스키마 변경 없이 프론트엔드 프로젝션과 UI 상태·레이아웃만으로 다음 세 가지를 제공합니다.

1. **2단 반응형 행 레이아웃**: 액션 버튼이 2개 이상인 항목은 1단(종목명·메모·상태 배지·목표 수치)과 2단(전용 우측 정렬 액션 바, `flex-wrap`)으로 분리하고 `shrink-0` 통합 래퍼를 제거해 모바일에서도 버튼 이탈을 원천 차단합니다. 버튼이 1개뿐인 단순 항목은 1줄 레이아웃을 유지합니다.
2. **인라인 실시간 타이머 컨트롤**: 루틴 항목(직접 활동 및 부위 하위 활동)에서 `Active Timer`가 실행 중이면 `타이머 보기` 버튼과 정적 `진행 중` 배지 대신, 해당 행 자리에 1초 단위 실시간 경과시간(좌/우 포함 예: `좌 00:23`)과 직접 `종료` 버튼을 표시합니다. 경과시간 또는 `overdue` 상태의 `종료`를 탭하면 보정 시트(`ActiveTimerSheet`)를 열고, 상단 `ActiveTimerBanner`는 기존대로 유지합니다.
3. **완료된 항목·루틴 간략 표시(접기/펼치기)**: 목표를 달성한 일반·부위 항목과 당일 측정 완료한 기록 측정(PR) 항목을 제자리 1줄 요약(`✓ 종목명 · 달성 수치`)으로 접고, 모든 항목이 완료된 루틴 카드는 1줄 헤더(`✓ 루틴명 · 목표 달성 N/N` 또는 `측정 완료 N/N`)로 접습니다. 탭하면 개별 펼침·재접기가 가능하며, `목표 없음` 항목은 접지 않고 `Active Timer`가 실행 중인 항목·루틴은 자동으로 펼친 상태를 유지합니다.

## User Stories (사용자 스토리)

1. As a `Member` on a narrow mobile device (`360px`, `44px` coarse touch target), I want multi-action workout rows (such as timer + left/right side controls on both direct `Activity Type` items and muscle-group child items) to split into a status row and a wrapped right-aligned action row while single-action rows stay compact on one line, so that no button overflows past the card edge.
2. As a `Member`, I want starting an `Active Timer` from a workout routine item or muscle-group child row to show live 1-second elapsed time (prefixed with `좌`/`우` when applicable) and a direct `종료` button right inside that row, so that I can monitor and stop the timer and immediately start the opposite side without scrolling up to the banner.
3. As a `Member`, I want tapping the inline live elapsed-time button (or tapping `종료` on an overdue timer) to open `ActiveTimerSheet` for time correction or cancellation, while `pendingEntryIds` disables inline controls during sync and `Viewer` `Tracker Role` sees elapsed time without the `종료` button, so that inline controls match existing safety and RBAC semantics.
4. As a `Member`, I want goal-achieved regular items (including `goal_per_side` when both sides are achieved), goal-achieved muscle-group items, and today-measured benchmark (PR) items to collapse in-place into a 1-line summary (`✓ 종목명 · 달성 수치`) while `목표 없음` (`goal_type: 'none'`) items remain uncollapsed, so that I can scan remaining work effortlessly without losing access to open-ended items.
5. As a `Member`, I want to tap a collapsed completed item to expand its full controls (for extra sets or timers) and tap to collapse it again, while any item with a running `Active Timer` automatically stays expanded and newly completed items auto-collapse, so that extra logging stays effortless and live timers are never hidden.
6. As a `Member`, I want regular and benchmark routines whose items are all completed to collapse into a 1-line header card (`✓ 루틴명 · 목표 달성 N/N` or `측정 완료 N/N`, hiding `오늘 해제` until expanded), while mixed routines containing a `목표 없음` item retain the `목표 달성` badge without hiding the uncompleted item, so that completed routines take minimal vertical space without obscuring remaining actions.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`, `Notice`).
  - 단일 `Entry` 테이블 + JSON `details` 하이브리드 스키마([ADR-0001](../../docs/adr/0001-hybrid-entry-json-schema.md)) 및 단일 포트 FastAPI + SSE 실시간 동기화([ADR-0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md)) 위에서 백엔드 API/DB 변경 없이 프론트엔드 프로젝션·UI·컴포넌트 로컬 상태만 변경합니다.
- **2단 반응형 행 레이아웃 계약**:
  - 직접 활동 행과 부위 하위 활동 행 모두에서 상태 배지와 액션 버튼을 묶던 통합 `shrink-0` 래퍼를 제거하고 `min-w-0 max-w-full`과 `flex-wrap`을 적용합니다.
  - 액션 버튼이 **2개 이상**인 항목(`▶ 좌`/`▶ 우`/`+ 기록`, `▶ 시작`/`+ 기록`, `⚡ 직전`/`+ 기록`, 인라인 타이머 `경과시간`/`종료`/`+ 기록`)은 **1단**(종목명·메모·좌/우/경과 배지·목표 수치) + 진행률 바 + **2단**(우측 정렬 전용 액션 행, `flex-wrap`)으로 분리합니다.
  - 액션 버튼이 **1개**뿐인 단순 항목(`+ 기록` 단독, `+ 측정` 단독, `+ 활동 추가` 단독)은 좁은 폭에서 자연 줄바꿈되는 컴팩트 1줄 레이아웃을 유지합니다.
- **인라인 실시간 타이머 계약**:
  - 오늘의 운동 프로젝션에서 일반 활동 항목 및 부위 하위 활동 항목에 `runningTimer: EntryItem | null`을 노출하고, 루틴 카드에 `hasActiveTimer: boolean`을 노출합니다.
  - 섹션 내 실행 중인 타이머가 1개 이상일 때만 가시성 인지 1초 주기 클럭(`useVisibilityNow`)을 활성화합니다.
  - 실행 중 `Active Timer`가 있는 행에서는 기존 정적 `진행 중` 배지와 `타이머 보기` 버튼을 제거하고, 인라인 실시간 경과시간 버튼(좌/우 속성이 있으면 `좌 MM:SS` / `우 MM:SS`, 없으면 `MM:SS` — 탭 시 `ActiveTimerSheet` 오픈)과 `종료` 버튼(`stopTimer` 호출, `overdue` 시 `ActiveTimerBanner`와 동일하게 `ActiveTimerSheet` 오픈)을 표시합니다.
  - `pendingEntryIds`에 포함된 타이머는 인라인 버튼을 비활성화(`aria-busy`)하고, `Viewer` 역할에서는 실시간 경과시간만 노출하고 `종료` 버튼은 숨깁니다.
  - 상단 `ActiveTimerBanner`는 그대로 유지하며, 사용처가 사라진 스크롤 이동 콜백 연결은 정리합니다.
- **완료 접기·펼치기 상태 머신** *(승인된 인터랙티브 프로토타입 기준 확정 계약)*:
  - 항목 완료 판정:
    - 일반 직접 항목: `hasGoal && (goalPerSide ? leftAchieved && rightAchieved : currentValue >= goalValue)`
    - 일반 부위 항목: `hasGoal && currentValue >= goalValue`
    - 기록 측정(PR) 항목: `todayValue !== null`
    - `goal_type: 'none'` 항목은 완료 기준이 없으므로 항상 미완료(비접힘)
  - 루틴 완료 및 노출 불변식:
    ```text
    allItemsCompleted = items.length > 0 && items.every(isItemCompleted)
    isItemExpanded    = Boolean(expandedItems[itemId]) || itemHasActiveTimer
    isRoutineCollapsed =
      allItemsCompleted && !expandedRoutines[routineId] && !routineHasActiveTimer
    ```
    - 일반 루틴에 `목표 있음`과 `목표 없음` 항목이 혼재된 경우, 목표 항목이 모두 달성되면 `목표 달성` 배지는 유지하되 `allItemsCompleted`는 `false`이므로 루틴 카드를 자동 접지 않습니다.
    - 추가 기록이나 타이머 종료로 항목이 완료 상태로 전이될 때 해당 항목의 수동 펼침 오버라이드(`expandedItems[itemId]`)를 해제해 자동으로 1줄 요약으로 접히도록 합니다.
  - 접힌 완료 항목: 원래 순서를 유지한 채 `✓`(부위 항목은 색상 점 포함) + 종목명 + 달성 수치 + 펼침 화살표만 표시하고(`aria-expanded="false"`), 진행률 바·메모·액션 버튼·부위 하위 활동 행을 숨깁니다.
  - 접힌 완료 루틴: `✓ 루틴명` + 요약 배지(`목표 달성 · N/N` 또는 `측정 완료 · N/N`) + 펼침 화살표만 표시하고(`aria-expanded="false"`), 항목 목록과 `오늘 해제` 버튼은 펼쳤을 때 노출합니다.
- **접근성 및 브라우저 지원**:
  - 루틴 카드 헤더에는 제목(`<h3>`)이 포함되므로 `<summary>` 내부 제목 중첩을 피하고 `aria-expanded` 기반 커스텀 disclosure 버튼을 사용합니다.
  - `GEMINI.md`의 브라우저 지원 정책(iOS Safari Standalone PWA, Android Chrome, 주요 데스크톱 브라우저) 및 `pointer: coarse` 환경 `44px` 터치 타겟 기준을 준수합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 레이아웃 래퍼 계약, 타이머 1초 갱신·종료·보정 시트 분기·`pending` 잠금·`Viewer` 격리, 완료 항목/루틴 접기·펼치기·자동 복귀·불변식 등 사용자 관점 외부 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend Workout Home Integration Seam (TrackerShell + createInMemoryTrackerTransport + Vitest / React Testing Library / fake timers)`: Catches 2단/1단 레이아웃 구조 및 `shrink-0` 오버플로우 유발 래퍼 제거, 인라인 실시간 타이머 1초 갱신·좌/우 표기·직접 `종료`·`overdue` 보정 시트 분기·경과시간 탭 시 `ActiveTimerSheet` 오픈·`pendingEntryIds` 낙관적 비활성화·`Viewer` 읽기 전용 격리, 완료 항목(`regular`·`goal_per_side`·`muscle_group`·`benchmark`) 및 완료 루틴의 자동 접기·개별 펼치기·추가 기록·재접기, `목표 없음` 비접힘 및 `Active Timer` 실행 중 자동 펼침 불변식 회귀 / Misses 실제 모바일 브라우저(`360px`, `pointer: coarse` 44px 타겟)의 픽셀 단위 CSS 렌더링·줄바꿈 시각 감각, 실기기 터치 피드백, 실제 백엔드 SQLite/SSE 멀티탭 네트워크 지연.
- *(위 심 목록은 `/to-spec-tickets` Step 4에서 사용자 승인되어 `/ticket-runner`의 사전 합의된 심(Pre-agreed Seams)으로 사용됩니다.)*
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 `WorkoutHome`, `ActiveTimersAndBanner`, `TimerDurationControls`, `TrackerSettingsMobileLayout` 테스트 패턴.

## Out of Scope (범위 제외 사항)

- 항목·루틴 접힘 상태의 서버/DB 또는 `localStorage` 영속화
- 상단 `ActiveTimerBanner`의 sticky/floating 고정 또는 제거
- `목표 없음` (`goal_type: 'none'`) 항목에 대한 수동 완료 체크 토글 추가
- 완료된 항목을 루틴 하단의 별도 그룹으로 재정렬하는 기능

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 격리된 테스트 환경 원칙을 준수합니다.
- 본 스펙의 접기·펼치기, 인라인 타이머, 2단 레이아웃 UX는 사용자 검토를 마친 인터랙티브 프로토타입을 기반으로 확정되었습니다.
