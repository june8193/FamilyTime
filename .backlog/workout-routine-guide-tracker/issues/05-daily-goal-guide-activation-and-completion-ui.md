# 05 — 홈 `일과 가이드` 오늘 루틴 원탭 활성화 및 완료 배지

**Spec:** [spec.md](../spec.md)

**What to build:** 홈 화면 `일과 가이드`에서 대기 중인 `일일 목표` 규칙을 원탭으로 오늘 하루만 활성화·해제(서버 영속 + SSE 동기화, 로컬 자정 자동 해제)하고, 실시간 진행률(`2 / 6세트 · 4세트 남음`) 및 목표 달성 시 가이드 카드·빠른 기록 버튼 배지를 `완료`로 전환한다.

**Blocked by:** 04-routine-rule-text-filter-and-daily-goal-api

**Status:** ready-for-agent

- [ ] `routineRules` 평가 엔진이 `text` 필터(앞뒤 공백 제거 + 대소문자 무시 완전 일치)와 `daily_goal`(`activated_date === 오늘 로컬 YYYY-MM-DD`일 때만 오늘 기록 집계, `sets` 단위는 `details.sets.length` 합산, `entries` 단위는 기록 건수 합산)을 정확히 계산한다.
- [ ] `currentCount < targetCount`이면 `active`(`권장` 배지)와 남은 수량 안내를, `currentCount >= targetCount`이면 `completed`(`완료` 배지) 상태를 반환하며, 빠른 기록 버튼 배지 우선순위는 `restricted > overdue > active > completed`를 따른다.
- [ ] 홈 `일과 가이드`에 대기 중(`activated_date !== 오늘`)인 활성 `daily_goal` 규칙이 `+ {규칙 이름}` 칩으로 표시되고, `Owner` / `Editor`가 클릭하면 오늘 날짜로 활성화되어 즉시 진행 카드로 전환된다(PC·모바일 SSE 동기화 포함).
- [ ] 활성화된 `daily_goal` 카드에서 `Owner` / `Editor`는 `오늘 해제` 버튼으로 즉시 대기 상태로 되돌릴 수 있고, 로컬 날짜가 다음 날로 바뀌면 별도 조치 없이 자동으로 대기 상태로 복귀한다.
- [ ] 목표 달성 시 카드가 숨겨지지 않고 `완료` 배지와 함께 완료 상태(예: `6 / 6세트 완료`)로 유지되며, 연결된 빠른 기록 버튼의 배지도 `완료` 스타일로 변경된다.
- [ ] `Viewer` 역할에서는 활성화 칩과 `오늘 해제` 버튼이 숨겨지고 진행 중인 카드·배지만 읽기 전용으로 표시된다.
- [ ] Frontend `TrackerShell` 통합 심 테스트에서 활성화·진행률 갱신·완료 배지 전환·해제·자정 경계·Viewer 권한이 모두 검증되고 통과한다.
