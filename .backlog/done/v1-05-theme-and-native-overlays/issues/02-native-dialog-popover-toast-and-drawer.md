# 02 — 공통 네이티브 `<dialog>` · Top-Layer `[popover="manual"]` 토스트 · 모바일 드로어 및 셸 모달 전환

**Spec:** [spec.md](../spec.md)

**What to build:** 네이티브 `<dialog>`(`showModal()`, `closedby` + 좌표 기반 백드롭 폴백, CSS `overscroll-behavior: contain` 배경 스크롤 차단)와 상주 라이브 리전 기반 Top-Layer `[popover="manual"]` 토스트 영역을 구축하고, 모바일 내비게이션 드로어(`scroll-snap` 스와이프 닫기 점진적 향상 포함)와 `Subject`/`Tracker` 생성·`Tracker` 설정·퀵액션 순서 변경(`role="status"` 1회 안내 + `prefers-reduced-motion` 존중 `startViewTransition`)·경과 요약 배너 설정 모달을 네이티브 `<dialog>`로 전환합니다.

**Blocked by:** `01-theme-tokens-manual-toggle-and-form-factor`

**Status:** resolved

- [ ] 공통 모달 `<dialog>` 컴포넌트가 `.showModal()`로 열리고 `aria-labelledby`로 명명되며, 중복 `role="dialog"`/`aria-modal` 없이 `Esc` 닫기, `closedby="any"` 및 미지원 브라우저용 `pointerdown`+`pointerup` 좌표 기반 백드롭 닫기를 지원한다.
- [ ] `dialog:modal`과 `dialog::backdrop`에 `overscroll-behavior: contain`(`::backdrop`은 `overflow: hidden` 포함)이 적용되며 `html`/`body`의 `overflow`를 변경하지 않는다.
- [ ] 토스트 알림 영역이 DOM에 상주하는 `role="region" aria-label="알림"` + `[popover="manual"]`(미지원 환경에서만 `@oddbird/popover-polyfill` 조건부 동적 로드)로 동작하며, 일반 상태/실행 취소(`role="status"`)와 오류/충돌(`role="alert"`)이 분리되고 닫기 버튼과 `undoToast` `:focus-within` 시 5초 자동 닫힘 일시정지를 지원한다.
- [ ] 모바일 내비게이션 드로어가 모달 `<dialog>`로 열리고 트리거 버튼의 `aria-controls`/`aria-expanded`가 동기화되며, 닫기 버튼·`Esc`·외부 클릭·가로 `scroll-snap` 스와이프로 닫히고 `Subject`/`Tracker` 전환이 동작한다.
- [ ] `Subject`/`Tracker` 생성 모달, `Tracker` 설정 및 역할 관리 모달, 퀵액션 순서 변경 모달(변경 시 단일 `role="status"` 안내 및 reduced-motion 안전 뷰 트랜지션 포함), 경과 요약 배너 설정 모달이 모두 네이티브 `<dialog>`로 전환된다.
- [ ] 프론트엔드 전체 통합 테스트(Vitest + RTL), 타입체크(`tsc -b --noEmit`), 린터(`oxlint`)가 모두 통과한다.
