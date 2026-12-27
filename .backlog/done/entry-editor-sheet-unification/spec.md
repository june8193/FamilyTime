# Spec: Entry·Active Timer 편집 시트 수명주기 및 직렬화 통합 (`entry-editor-sheet-unification`)

## Problem Statement (문제 정의)

`Entry` 신규 기록 시트, `Entry` 상세 수정 시트, `Active Timer` 보정 시트 3종이 폼 검증, 초안 상태, 오류/제출 중 처리, `BottomSheetDialog` 프레임, `EntryFieldsSection` 배선을 각자 복제하고 있습니다. 또한 상위 `Tracker` 화면 쉘이 프리셋·핵심 필드 옵션 갱신·제한 규칙 확인·야간 수면 구간 클로저를 3번 중복 조립하고 있으며, 신규 기록 시트만 `effectiveTimes` 단일 초 단위 보존 직렬화 경로를 사용하지 않아 다른 두 시트와 동작이 갈라져 있습니다.

## Solution (해결 방안)

UI 변경 없이 순수 구조 리팩토링으로서, 3개 편집 시트의 공통 수명주기(초안 상태, `effectiveTimes` 기반 단일 시간 직렬화, 폼 검증, 제한 규칙 확인, 오류·제출 중 상태, `BottomSheetDialog` 프레임)를 하나의 깊은 편집 시트 모듈로 통합하고, 3개 시트는 각 모드의 고유 행동(삭제 확인, 벤치마크/타이머 시작, 진행 저장/보정 종료/취소)만 담당하는 얇은 어댑터로 축소합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want quick entry creation, entry editing, and active timer correction sheets to follow the exact same time-serialization precision rules (`effectiveTimes`), so that second-level timestamps behave consistently across all three flows.
2. As a maintainer, I want shared sheet lifecycle, validation, error/submitting states, and `Tracker` shell context wiring unified in one deep module, so that upcoming UX improvements (like a top-pinned save button) only need to be implemented once instead of three times.

## Implementation Decisions (구현 결정사항)

- **UI·레이아웃 무변경 원칙**: 이번 스펙은 순수 구조 리팩토링이며, 저장 버튼 상단 고정이나 버튼 디자인 리프레시 등 시각적 변경은 별도 UI 단계로 분리합니다.
- **통합 편집 시트 코어 모듈**:
  - 공통 책임: `useEntryDraft` 기반 초안 수명주기, `effectiveTimes` 단일 시간 직렬화 경로, 접근성 폼 검증(`useAccessibleFormValidation`), 제출 중/오류 상태 처리, 제한 규칙 확인, `BottomSheetDialog` 프레임 및 공통 `EntryFieldsSection` 배선.
  - **신규 기록 시트 시간 직렬화 통일**: 기존 직접 분 단위 변환 대신 다른 두 시트와 동일한 `effectiveTimes` 기반 초 단위 보존 직렬화 경로를 사용합니다.
- **얇은 모드 어댑터**:
  - 신규 기록: 벤치마크 입력 전환, `타이머 시작` 보조 액션, 제한 규칙 확인 연동.
  - 상세 수정: `Viewer` 읽기 전용 격리, 삭제 확인 다이얼로그, 수정 이력 표시.
  - `Active Timer` 보정: `진행 정보 저장`, `보정 후 종료`, `타이머 취소` 확인 액션.
- **상위 쉘 중복 배선 제거**: 프리셋·핵심 필드 옵션 갱신·야간 수면 구간 클로저를 3개 시트에 반복 전달하는 누수를 공통 컨텍스트/헬퍼로 수렴시킵니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend Entry Sheet Integration Seam (Vitest + React Testing Library + inMemoryTrackerTransport)`: Catches `Entry` 생성/수정/`Active Timer` 보정 흐름, 3개 시트 공통 `effectiveTimes` 초 단위 보존, 제한 규칙 확인, 검증/서버 오류 표시, 제출 중 잠금, `Viewer` 읽기 전용 격리, 삭제/취소 확인 및 기존 모바일 레이아웃 테스트 회귀 / Misses 실제 모바일 가상 키보드 뷰포트 상호작용 및 실기기 네트워크 지연.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 `EntryDetailModal`, `ActiveTimerSheet`, `BottomSheetsMobileLayout`, `TimerDurationControls`, `BabycareLogging`, `WorkoutLogging` 테스트.

## Out of Scope (범위 제외 사항)

- 활동 수정/생성 모달의 저장 버튼 상단 고정 및 하단 `ft-safe-bottom` 여백 제거(별도 UI 개선 단계에서 진행)
- 사각형·알약 버튼 디자인 리프레시
- 큰글씨 모드 삭제

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor)를 준수합니다.
- 후속 UI 단계에서 상단 고정 헤더를 3개 시트에 한 번에 적용할 수 있도록 헤더/푸터 슬롯 경계를 깔끔하게 유지합니다.
