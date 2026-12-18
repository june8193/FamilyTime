# 01 — 모바일 QuickActionBar 가로 스크롤 좌측 잘림 개선

**Spec:** [spec.md](../spec.md)

**What to build:** 모바일 뷰포트에서 `QuickActionBar`를 처음 열었을 때(`scrollLeft = 0`) 첫 번째 `Activity Type` 버튼의 왼쪽이 페이드 마스크나 스크롤 스냅·폴백 오판정으로 잘리거나 흐려지지 않도록 수정하고, 실제로 스크롤한 방향에만 페이드 힌트가 나타나도록 개선합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 가로 스크롤 컨테이너(`overflow-x-auto`)를 유지하면서 좌측 1px 테두리 및 포커스 링이 잘리지 않도록 미세 인라인 패딩을 부여한다.
- [ ] CSS 페이드 마스크 폭(`--fade-size: 1.5rem`)과 `scroll-padding-inline`(`0.25rem`)을 축소하고, `@supports (animation-timeline: scroll())` 경로에 명시적 `from`/`to` 키프레임과 4px 데드존(`animation-range`)을 적용한다.
- [ ] `@supports not (animation-timeline: scroll())` 폴백 경로에서 기존 `IntersectionObserver` 기반 판정을 제거하고, `scrollLeft > 4`(`more-start`) 및 `scrollLeft + clientWidth < scrollWidth - 4`(`more-end`) 기반 판정 + `ResizeObserver`(`window.resize` 폴백)로 교체한다.
- [ ] 초기 렌더(`scrollLeft = 0`)에서 `.more-start`가 부여되지 않고, `scrollLeft > 4`로 스크롤 시 부여되었다가 `0`으로 복귀 시 제거됨을 컴포넌트 테스트로 검증한다.
