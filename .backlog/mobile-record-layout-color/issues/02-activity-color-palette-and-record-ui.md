# 02 — 12색 Warm Paper 팔레트 및 타임라인·기록 바 색상 구분 적용

**Spec:** [spec.md](../spec.md)

**What to build:** 요약·통계(`RoutineBlockStrip`) 색상 계열과 통일된 12색 Warm Paper 라이트·다크 팔레트 토큰 및 색상 해석 유틸리티를 구축하고, `EntryTimeline`(좌측 컬러 바 + 아이콘 원형 배지 틴트, 수면 밤잠/낮잠 세분화)과 `QuickActionBar`(아이콘 배지 틴트 + 호버 포인트)에 적용합니다.

**Blocked by:** 01-mobile-quick-action-bar-scroll-fix

**Status:** ready-for-agent

- [ ] 12색 프리셋 키(`indigo`, `sky`, `amber`, `orange`, `emerald`, `teal`, `rose`, `red`, `cyan`, `violet`, `olive`, `slate`)에 대해 라이트 기본값, `light-dark()`, `@supports not (color: light-dark(white, black))` 다크 폴백을 모두 갖춘 `[data-activity-color]` CSS 토큰(`--ft-at-bar`, `--ft-at-bg`, `--ft-at-fg`, `--ft-at-border`)을 정의한다.
- [ ] 기본 육아 9종 매핑, 수면 `Entry`의 밤잠(`indigo`)/낮잠(`sky`) 세분화, 명시적 `color` 우선 적용 및 `null`/미지정 시 `code` 기반 결정적 해시 폴백을 제공하는 색상 해석 유틸리티를 구현하고 단위 테스트로 검증한다.
- [ ] `EntryTimeline` 각 행에 `data-activity-color`, 좌측 4px 둥근 컬러 바, 틴트된 아이콘 원형 배지를 적용하고 컴포넌트 테스트로 검증한다.
- [ ] `QuickActionBar` 각 버튼에 `data-activity-color`, 틴트된 아이콘 배지, 호버 시 컬러 테두리/배경을 적용하되 `ActiveTimerBanner`의 상태 색상은 변경하지 않는다.
