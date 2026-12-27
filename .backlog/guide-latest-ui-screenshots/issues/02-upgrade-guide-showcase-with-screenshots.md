# 02 — `/guide` 핵심 사용법 5개 탭에 `<picture>` 테마 자동 전환 스크린샷 적용

**Spec:** [spec.md](../spec.md)

**What to build:** `/guide` 핵심 사용법 5개 탭의 미니 목업 카드를 01에서 캡처한 최신 실제 UI 스크린샷(`<picture>` + `prefers-color-scheme: dark` 자동 전환)으로 교체하고, 명시적 크기·`alt`·지연 로딩 및 빌드/서빙 검증을 완료한다.

**Blocked by:** 01-capture-dummy-ui-screenshots

**Status:** ready-for-agent

- [ ] 5개 핵심 기능 탭 모두 `<picture>` + `<source media="(prefers-color-scheme: dark)">`를 통해 라이트/다크 테마에 맞는 최신 스크린샷을 자동 표시한다.
- [ ] 각 이미지에 한국어 `alt`, 명시적 `width`/`height`, 비활성 탭 `loading="lazy"`가 적용되며 기존 `/guide` 탭 전환·AI 복사 예시·FAQ·`↑ TOP` 버튼이 회귀 없이 동작한다.
- [ ] 프론트엔드 타입체크, 린트, 전체 테스트, 멀티 엔트리 프로덕션 빌드(10개 이미지 산출물 포함) 및 백엔드 가이드 에셋/서빙 테스트가 모두 통과한다.
