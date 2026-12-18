# 01 — 일과 가이드 카드 및 다음 권장 목록 기준 보조줄(안 A) 구현

**Spec:** [spec.md](../spec.md)

**What to build:** 경과 시간 기반 일과 규칙 평가 결과에 기준이 된 최신 `Entry`의 `Activity Type` 이름과 기준 시점 유형(`start` / `end` / `point`)을 포함시키고, 메인 기록 화면의 일과 가이드 활성 카드(`권장`·`초과`·`제한`) 및 `다음 권장` 펼침 목록에 안 A 기준 보조줄(`기준: ...`)을 표시합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 일과 규칙 평가 결과가 경과 시간 기반(`elapsed_interval`) 규칙의 유효한 기준 `Entry`에 대해 `referenceActivityName`과 `referenceAnchor`(`'start' | 'end' | 'point'`)를 반환하며, `daily_window`·`inactive` 규칙은 `null`을 반환합니다.
- [ ] 종료 시각(`ended_at`)이 있는 구간 `Entry`는 `anchor` 설정에 따라 `'start'` 또는 `'end'`로, 종료 시각이 없는 시점형 `Entry`는 `'point'`로 구분되며, 다중 기준 `Activity Type` 규칙에서는 가장 최근 `Entry`의 활동명이 반환됩니다.
- [ ] 메인 화면 일과 가이드 활성 카드(`권장`·`초과`·`제한`)에서 헤더 우측의 `**분 경과` 표시는 유지하면서, 헤더 바로 아래 보조줄에 `기준: {활동명}[ 시작| 종료] ({시각})`을 표시합니다(`'point'`는 `시작`/`종료` 생략, `daily_window`는 미표시).
- [ ] 기준 시각이 로컬 날짜 기준으로 오늘이면 `HH:MM`, 전날이면 `어제 HH:MM`, 2일 이상 전이면 `M/D HH:MM`으로 표시됩니다.
- [ ] `다음 권장` 펼침 목록의 경과 시간 기반 항목 하단에도 `기준: {활동명}[ 시작| 종료] ({시각}) · {남은 시간} 남음` 보조줄이 표시됩니다.
- [ ] 사전 합의된 프론트엔드 평가 엔진 및 `App`/가이드 테스트 심으로 모든 상태·날짜·시점형/구간형 케이스를 검증합니다.
