# 02 — 백그라운드 탭 인터벌 일시정지 · 포그라운드 재동기화 및 타임라인 `content-visibility` 최적화

**Spec:** [spec.md](../spec.md)

**What to build:** `Active Timer` 배너(1초) 및 경과 요약 배너(60초)의 타이머 인터벌이 탭 비활성(`visibilityState === 'hidden'`) 상태에서 일시정지되고 포그라운드 복귀(`visibilityState === 'visible'`) 즉시 현재 시각과 인터벌을 재개하도록 개선하며, 긴 타임라인의 날짜 그룹 컨테이너에 `content-visibility: auto`와 `contain-intrinsic-block-size`를 적용해 렌더링 비용을 절감합니다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] `document.visibilityState === 'hidden'` 전환 시 `Active Timer` 배너(1초) 및 경과 요약 배너(60초) `setInterval`이 정리되어 백그라운드에서 불필요한 틱이 실행되지 않는다.
- [ ] `document.visibilityState === 'visible'` 복귀 시 두 배너 모두 즉시 현재 시각(`Date.now()`)을 반영하고 인터벌을 재개한다.
- [ ] 타임라인 날짜 그룹에 `content-visibility: auto`와 콘텐츠 기반 단위(`rem`/`lh`)의 `contain-intrinsic-block-size: auto ...`가 적용되며, 기존 타임라인 표시·스크롤·클릭 동작이 정상 유지된다.
- [ ] 프론트엔드 전체 통합 테스트(Vitest + RTL), 타입체크(`tsc -b --noEmit`), 린터(`oxlint`)가 모두 통과한다.
