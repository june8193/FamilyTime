# 01 — 일과 규칙 upcoming 평가 시 예정 시각(nextAtMs) 활성 시간대 검증

**Spec:** [spec.md](../spec.md)

**What to build:** `elapsed_interval` 권장 규칙이 `upcoming` 상태가 될 때 계산된 예정 시각(`nextAtMs`)이 설정된 `active_window`(`[start, end)`) 밖이면 `inactive`로 평가하여, 메인 화면 `일과 가이드 > 다음 권장`에 활성 시간대 이후 예정 항목이 노출되지 않도록 합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `active_window`가 설정된 `elapsed_interval` 권장 규칙에서 현재 시각은 활성 시간대 안이지만 `nextAtMs`가 종료 시각 이후이거나 종료 시각과 정확히 일치할 때(`active_window_end`) 평가 엔진이 `inactive`를 반환한다.
- [ ] 동일 규칙에서 `nextAtMs`가 활성 시간대 안(예: 종료 시각 1분 전)이면 기존과 동일하게 `upcoming`을 반환하며, `active_window`가 미설정(`null`)인 규칙도 `upcoming` 동작을 유지한다.
- [ ] 자정 넘김 `active_window`(예: `21:00~06:00`)에서 `nextAtMs`가 구간 내일 때 `upcoming`, 구간 밖일 때 `inactive`를 반환한다.
- [ ] 앱 통합 UI 테스트에서 `active_window` 밖 예정 시각을 가진 권장 규칙은 메인 `일과 가이드 > 다음 권장` 목록에 표시되지 않고, 활성 시간대 안 예정 시각을 가진 다른 권장 규칙만 정상 표시된다.
- [ ] 프론트엔드 테스트, 타입 체크, 린트, 빌드가 모두 통과한다.
