# 01 — 터치 영역 분리(`.ft-touch-target`), 5단계 위계 토큰 및 타이머 대비 보강

**Spec:** [spec.md](../spec.md)

**What to build:** 전역 `@media (pointer: coarse)` 44px 강제 범위를 좁히고 시각 높이 `28~34px`와 `44×44px` 터치 히트 영역을 분리하는 `.ft-touch-target` 유틸리티를 추가하며, 5단계 버튼/컨트롤 공용 스타일(`layoutStyles`, `subtabStyles`), Underline 탭 스타일, 다크/라이트 `--ft-timer-btn-fg` 대비 토큰(`>= 4.5:1`)을 구축한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 전역 `@media (pointer: coarse)` 규칙이 컴팩트 인라인 칩/텍스트 버튼을 44px 시각 박스로 팽창시키지 않도록 조정되고, `.ft-touch-target` 유틸리티가 `44×44px` 투명 히트 영역을 보장한다.
- [ ] Primary/Tonal/Ghost/Choice Chip/Status Badge 공용 스타일과 5중 신호를 걷어낸 Underline 서브탭 스타일이 정의된다.
- [ ] `--ft-timer-btn-fg` 전경색 토큰이 라이트/다크 모두 `--ft-timer-btn` 위에서 `>= 4.5:1` 대비를 만족하도록 전역 스타일 계약 테스트로 검증된다.
- [ ] 프론트엔드 타입체크, 린트, 전체 테스트, 빌드가 통과한다.
