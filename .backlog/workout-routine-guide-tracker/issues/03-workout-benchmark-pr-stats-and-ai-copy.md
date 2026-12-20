# 03 — `기록 측정` 전체 누적 PR 통계 및 AI 복사 연동

**Spec:** [spec.md](../spec.md)

**What to build:** `기록 측정`(`benchmark`) 기록을 조회 기간 필터와 무관하게 전체 누적으로 집계해 종목(+단위)별 최고 기록(PR), 최근 측정값, 직전 대비 변화량을 통계 API 및 `종목별 기록 측정(PR)` 카드로 제공하고 AI 운동 복사 포맷에 반영한다.

**Blocked by:** 02-workout-benchmark-activity-and-logging

**Status:** ready-for-agent

- [ ] `benchmark` 기록은 운동 총 횟수(`workout_count`)·활동 일수(`active_days`)에는 반영되지만, `근력 운동`(`strength`) 세트 수 및 총 볼륨 통계에는 합산되지 않는다.
- [ ] 통계 API의 운동 요약 payload에 조회 기간(`start_date`~`end_date`)과 무관하게 삭제되지 않은 전체 `benchmark` 기록을 집계한 `benchmarks` 목록이 포함된다.
- [ ] `benchmarks`는 `(정규화된 exercise_name, unit)`(앞뒤 공백 제거 + 대소문자 무시)별로 `best_value`, `best_date`, `latest_value`, `latest_date`, `previous_value`(또는 `delta`), `test_count`를 계산하며, 표시 이름은 가장 최근 기록의 표기를 사용한다.
- [ ] 통계 탭에 `종목별 기록 측정(PR)` 카드가 표시되어 종목별 최고 기록, 최근 기록 날짜·수치, 직전 측정 대비 증감(예: `+5회`)을 확인할 수 있다.
- [ ] AI 운동 복사 마크다운에 기간 내 `기록 측정` 내역(종목명·측정값·단위·메모)이 포함된다.
- [ ] Backend HTTP API 통합 심 및 Frontend `TrackerShell` 통합 심 테스트가 모두 통과한다.
