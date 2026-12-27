# Spec: 토스트 팝오버 안정화 및 순서 변경 인터랙션 개선 (`modern-web-interactive-polish`)

## Problem Statement (문제 정의)

네이티브 Popover 미지원 브라우저에서 조건부 동적 폴리필 로드가 완료되기 전에 첫 토스트가 표시 요청되면 실패 후 재시도되지 않아 알림이 누락될 수 있고, 모달 `<dialog>`가 열린 상태에서 발생한 배경 토스트는 외부 DOM의 `inert` 상태로 인해 스크린리더에 전달되지 않고 버튼 조작도 불가하며, 토스트 수동 닫기 후 포커스가 유실됩니다.

또한 활동 유형(`Activity Type`) 순서 변경 목록(`SortableList`)은 요소 범위 뷰 트랜지션 미지원 브라우저(Safari/Firefox)에서 문서 전체 `document.startViewTransition`으로 폴백해 Top Layer 모달을 가릴 위험이 있고, 연속 입력 시 rejection 처리·스크롤 클리핑·모션 축소 규칙이 누락되어 있습니다. 드래그 중 형제 항목을 실시간 재배열해 화면이 흔들리며, `lostpointercapture` 정리 및 키보드 이동 후 뷰포트 스크롤·스크린리더 안내 보호용 포커스 지연도 빠져 있습니다.

## Solution (해결 방안)

`ToastRegion`·`ToastController`·`NativeDialog` 연동으로 폴리필 로드 완료 후 자동 재표시, 모달 오픈 중 백그라운드 토스트 보류·큐잉 및 닫힘 시 일괄 플러시, 수동 닫기 시 포커스 복원을 구현합니다.

`SortableList`와 `useSortableList`는 요소 범위 뷰 트랜지션 전용(미지원 시 즉시 업데이트)으로 전환하고, 드롭 위치 마커 + `pointerup` 1회 커밋, `lostpointercapture` 복구, 키보드 이동 후 `scrollIntoView` 및 약 500ms 디바운스 포커스로 정돈합니다.

## User Stories (사용자 스토리)

1. As a `Member` using a browser without native Popover support, I want the first toast notification to display reliably once the conditional polyfill finishes loading, so that I never miss important feedback.
2. As a `Member` interacting with an open modal `<dialog>`, I want background status, alert, or undo toasts to be queued with paused timers and flushed when all modals close, and focus to return to the next toast or my prior element when I dismiss a toast manually, so that screen readers announce every message and keyboard focus never vanishes.
3. As a `Member` reordering `Activity Type` items by touch or mouse drag, I want a stable drop marker instead of live sibling jitter, a single reorder commit on `pointerup`, and safe rollback on `lostpointercapture`, so that dragging feels calm and predictable.
4. As a keyboard or screen-reader `Member` reordering `Activity Type` items, I want scoped view transitions only where supported (never blocking Top Layer modals), automatic scrolling of moved items into view, and a debounced focus restoration (~500ms) so live-region position announcements are not interrupted.

## Implementation Decisions (구현 결정사항)

- **토스트 폴리필·모달 큐·포커스 복원**:
  - Popover 미지원 환경에서 동적 폴리필 로드 Promise가 완료된 시점에 활성 토스트가 남아 있으면 `showPopover()`를 재호출합니다.
  - 단일 모달 래퍼(`NativeDialog`)가 열려 있는 모달 개수를 추적·구독 가능하게 노출하고, `ToastController`는 모달이 하나라도 열려 있는 동안 새로 도착한 상태/오류/실행취소 토스트를 자동 해제 타이머 없이 큐에 보류한 뒤, 모든 모달이 닫히면 순차/일괄 플러시하며 타이머를 시작합니다(모달 내부 인라인 피드백은 그대로 유지).
  - 토스트 영역 내부 버튼(`실행 취소`, `닫기`)에 포커스가 진입하기 직전의 포커스 요소를 기억하고, 수동 닫기 시 남아 있는 다른 토스트 버튼이 있으면 그쪽으로, 없으면 직전 포커스 요소(DOM에 연결된 경우)로 포커스를 복원합니다.
- **순서 변경 드롭 마커·요소 스코프 전환·키보드 보강**:
  - 요소 범위 `startViewTransition` 지원 여부(`'startViewTransition' in Element.prototype`)가 참이고 모션 축소(`prefers-reduced-motion: reduce`)가 아닐 때만 리스트 요소의 `startViewTransition`을 호출하며, 미지원 환경에서는 문서 전체 폴백 없이 즉시 상태를 갱신합니다.
  - 반환된 transition의 `.ready.catch(() => {})`로 연속 입력 시 미처리 rejection을 차단하고, 스크롤되는 리스트 클리핑(`view-transition-group: contain` 및 `::view-transition-group-children` 클리핑)과 `prefers-reduced-motion: reduce` 내 `animation: none !important`를 적용합니다.
  - 포인터 드래그 중에는 원본 리스트 순서를 유지한 채 목표 삽입 위치에 시각적 드롭 마커(인디케이터)만 표시하고, `pointerup` 시점에 1회만 순서를 커밋합니다. 드래그 중 `lostpointercapture` 이벤트가 발생하면 포인터 취소와 동일하게 드래그를 안전하게 정리·복원합니다.
  - 키보드(`ArrowUp`/`ArrowDown`)로 항목을 이동한 뒤 이동된 항목이 스크롤 컨테이너 밖으로 벗어나지 않도록 `scrollIntoView({ block: 'nearest', inline: 'nearest' })`를 호출하고, VoiceOver/Safari에서 `role="status"` 위치 변경 안내가 즉시 끊기지 않도록 핸들 포커스 복원을 약 500ms 디바운스(언마운트 또는 후속 입력 시 타이머 정리)합니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Toast Popover & Modal Queue Seam (Vitest + React Testing Library)`: Catches 폴리필 비동기 로드 완료 후 `showPopover()` 재시도, `NativeDialog` 오픈 중 토스트 큐잉·타이머 보류 및 닫힘 시 일괄 플러시, 수동 닫기 시 다음 토스트 또는 직전 포커스 요소 복원 / Misses 실제 iOS Safari 구버전 Top Layer 렌더링 및 실제 스크린리더(VoiceOver) 음성 발화 타이밍.
  - `SortableList Pointer & Keyboard Seam (Vitest + React Testing Library)`: Catches 요소 범위 `startViewTransition` 전용 실행(문서 폴백 제거 및 `.ready` rejection 안전 처리), 드래그 중 드롭 마커 표시 및 `pointerup` 1회 커밋, `lostpointercapture` 취소 복구, 키보드 이동 후 `scrollIntoView` 및 디바운스 포커스 유지 / Misses 실기기 터치 스크롤 관성 및 Chrome 147+ 요소 스코프 뷰 트랜지션 프레임 감각.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 `ToastRegion`, `toastController`, `NativeDialog`, `SortableList`, `QuickOrderModal`, `globalStylesContract` 테스트.

## Out of Scope (범위 제외 사항)

- 스킵 링크·뷰/모달 `<h1>`·위험 확인창 `autofocus`·CSS 점진적 향상·`toSorted()` (`modern-web-a11y-and-css-polish` 피처에서 진행)
- UI 버튼/알약 디자인 리프레시 및 상단 고정 저장 헤더
- 릴리즈·배포 및 백엔드 API 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 브라우저 지원 정책을 준수합니다.
- UI 리프레시 피처들과 수정 영역 겹침이 거의 없어 병렬 실행이 가능하며, 두 티켓(`01`, `02`) 역시 서로 독립적입니다.
