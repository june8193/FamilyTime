# 01 — 브라우저 지원 정책 · 자동 다크 모드 및 수동 테마 토글 · 타이포그래피 · 모바일 폼 팩터

**Spec:** [spec.md](../spec.md)

**What to build:** 프로젝트의 브라우저 지원·폴백 정책을 명문화하고, `<meta name="color-scheme">` + `light-dark()` 시맨틱 토큰 기반의 자동 다크 모드와 FOUC 없는 3단계 수동 테마 토글(`시스템`/`라이트`/`다크`, 탭 간 동기화 포함)을 구현하며, `rem`/`em` 상대 단위 타이포그래피("큰 글씨" 및 OS 텍스트 스케일 반영), `100dvh`/Safe Area/44px 터치 타깃/iOS 자동 줌 방지 등 모바일 폼 팩터와 고대비 안전한 활성 `Tracker` 표시를 앱 전역에 적용합니다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] 프로젝트 에이전트 지침 문서에 `Baseline Widely Available` 및 `Newly Available` / `Limited Availability` 기능의 폴백·폴리필 정책이 명문화되어 있다.
- [ ] HTML `<head>`에 `<meta name="color-scheme" content="light dark">`와 `localStorage` 기반 FOUC 방지 인라인 스크립트(`<script>`), `<meta name="text-scale" content="scale">`, `<meta name="mobile-web-app-capable" content="yes">`, `viewport-fit=cover`가 선언되어 있으며 `html`/`:root`에 고정 `font-size`가 없다.
- [ ] CSS `:root`가 `color-scheme: light dark`와 `:has(> head > meta[name="color-scheme"][content="dark"|"light"])` 매핑, `light-dark()` 시맨틱 토큰, `accent-color`를 정의하여 인증 화면부터 메인 셸·폼 컨트롤까지 다크 모드가 정상 동작한다.
- [ ] 사이드바 및 모바일 내비게이션 드로어에 3단계 테마 전환 컨트롤(`시스템 (현재 OS 테마 표시)` / `라이트` / `다크`)이 제공되며, `localStorage` 저장·제거 규칙(OS 스킴 변경 시 저장된 명시 값 미삭제)과 `storage` 이벤트 탭 간 동기화 및 `<meta name="theme-color">` 갱신이 동작한다.
- [ ] 고정 픽셀(`10px`/`11px`) 폰트 크기가 `rem`/`em` 토큰으로 전환되어 `data-large-text="true"` 시 하위 텍스트가 함께 스케일링되며, 제목에 `text-wrap: balance`, 루트에 `min-h-dvh`, 하단 요소에 `env(safe-area-inset-bottom, 0px)`, 입력 필드에 `max(1rem, 1em)`, `@media (pointer: coarse)` 컨트롤에 최소 44×44px 타깃이 적용된다.
- [ ] 사이드바 및 드로어의 활성 `Tracker` 버튼이 `aria-current="true"`와 비색상(보더/인디케이터) 시각 단서를 함께 제공한다.
- [ ] 프론트엔드 통합 테스트(Vitest + RTL), 타입체크(`tsc -b --noEmit`), 린터(`oxlint`)가 모두 통과한다.
