# 01 — 비-육아 카테고리 일과 복사 마크다운 요약 자동 집계

**Spec:** [spec.md](../spec.md)

**What to build:** `GET /api/trackers/{tracker_id}/stats/ai-copy`가 `Tracker`의 `Category`에 따라 마크다운 `## 요약` 섹션을 분기하도록 구현한다. `babycare` 카테고리는 기존 분유·모유·이유식·수면·기저귀 요약을 그대로 유지하고, 그 외 카테고리에서는 총 기록 수와 `Activity Type`별 횟수(종료 시각이 있어 소요 시간이 1분 이상인 기록은 총 시간 포함)를 자동 집계한 뒤 기존과 동일하게 날짜별 시간순 기록 목록을 반환한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `babycare` `Tracker`에 대한 `/stats/ai-copy` 마크다운 출력(요약 3줄 + 시간순 기록 목록)이 기존과 100% 동일하게 유지된다.
- [ ] 비-육아 `Category` `Tracker`에 대해 `/stats/ai-copy` 호출 시 `## 요약`에 총 기록 수와 활동 유형별 횟수가 포함되며, 소요 시간이 1분 이상인 활동 유형은 총 소요 시간이 함께 표시된다.
- [ ] 비-육아 `Category` `Tracker`에서도 `Active Timer`(종료 시각 미기록), 소프트 삭제된 `Entry`, 작성자 `display_name`은 제외되고 완료된 `Entry`만 날짜별 시간순으로 출력된다.
- [ ] 비-육아 `Category` `Tracker`에 완료된 기록이 0건일 때 총 기록 0건 요약과 `- 기록된 일과가 없습니다.`가 안전하게 반환된다.
- [ ] `Owner`, `Editor`, `Viewer` 모두 조회 가능하고 미할당 `Member`는 `404`를 반환한다.
- [ ] 사전 합의된 `FastAPI HTTP API boundary` 테스트 심에서 위 동작이 TDD로 검증되고 기존 백엔드 테스트가 모두 통과한다.
