# 02 — 운동 루틴 카드 원탭 즉시 기록 및 명시적 기록 버튼

**Spec:** [spec.md](../spec.md)

**What to build:** `오늘의 운동` 루틴 카드의 각 항목에 명시적 액션 버튼(`+ 기록`, 기록 측정은 `+ 측정`)과 직전 기록(`prefill.latest_by_activity`) 기반 원탭 즉시 저장 버튼(`⚡ 10회` / `⚡ N세트` / `⚡ 직전 기록`)을 제공하여, 원탭 시 모달 없이 직전 `details`(일회성 `memo` 제외)로 즉시 `Entry`를 생성하고 중복 탭 방지·저장 토스트·진행률 `+1세트` 및 타임라인 즉시 갱신까지 완결되는 E2E 동작.

**Blocked by:** 01-reps-entry-set-counting

**Status:** resolved

- [x] 일반 운동 루틴 카드 각 항목에 명시적 `+ 기록` 버튼이 표시되고, 클릭 시 직전 값이 프리필된 상세 기록 모달이 열려 수정·저장할 수 있다.
- [x] 일반 운동 루틴 항목 중 `prefill.latest_by_activity`에 직전 기록이 있고 `supports_timer`가 `false`인 경우, 직전 값 레이블(`⚡ {reps}회` → `⚡ {N}세트` → `⚡ 직전 기록`)을 가진 원탭 즉시 저장 버튼이 함께 표시된다. 직전 기록이 없거나 타이머 활동이면 원탭 버튼은 숨겨진다.
- [x] 원탭 버튼을 누르면 모달 없이 직전 기록의 `details` 그대로(`memo: null`) 즉시 `Entry`가 저장되며, 저장 진행 중 중복 탭이 방지되고 완료 토스트와 함께 루틴 카드 세트 수(`+1세트`)·진행률 바·타임라인이 즉시 갱신된다.
- [x] 기록 측정(`benchmark`) 루틴 카드 각 항목에는 원탭 버튼 없이 `+ 측정` 버튼이 표시되며, 클릭 시 기존 PR 참조 측정 모달이 열린다.
- [x] `Viewer` 역할(`Tracker Role`)에서는 원탭·`+ 기록`·`+ 측정` 버튼이 비활성화(또는 편집 불가) 상태를 유지한다.
- [x] Frontend `TrackerShell` + `InMemoryTrackerTransport` 심 테스트가 TDD(Red-Green-Refactor)로 작성되어 통과하고 기존 운동 홈·로깅 테스트 회귀가 없다.
