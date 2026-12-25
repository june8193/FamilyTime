# 02 — 루틴 항목 내 진행 중 타이머 실시간 경과시간 및 직접 종료 인라인 제어

**Spec:** [spec.md](../spec.md)

**What to build:** 오늘의 운동 프로젝션에 실행 중인 `Active Timer` 객체를 연결하고, 루틴 직접 항목 및 부위 하위 활동 행에서 정적 `진행 중` 배지·`타이머 보기` 버튼 대신 1초 단위 실시간 경과시간(좌/우 포함)과 직접 `종료` 버튼을 인라인으로 제공해 스크롤 없이 타이머를 확인·종료·보정할 수 있게 한다.

**Blocked by:** 01-routine-row-two-tier-layout

**Status:** resolved

- [x] 오늘의 운동 프로젝션이 일반 활동 항목과 부위 하위 활동 항목에 `runningTimer: EntryItem | null`을 노출하고, 루틴 카드에 `hasActiveTimer: boolean`을 노출한다.
- [x] 섹션 내 실행 중인 `Active Timer`가 1개 이상일 때만 가시성 인지 1초 주기 클럭(`useVisibilityNow`)으로 실시간 경과시간(`MM:SS`, `side`가 있으면 `좌 MM:SS` / `우 MM:SS`)을 갱신한다.
- [x] 실행 중인 타이머가 있는 직접 항목·부위 하위 활동 행에서 정적 `진행 중` 배지와 `타이머 보기` 버튼을 제거하고, 인라인 경과시간 버튼과 `종료` 버튼을 액션 바에 표시한다.
- [x] 인라인 `종료` 버튼 클릭 시 타이머를 즉시 종료하고 행을 시작 버튼 상태로 되돌리며 진행률과 `recommendedSide` 강조를 갱신한다. `overdue` 상태인 타이머는 `ActiveTimerBanner`와 동일하게 `ActiveTimerSheet`를 연다.
- [x] 인라인 경과시간 버튼 클릭 시 `ActiveTimerSheet`를 열어 시작 시각·세부 정보 보정 및 취소가 가능하도록 한다.
- [x] `pendingEntryIds`에 포함된 타이머는 인라인 컨트롤을 비활성화(`aria-busy`)하고, `Viewer` 역할에서는 실시간 경과시간만 표시하고 `종료` 버튼은 숨긴다.
- [x] 상단 `ActiveTimerBanner`는 기존 동작을 유지하며, 더 이상 사용되지 않는 스크롤 이동 콜백 연결은 정리한다.
- [x] 사전 합의된 테스트 심(`Frontend Workout Home Integration Seam` + fake timers)에서 1초 갱신, `좌`/`우` 접두 표기, 직접 종료 후 추천 방향 전환, `overdue` 보정 시트 분기, 경과시간 탭 → `ActiveTimerSheet`, 부위 하위 활동 인라인 타이머, `pending` 잠금, `Viewer` 격리를 검증한다.
