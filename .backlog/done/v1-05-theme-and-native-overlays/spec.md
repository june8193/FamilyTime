# Spec: v1-05 다크 모드·수동 테마 토글 · 반응형 타이포/폼 팩터 · 네이티브 오버레이 전환

## Problem Statement (문제 정의)

야간 수유·밤잠 기록이 빈번한 육아 `Tracker`임에도 현재 UI가 라이트 테마 전용 하드코딩 색상과 `px` 고정 초소형 텍스트로 구성되어 있어, 새벽 사용 시 눈부심이 크고 OS 글자 크기 설정이 반영되지 않으며, "큰 글씨" 모드에서도 하위 텍스트가 고정 크기로 남아 있습니다. 또한 모바일 입력창 포커스 시 iOS Safari 강제 화면 줌, 소형 버튼의 좁은 터치 타깃, 고대비(Forced Colors) 모드에서의 활성 `Tracker` 미식별 문제가 존재합니다.

아울러 8개의 모달·바텀시트(중첩 삭제 확인 포함)와 모바일 내비게이션 드로어가 일반 `<div>`로 구현되어 포커스 트랩·배경 `inert`·포커스 복귀·`Esc` 및 백드롭 클릭 닫기(light-dismiss)가 동작하지 않습니다. 고정 `z-index` 토스트 역시 Top Layer 모달 뒤에 가려지고 키보드 포커스 중에도 강제 소멸되는 문제가 있습니다.

## Solution (해결 방안)

프로젝트의 브라우저 지원 및 폴백 정책을 명문화하고, `<meta name="color-scheme">` + CSS `:root` `color-scheme` 동기화 및 `light-dark()` 시맨틱 토큰 기반의 자동 다크 모드와 3단계 수동 테마 토글(`시스템` / `라이트` / `다크`)을 도입합니다. 함께 상대 단위(`rem`/`em`) 타이포그래피·OS 텍스트 스케일·모바일 폼 팩터(`100dvh`, Safe Area, 44px 터치 타깃, iOS 자동 줌 방지)를 적용합니다.

모든 모달·바텀시트·중첩 삭제 확인창·모바일 내비게이션 드로어는 네이티브 `<dialog>`(`showModal()`)로, 토스트 알림은 상주 라이브 리전과 Top-Layer `[popover="manual"]` 구조로 단계적(Expand-Contract) 전환합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want the app to follow my system dark/light theme automatically while allowing a 3-state manual override (`시스템` showing current OS scheme, `라이트`, `다크`) without a flash of un-themed content (FOUC) and synced across tabs, so that night-time babycare logging is comfortable.
2. As a `Member`, I want OS text-scale opt-in, `rem`/`em`-based "큰 글씨" scaling without `px` locks, `100dvh` + Safe Area insets, 44×44px coarse-pointer touch targets, `max(1rem, 1em)` input font sizes preventing iOS auto-zoom, and non-color active `Tracker` indicators (`aria-current` + border/shape), so that mobile and high-contrast usability is reliable.
3. As an `Editor`, I want all modal and bottom-sheet overlays to use native `<dialog>` (`showModal()`) with focus containment, focus return, `Esc`/mobile-back dismissal, `closedby="any"` light-dismiss (with pointer-coordinate fallback), pure CSS `overscroll-behavior: contain` background scroll lock, and safe-action `autofocus` on destructive delete confirmation, so that keyboard and pointer behavior matches platform expectations.
4. As a `Member`, I want the mobile navigation drawer to open as a native `<dialog>` overlay synchronized with `aria-controls`/`aria-expanded`, supporting `Esc`, outside tap, and horizontal swipe-to-dismiss, so that switching `Subject`/`Tracker` on mobile feels native.
5. As an `Editor`, I want toast notifications rendered in a Top-Layer `[popover="manual"]` region (`role="region" aria-label="알림"`) with persistent DOM live regions (`polite` for status/undo vs `assertive` for conflicts/errors), a close button, and undo auto-dismissal paused while focused (`:focus-within`), so that notifications stay visible above modals and remain reachable by keyboard and screen readers.
6. As a `Member`, I want the AI Consultation Copy `<dialog>` to expose a keyboard-scrollable `<pre><code>` region (`tabIndex={0}`, `role="region"`, `aria-labelledby`) with inline copy status feedback, and the quick-action reorder `<dialog>` to announce order changes once via a live region with reduced-motion-safe transitions.

## Implementation Decisions (구현 결정사항)

