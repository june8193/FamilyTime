# 01 — 횟수(reps) 기반 운동 기록의 1세트 집계

**Spec:** [spec.md](../spec.md)

**What to build:** `sets` 배열 없이 `reps`(횟수)로 저장된 운동 기록(`Entry`)을 1세트로 집계하여, 운동 트래커의 `오늘의 운동` 루틴 진행률(`goal_type: 'sets'`)과 백엔드 `요약·통계`(`total_sets`) 및 `AI 운동 복사`가 일관되게 `+1세트`로 반영되는 E2E 동작(메모·유산소 전용 기록 및 `기록 측정`은 제외).

**Blocked by:** None — can start immediately

**Status:** resolved

- [x] `goal_type: 'sets'`인 일반 운동 루틴에서 `details.sets` 배열이 없는 단건 `Entry`(예: `{"reps": 10}`)를 기록할 때마다 진행률이 `+1세트` 증가하고 목표 달성 시 `목표 달성` 배지가 표시된다.
- [x] `details.sets` 배열이 있는 `Entry`는 기존대로 배열 길이(`sets.length`)만큼 세트가 누적된다.
- [x] 백엔드 운동 통계(`total_sets`, 일별/주별/활동별 세트 수) 및 `AI 운동 복사`에서 `sets` 배열이 없고 `reps > 0`인 `Entry`는 `1`세트로 집계되며, `sets`와 `reps`가 모두 없는 메모/유산소 `Entry`와 `기록 측정`(`is_benchmark` / `benchmark`) `Entry`는 `0`세트로 유지된다.
- [x] Backend HTTP API 심 테스트와 Frontend `TrackerShell` + `InMemoryTrackerTransport` 심 테스트가 TDD(Red-Green-Refactor)로 작성되어 모두 통과한다.
