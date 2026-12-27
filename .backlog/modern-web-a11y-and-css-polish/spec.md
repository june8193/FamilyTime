# Spec: 스킵 링크·헤딩/모달 접근성 및 CSS·ES2023 점진적 향상 (`modern-web-a11y-and-css-polish`)

## Problem Statement (문제 정의)

데스크톱 사이드바와 모바일 헤더 이전에 본문 건너뛰기(Skip Link)가 없고, `.visually-hidden` 유틸리티가 `:focus-within`/`:active` 예외를 지원하지 않아 포커스 가능한 숨김 링크에 재사용할 수 없습니다. 또한 `요약`·`트래커 설정`·`앱 설정` 뷰에서는 페이지 `<h1>`이 언마운트되고 `<h2>`부터 시작해 문서 아웃라인이 단절되며, 모달 `<dialog>` 제목이 `<h2>`/`<h3>`로 혼재하고 위험 확인 다이얼로그의 안전 버튼(`취소`) 초기 포커스가 일관되지 않습니다.

전역 스타일에 구형 Safari용 `scrollbar-color` 폴백, Top Layer `<dialog>`/`[popover]` 진입·퇴장 전환, Windows 고대비(Forced Colors) 선택 칩 강조가 빠져 있으며, ES2023 환경에서 `[...arr].sort(...)` 복사 정렬이 3곳 남아 있습니다.

## Solution (해결 방안)

최상단 스킵 링크(`#main-content`)와 `.visually-hidden:where(:not(:focus-within, :active))`를 도입하고, 모든 주 뷰에 단일 `<h1>`과 모든 모달 `<dialog>`에 독립 스코프 `<h1>` 및 위험 확인창 `취소` `autofocus`를 일관 적용합니다.

이어서 전역 CSS에 구형 WebKit 스크롤바 폴백, Top Layer `allow-discrete` + `@starting-style` 진입·퇴장 전환(모션 축소 시 비활성화), Forced Colors 선택 칩 강조를 점진적 향상으로 추가하고 남은 3곳의 정렬을 ES2023 `toSorted()`로 통일합니다.

## User Stories (사용자 스토리)

1. As a keyboard `Member`, I want a skip link before the sidebar and mobile header that jumps directly to main content, so that I can bypass repetitive navigation chrome.
2. As a screen-reader `Member`, I want every active primary view (`기록`, `요약`, `트래커 설정`, `앱 설정`, empty state) to expose exactly one `<h1>`, so that the document outline remains consistent across navigation.
3. As a `Member` opening dialogs, I want every modal `<dialog>` to use a consistent `<h1>` heading and destructive confirmation dialogs to default focus to the safe `취소` action, while entry input sheets avoid forcing mobile virtual keyboards open.
4. As a `Member` on older Safari, reduced-motion, or Windows Forced Colors environments, I want graceful scrollbar fallbacks, non-jarring Top Layer transitions that respect reduced motion, and clear selected radio-chip outlines in high contrast mode.
5. As a maintainer, I want remaining copy-and-sort calls for `Entry` ordering and `Routine Rule` condition comparison to use non-mutating ES2023 `toSorted()`, keeping array handling modern and concise.

## Implementation Decisions (구현 결정사항)

- **스킵 링크 & 뷰별 단일 `<h1>`**:
  - 앱 최상단(모바일 헤더·데스크톱 사이드바 이전)에 `<a href="#main-content" className="visually-hidden">본문으로 건너뛰기</a>`를 배치하고 `<main>`에 `id="main-content"`(및 필요 시 포커스 이동 가능 설정)를 부여합니다.
  - `.visually-hidden`을 `.visually-hidden:where(:not(:focus-within, :active))`로 확장해 키보드 포커스 시 화면 상단에 명확히 드러나도록 스타일링합니다.
  - 현재 활성화된 주 뷰(`기록`, `요약`, `트래커 설정`, `앱 설정`, `Tracker` 없음 빈 화면)마다 정확히 1개의 `<h1>`이 존재하도록 헤딩 계층을 정리합니다(기존 시각 크기는 유지).