- **참조 아키텍처 및 용어**:
  - 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 엄격히 준수합니다 (`Member`, `System Admin`, `Subject`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`).
  - 서빙 및 인증 구조는 [`0002-single-port-fastapi-sse-sync.md`](../../docs/adr/0002-single-port-fastapi-sse-sync.md) 및 [`0003-oauth-pkce-and-db-sliding-sessions.md`](../../docs/adr/0003-oauth-pkce-and-db-sliding-sessions.md)를 따릅니다.
- **브라우저 지원 및 폴백 정책**:
  - `Baseline Widely Available` 기능은 별도 폴백 없이 표준 API를 사용합니다.
  - `Newly Available` / `Limited Availability` 기능은 CSS 점진적 향상(`@supports`), 경량 기능 감지 폴백, 또는 조건부 동적 폴리필 로드를 적용해 iOS Safari Standalone PWA·Android Chrome·데스크톱 브라우저를 모두 지원합니다.
- **3단계 컬러 스킴 및 수동 테마 토글 계약**:
  - 상태 모델:
    | 상태 | 저장소(`localStorage`) | `<meta name="color-scheme">` `content` | 동작 |
    | :--- | :--- | :--- | :--- |
    | `system` (기본값) | 항목 제거 | `"light dark"` | OS `prefers-color-scheme` 추적 (현재 해석된 OS 테마 병기) |
    | `light` | `"light"` | `"light"` | OS 설정과 무관하게 라이트 테마 고정 |
    | `dark` | `"dark"` | `"dark"` | OS 설정과 무관하게 다크 테마 고정 |
  - OS `prefers-color-scheme`가 나중에 저장된 `"light"`/`"dark"`와 일치하더라도 저장값을 자동 삭제하지 않습니다.
  - FOUC 방지: `<meta name="color-scheme" content="light dark">` 직후 동기 인라인 `<script>`(`try/catch` 보호)로 초기 페인트 전 `<meta>`를 복원하며, `window` `'storage'` 이벤트로 다른 탭의 테마 변경을 동기화합니다.
  - CSS `:root`는 기본값 `color-scheme: light dark`를 유지하고 `:root:has(> head > meta[name="color-scheme"][content="dark"])` / `[content="light"]`로 오버라이드를 매핑하며, `light-dark()` 시맨틱 토큰과 `accent-color`로 배경·텍스트·경계선·네이티브 폼 컨트롤·날짜/시간 피커·스크롤바를 일관되게 테마화합니다. `<meta name="theme-color">` 역시 활성 스킴에 맞춰 갱신합니다.
  - 배치: 3단계 테마 전환 컨트롤은 `Owner`/`Editor`/`Viewer` 모든 `Member`가 빈 상태나 탭과 무관하게 접근할 수 있도록 좌측 사이드바 및 모바일 내비게이션 드로어에 배치합니다.
- **타이포그래피 및 모바일 폼 팩터**:
  - `<meta name="text-scale" content="scale">`, `<meta name="mobile-web-app-capable" content="yes">`, `viewport-fit=cover`를 선언하고 `html`/`:root`에 고정 `font-size`를 지정하지 않습니다.
  - `10px`/`11px` 등 고정 픽셀 폰트 크기를 `rem`/`em` 토큰으로 전환하고, `data-large-text="true"`는 CSS 커스텀 프로퍼티 스케일 토큰으로 하위 요소까지 일괄 확대되도록 합니다. `line-height`는 무차원(unitless) 값을, 제목에는 `text-wrap: balance`를 사용합니다.
  - 루트 레이아웃은 `min-h-dvh`를 사용하고, 하단 시트·하단 토스트에 `env(safe-area-inset-bottom, 0px)` 여백을 적용하며, 폼 입력 컨트롤은 `font-size: max(1rem, 1em)`으로 iOS 자동 줌을 방지합니다.
  - 인터랙티브 컨트롤은 정밀 포인터 최소 24×24px, `@media (pointer: coarse)` 최소 44×44px 타깃 크기를 보장하고, 활성 `Tracker`는 배경색 단독 구분 대신 `aria-current="true"`와 보더/형태 인디케이터를 함께 제공합니다.
- **네이티브 `<dialog>`, `[popover="manual"]` 토스트 및 모바일 드로어**:
  - 모든 모달/바텀시트/확인창은 `<dialog>` + `.showModal()`로 열고(중복 `role="dialog"`/`aria-modal` 제거, `aria-labelledby`로 명명, 열림 스타일은 `dialog[open]`으로 스코프 제한), 테스트 환경(`jsdom`)에 `showModal`/`close`/`showPopover`가 없을 경우 최소 프로토타입 심만 제공합니다.
  - Light-dismiss가 허용된 `<dialog>`는 `closedby="any"`를 부여하고 `!('closedBy' in HTMLDialogElement.prototype)` 환경에서는 `pointerdown`·`pointerup` 좌표가 `dialog.getBoundingClientRect()` 바깥인지 판별하는 폴백으로 닫습니다.
  - 배경 스크롤 차단은 `html`/`body`의 `overflow`를 변경하지 않고 `dialog:modal { overscroll-behavior: contain; }` 및 `dialog::backdrop { overflow: hidden; overscroll-behavior: contain; }`으로 처리합니다.
  - 파괴적 삭제 확인 `<dialog>`는 안전한 `취소` 버튼에 `autofocus`를 지정합니다.
  - 토스트 알림 컨테이너(`role="region" aria-label="알림"`)는 DOM에 상주하며 `popover="manual"`(`!Object.hasOwn(HTMLElement.prototype, 'popover')` 시에만 `@oddbird/popover-polyfill` 동적 로드, CSS `:is(:popover-open, .\:popover-open)` 병기)로 Top Layer에 표시됩니다. 일반 상태/실행 취소(`role="status"` / `polite`)와 충돌·오류(`role="alert"` / `assertive`)를 분리하고 닫기 버튼을 제공하며, `undoToast`에 `:focus-within`이 활성화된 동안 5초 자동 닫힘 타이머를 일시정지합니다. VoiceOver 반복 메시지 누락 방지를 위해 연속 동일 상태 메시지 시 `\u00A0`를 덧붙입니다.
  - 모바일 내비게이션 드로어는 모달 `<dialog>`(`100svh` 시트 높이, 트리거 버튼 `aria-controls`/`aria-expanded` 동기화, `Esc` 및 시트 외부 클릭 닫기, `scroll-snap-type: x mandatory` 스와이프 닫기 점진적 향상)로 구현합니다.
  - 퀵액션 순서 변경 `<dialog>`는 변경 결과를 시각적으로 숨겨진 단일 `role="status"` 영역에 1회 안내하고, `prefers-reduced-motion: reduce`를 존중하는 `startViewTransition`으로 순서를 전환합니다.
  - AI 일과 복사 `<dialog>`는 마크다운 미리보기를 `<pre tabIndex={0} role="region" aria-labelledby="..."><code>`로 감싸고, 복사 성공/실패 피드백을 모달 내부 인라인 `role="status"` 영역으로 안내합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 CSS 클래스명이나 구현 세부가 아니라 `Member` 관점의 DOM 속성, 접근성 역할/상태, 포커스·키보드·백드롭·스토리지 동작을 외부 관찰 결과로 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend App UI & DOM Integration Boundary (Vitest + React Testing Library rendering <App /> with mocked fetch / EventSource / clipboard / matchMedia)`: Catches 3-state theme persistence/meta-sync/cross-tab storage sync, large-text & `aria-current` attributes, native `<dialog>` open/close/`Esc`/backdrop-dismiss/safe-cancel-autofocus, mobile drawer `<dialog>` navigation, `[popover="manual"]` toast live-region roles & focus-pause behavior, reorder status announcement, and AI copy `<pre>` region + inline feedback / Misses real browser CSS rendering (`light-dark()` computed colors, `::backdrop` overscroll chaining, scroll-snap physics, and iOS Safari hardware viewport).
- **참고 패턴**: 기존 Vitest + React Testing Library 통합 테스트(`App`, `TrackerShell`, `BabycareLogging`, `ActiveTimersAndBanner`, `AiCopyModal`, `CustomActivityTypes`) 패턴을 확장합니다.

## Out of Scope (범위 제외 사항)

- Service Worker 오프라인 캐시 도입 ([ADR 0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md) 경량 PWA 원칙 유지)
- 단일 엔진 실험적 Volatile 기능(`navigator.install` 등)
- 라디오 그룹·`field-sizing`·IME 가드·상태 보존 탭·차트 접근성 개선 (`v1-06-accessible-forms-tabs-and-charts`에서 구현)
- IANA 시간대·`Temporal`/`Intl`·백그라운드 타이머 절전 및 타임라인 렌더링 최적화 (`v1-07-timezone-temporal-and-perf`에서 구현)

## Further Notes (기타 참고사항)

- 본 Feature(`v1-05-theme-and-native-overlays`)는 후속 Feature(`v1-06`, `v1-07`)와 독립적으로 먼저 실행할 수 있습니다.
