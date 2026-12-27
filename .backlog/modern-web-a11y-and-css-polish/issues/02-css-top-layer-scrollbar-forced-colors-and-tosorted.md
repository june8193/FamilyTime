# 02 — CSS 점진적 향상(스크롤바·Top Layer 전환·고대비) 및 ES2023 `toSorted()`

**Spec:** [spec.md](../spec.md)

**What to build:** 전역 CSS에 구형 Safari용 `::-webkit-scrollbar` 폴백, Top Layer `<dialog>`/`[popover]` 진입·퇴장 전환(`transition-behavior: allow-discrete` + `@starting-style`, 모션 축소 비활성화), Forced Colors 모드 선택 칩 강조를 점진적 향상으로 추가하고, 남아 있는 3곳의 복사 정렬(`[...arr].sort`)을 ES2023 `toSorted()`로 교체한다.

**Blocked by:** `01-skip-link-view-headings-and-modal-a11y`

**Status:** ready-for-agent

- [ ] `@supports not (scrollbar-color: auto)` 블록으로 구형 WebKit 스크롤바 썸/트랙 폴백이 선언되며, `scrollbar-color`에는 어떤 `transition`/`animation`도 적용되지 않는다.
- [ ] `<dialog>`(`::backdrop` 포함) 및 `[popover]` 토스트 영역에 `transition-behavior: allow-discrete`와 `@starting-style` 진입·퇴장 전환이 적용되며, `@media (prefers-reduced-motion: reduce)`에서 비활성화된다.
- [ ] `@media (forced-colors: active)`에서 `.ft-radio-chip:has(:checked)` 선택 상태가 `Highlight` 외곽선/테두리로 명확히 구분된다.
- [ ] `Entry` 내림차순 정렬 및 `Routine Rule` 조건 비교 3곳의 `[...arr].sort(...)`가 ES2023 `toSorted(...)`로 전환되며 원본 배열 불변성이 유지된다.
- [ ] 사전 합의된 테스트 심(`Navigation, Dialog A11y & CSS Contract Seam`) 및 전체 프론트엔드 타입체크·린트·테스트(`--maxWorkers=4`)·빌드가 통과한다.
