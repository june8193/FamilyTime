# 03 — 기록 화면 및 진행 중 타이머 배너 실시간 색상 연동

**Spec:** [spec.md](../spec.md)

**What to build:** `resolveEntryColor`가 `subtype_colors`를 최우선으로 해석하도록 확장하고, `QuickActionBar`, `EntryTimeline`, `ActiveTimerBanner`에 커스터마이징된 활동 및 세부 유형 색상을 일관되게 연동합니다.

**Blocked by:** `01-palette-extension-and-color-overrides-api`

**Status:** ready-for-agent

- [ ] `resolveEntryColor`가 `sleep`(`sleep_type`), `diaper`(`diaper_type`), `breastfeeding`(`side`)의 세부 유형 키에 매칭되는 `subtype_colors`를 최우선 반환하고, 미지정 시 `sleep` `낮잠`은 `sky` 기본값을 유지하며 그 외는 `Activity Type` 대표 색상으로 폴백한다.
- [ ] `QuickActionBar`는 각 `Activity Type`의 대표 색상(`color` 오버라이드 반영)을 버튼 아이콘 배지 및 호버 스타일에 적용한다.
- [ ] `EntryTimeline`은 각 `Entry`의 `subtype_colors` 우선 해석 색상을 좌측 컬러 바와 아이콘 배지에 반영한다.
- [ ] `ActiveTimerBanner`는 정상 진행 중 타이머(`overdue === false`)에 해석된 활동/세부 유형 색상 토큰을 적용하고, 초과 경고 상태(`overdue === true`)에서는 기존 `--ft-warn-*` 경고 스타일을 유지한다.
- [ ] 색상 리졸버 단위 테스트와 `QuickActionBar`, `EntryTimeline`, `ActiveTimerBanner` 컴포넌트 테스트가 통과한다.
