# 02 — 3개 편집 시트 어댑터 전환 및 TrackerShell 중복 배선 제거

**Spec:** [spec.md](../spec.md)

**What to build:** 상세 수정, 신규 기록, `Active Timer` 보정 3개 시트를 01의 통합 코어 위 얇은 모드 어댑터로 전환(신규 기록 시트도 `effectiveTimes` 단일 직렬화 경로로 통일)하고, 상위 `Tracker` 화면 쉘의 프리셋·옵션·야간 수면 구간 클로저 3중 조립을 제거한다.

**Blocked by:** 01-entry-editor-sheet-core-and-serialization

**Status:** ready-for-agent

- [ ] 3개 편집 시트가 모두 통합 코어를 사용하며, 신규 기록 시트도 `effectiveTimes` 기반 단일 시간 직렬화 경로를 사용한다.
- [ ] 상위 `Tracker` 화면 쉘에서 세 시트로 넘기던 프리셋·핵심 필드 옵션·야간 수면 구간 중복 클로저 조립이 단일화된다.
- [ ] UI 변경 없이 기존 `EntryDetailModal`, `ActiveTimerSheet`, `BottomSheetsMobileLayout`, `TimerDurationControls`, `BabycareLogging`, `WorkoutLogging` 및 전체 프론트엔드 테스트·타입체크·린트·빌드가 통과한다.
