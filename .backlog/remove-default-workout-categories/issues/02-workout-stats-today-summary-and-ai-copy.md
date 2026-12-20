# 02 — 운동 통계 일반화, 오늘 운동 요약 카드 재구성 및 AI 운동 복사 개편

**Spec:** [spec.md](../spec.md)

**What to build:** `workout` 통계 집계 및 스키마에서 3종 전용 죽은 필드(`cardio_*`, `mobility_*`, `body_parts`)를 제거하고 비-benchmark 커스텀 운동 `Entry`의 `sets`에서 `total_sets`·`total_volume_kg`를 범용 집계하도록 전환하며, `오늘 운동 요약` 카드를 커스텀 활동 중심 3타일로 재구성하고 `AI 운동 복사` 요약을 활동별 집계 중심으로 개편한다.

**Blocked by:** `01-remove-workout-builtin-types-and-migration`

**Status:** ready-for-agent

- [ ] `workout` 통계 API 응답 및 프론트엔드 통계 타입에서 `cardio_*`, `mobility_*`, `cardio_summary`, `body_parts` 필드가 제거되고, `sets`를 기록한 모든 비-benchmark 커스텀 운동 `Entry`가 `total_sets` 및 `total_volume_kg`에 정확히 합산된다.
- [ ] `요약·통계` 탭 상단의 `오늘 운동 요약` 카드가 `workout` `Tracker`에서 `[오늘 기록(건) · 활동 유형(종) · 오늘 세트(또는 세트가 없을 때 소요 시간)]` 3타일로 렌더링된다.
- [ ] `AI 운동 복사`가 3종 고정 요약(`근력 운동`, `부위별`, `유산소`, `스트레칭/회복`) 대신 `운동 일수(주간 빈도)`, `총 기록`, `활동별 요약(횟수·세트·볼륨·소요 시간)`, `기록 측정` 중심으로 Markdown을 생성하며, 3종 전용 불릿 포매터가 제거된다.
- [ ] 백엔드 전체 테스트(통계·AI 복사·MCP 포함) 및 프론트엔드 전체 테스트(Vitest)가 모두 통과한다.
