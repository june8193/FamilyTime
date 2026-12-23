# 04 — 운동 통계 부위별 세트 분포 및 AI 요약 복사 연동

**Spec:** [spec.md](../spec.md)

**What to build:** 백엔드 운동 통계 응답에 선택 기간 내 부위별 세트·볼륨·비중 집계(`by_muscle_group`)를 추가하고 AI 요약 복사에 부위 표기 및 부위별 세트 요약을 반영하며, 프론트엔드 `WorkoutStatsSection`에 부위별 세트 분포 시각화를 구현한다.

**Blocked by:** 01-muscle-group-crud-and-activity-assignment

**Status:** resolved

- [x] 백엔드 운동 통계 집계(`WorkoutStatsPayload`)에 `by_muscle_group` 목록(부위 ID/이름/색상 또는 미지정 버킷, `workout_count`, `total_sets`, `total_volume_kg`, `share_pct`)이 추가되고, 삭제·미완료·벤치마크 `Entry` 제외 규칙이 기존 KPI와 일관되게 적용된다.
- [x] 백엔드 AI 요약 복사(`ai_copy`)의 운동 트래커 출력에 부위별 총 세트 요약과 각 활동의 부위 태그가 포함된다(부위 미지정 활동도 누락 없이 처리).
- [x] 프론트엔드 `WorkoutStatsSection`에서 선택 기간의 부위별 세트 분포(진행 막대·세트 수·비중)를 확인할 수 있다.
- [x] 백엔드 HTTP API 심(`test_workout_stats_and_ai_copy` 패턴)과 프론트엔드 통합 UI 심(`WorkoutStatsAndAiCopy` 패턴) 테스트가 모두 통과한다.
