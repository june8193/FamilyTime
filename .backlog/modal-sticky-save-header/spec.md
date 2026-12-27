# Spec: 활동 수정·입력 모달 상단 고정 저장 헤더 (`modal-sticky-save-header`)

## Problem Statement (문제 정의)

`Entry` 상세 수정, 신규 기록, `Active Timer` 보정, `Workout Routine` 편집, `Routine Rule` 편집 바텀시트 모달들이 단일 스크롤 컨테이너 안에 헤더·본문·푸터·이력을 함께 담고 있고, 메인 페이지용 하단 안전 여백(`ft-safe-bottom`, 약 84px 이상)까지 재사용되어 불필요한 빈 여백이 생깁니다. 특히 iOS Safari Standalone PWA에서 가상 키보드가 열리면 하단의 `저장` 버튼이 키보드 뒤로 가려져, 값을 수정한 뒤 매번 키보드를 내리고 아래까지 스크롤해야 저장할 수 있는 불편이 있습니다. 또한 상단 `닫기`와 하단 `닫기`/`취소` 버튼이 중복 배치되어 있습니다.

## Solution (해결 방안)

바텀시트 프레임이 **상단 고정 액션 헤더**와 **독립 스크롤 본문**을 분리하도록 개선하고 불필요한 하단 84px 공백을 제거합니다. 통합된 `EntryEditorSheet` 코어와 형제 폼 모달(`WorkoutRoutineModal`, `RoutineRuleModal`) 모두 `[취소 | 제목 | 저장]` 상단 고정 헤더(`form="<id>"` 표준 연동)를 채택하고, `삭제`와 기록 이력은 본문 최하단으로 안전하게 분리하며 오류 배너(`role="alert"`)는 스크롤 영역 최상단에 배치합니다.

## User Stories (사용자 스토리)

1. As a mobile `Member`, I want the `저장` button to stay pinned at the top of entry editing and creation sheets even while the virtual keyboard is open and the body scrolls, so that I can save immediately without scrolling down.
2. As a `Member`, I want duplicate `닫기`/`취소` buttons removed and the destructive `삭제` action cleanly separated at the bottom below the form fields, so that accidental deletion is prevented and mobile headers stay crisp.
3. As a `Viewer` `Tracker Role`, I want read-only detail sheets to show `[닫기 | 제목]` without a `저장` or `삭제` action, so that RBAC isolation remains intact.
4. As a `Member` editing long `Workout Routine` or `Routine Rule` forms, I want the same top-pinned `[취소 | 제목 | 저장]` header pattern, so that every form sheet behaves consistently.
5. As a `Member`, I want validation or server submission errors (`role="alert"`) to appear right beneath the pinned header at the top of the scroll area, so that pressing top `저장` immediately reveals what went wrong.

## Implementation Decisions (구현 결정사항)

- **바텀시트 레이아웃 분리**:
  - 바텀시트 루트를 수직 flex(`overflow-hidden`, `max-h-[92dvh]` 모바일 / `sm:max-h-[90dvh]` 데스크톱)로 전환하고, 고정 헤더(`shrink-0`)와 독립 스크롤 본문(`min-h-0 flex-1 overflow-y-auto`)을 분리합니다.
  - 메인 페이지 내비게이션 회피용 `ft-safe-bottom` 여백을 모달 내부에서 제거하고, 본문 하단에만 최소 안전 영역 여백(`pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]`)을 부여합니다.
- **상단 고정 액션 헤더 & HTML5 `form` 연동**:
  - `EntryEditorSheet` 코어 1곳의 슬롯을 전환해 3개 시트(`Entry` 상세 수정, 신규 기록, `Active Timer` 보정)가 일괄 적용되도록 합니다.
    - 상세 수정: `[취소 | {활동명} 상세 | 저장]` (`Viewer` 시 `[닫기 | {활동명} 상세]`). `삭제` 및 기록 이력은 스크롤 본문 최하단에 분리 배치합니다.
    - 신규 기록: `[취소 | {활동명} 기록 | 저장]`. 타이머 지원 `Activity Type`의 `타이머 시작` 보조 액션은 헤더 과밀을 피하기 위해 본문 최상단 또는 하단 보조 영역에 분리 배치합니다.
    - `Active Timer` 보정: `[닫기 | {활동명} 보정 | 종료]` (`Viewer` 시 `종료` 숨김). `진행 정보 저장`과 `타이머 취소`는 본문 하단에 분리 배치합니다.
  - `WorkoutRoutineModal`과 `RoutineRuleModal`에도 동일한 `[취소 | 제목 | 저장]` 상단 고정 헤더를 적용하고 하단 중복 버튼을 제거합니다.
  - 상단 제출 버튼은 `<button type="submit" form={formId}>`로 연결해 네이티브 검증, 접근성 검증 훅, `Enter` 키 제출과 완전히 호환되도록 합니다.
- **오류 배너 위치 및 포커스 정책**:
  - `role="alert"` 오류 배너는 스크롤 본문 최상단(헤더 바로 아래)에 배치해 상단 `저장` 실패 시 즉시 보이게 합니다.
  - 모바일에서 시트를 열자마자 가상 키보드가 강제로 뜨지 않도록 입력 필드 자동 포커스는 지양합니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend Modal Sticky Header & BottomSheet Seam (Vitest + React Testing Library)`: Catches 바텀시트 고정 헤더/독립 스크롤 분리, `ft-safe-bottom` 제거, `<button type="submit" form={formId}>` 연동 제출, 중복 `닫기`/`취소` 제거, 하단 `삭제`/이력 분리, `role="alert"` 오류 배너 상단 배치, `Viewer` 읽기 전용 격리, 형제 폼 모달(`WorkoutRoutineModal`·`RoutineRuleModal`) 헤더 일관성 / Misses 실기기 iOS Safari 가상 키보드 리사이즈 애니메이션 및 픽셀 단위 감각.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 바텀시트 모바일 레이아웃, `EntryEditorSheet`, `EntryDetailModal`, `QuickEntryModal`, `ActiveTimerSheet`, `WorkoutRoutinesSettings`, `RoutineRulesSettings` 테스트.

## Out of Scope (범위 제외 사항)

- 메인 기록 화면 및 설정 화면의 버튼·알약 디자인 시스템 리프레시(`mobile-ui-button-pill-refresh` 피처에서 진행)
- 신규 폼 필드 추가 또는 백엔드 API 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 브라우저 지원 정책(iOS Safari Standalone PWA, Android Chrome, 주요 데스크톱)을 준수합니다.
- 앞서 통합된 `EntryEditorSheet` 코어를 그대로 활용해 3종 시트를 단일 지점에서 일괄 전환합니다.