- **모달 `<dialog>` `<h1>` 통일 & 안전 `autofocus` 정책**:
  - `<dialog>`는 독립 문서 스코프이므로 앱 내 모든 모달·바텀시트·확인 다이얼로그의 제목을 `<h1>`로 통일합니다(기존 폰트 크기·시각 스타일 유지).
  - **상단 고정 저장 헤더(`modal-sticky-save-header`)와의 조율**: 모바일에서 입력 시트를 열자마자 가상 키보드가 강제로 뜨지 않도록 입력/수정 시트에는 자동 포커스를 부여하지 않으며, 파괴적·위험 확인 다이얼로그(`Entry` 삭제 확인, `Routine Rule` 제한 확인, API 키 폐기, OAuth 연결 해제, OAuth 클라이언트 삭제 확인 등)의 안전 액션(`취소`) 버튼에만 일관되게 `autofocus`를 적용합니다.
- **CSS 점진적 향상 & ES2023 `toSorted()`**:
  - `@supports not (scrollbar-color: auto)` 블록으로 구형 Safari/WebKit용 `::-webkit-scrollbar` 썸/트랙 폴백을 추가하되, WebKit 깜박임 버그 회피를 위해 `scrollbar-color`에는 어떤 `transition`/`animation`도 선언하지 않습니다.
  - `<dialog>`(`::backdrop` 포함)와 `[popover]` 토스트 영역에 `transition` 단축 속성 뒤에 `transition-behavior: allow-discrete`를 별도 선언하고 `@starting-style` 진입 상태를 추가해 부드러운 진입·퇴장을 제공하며, `@media (prefers-reduced-motion: reduce)`에서 비활성화합니다(미지원 환경은 즉시 표시/숨김으로 저하).
  - `@media (forced-colors: active)`에서 `.ft-radio-chip:has(:checked)` 선택 상태가 색상 이외의 시스템 `Highlight` 테두리/외곽선으로 명확히 구분되도록 보강합니다.
  - `Entry` 내림차순 정렬 및 `Routine Rule` 조건 비교에 남아 있는 3곳의 `[...arr].sort(...)`를 ES2023 `toSorted(...)`로 교체합니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Navigation, Dialog A11y & CSS Contract Seam (Vitest + React Testing Library + globalStylesContract + Vite build)`: Catches 스킵 링크 `#main-content` 연결 및 `.visually-hidden` 포커스 노출 규칙, 각 주 뷰(`기록`/`요약`/`트래커 설정`/`앱 설정`) 단일 `<h1>` 유지, 모달 `<dialog>` 제목 `<h1>` 통일 및 위험 확인창 `취소` `autofocus` 일관성(입력 시트 비자동포커스 보존), CSS 계약(WebKit 스크롤바 폴백·Top Layer `allow-discrete`/`@starting-style`/reduced-motion·Forced Colors `.ft-radio-chip`), `toSorted()` 비파괴 정렬 동작 / Misses Windows 고대비 모드 실제 시각 렌더링 및 브라우저별 전환 프레임 보간.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 `NavigationChrome`, `TrackerShell`, `StatsDashboard`, `TrackerSettingsView`, `AppSettingsView`, `EntryDetailModal`, `RestrictedRuleConfirmModal`, `RevokeApiKeyDialog`, `RevokeOAuthConnectionDialog`, `globalStylesContract`, `trackerLiveStore`, `routineRules` 테스트.

## Out of Scope (범위 제외 사항)

- 토스트 팝오버·순서 변경 인터랙션 개선 (`modern-web-interactive-polish` 피처에서 진행)
- 상단 고정 저장 헤더 및 UI 버튼/알약 리프레시
- 릴리즈·배포 및 백엔드 API 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 브라우저 지원 정책을 준수합니다.
- 실행 시 `modal-sticky-save-header`와 `mobile-ui-button-pill-refresh`가 `master`에 머지된 직후 실행하면 모달·내비게이션·전역 CSS 충돌 없이 깔끔하게 진행됩니다.
