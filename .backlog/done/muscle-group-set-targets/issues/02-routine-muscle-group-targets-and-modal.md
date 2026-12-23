# 02 — 루틴 부위별 목표 백엔드 및 루틴 설정 모달 확장

**Spec:** [spec.md](../spec.md)

**What to build:** `WorkoutRoutineItem`이 개별 `Activity Type` 또는 `WorkoutMuscleGroup` 중 하나를 대상으로 가리킬 수 있도록 백엔드 스키마·검증·직렬화와 프론트엔드 `WorkoutRoutineModal` 및 루틴 목록 요약을 확장한다.

**Blocked by:** 01-muscle-group-crud-and-activity-assignment

**Status:** resolved

- [x] Alembic 마이그레이션으로 `WorkoutRoutineItem.activity_type_id`를 nullable로 완화하고 `muscle_group_id`(`ON DELETE CASCADE`) 컬럼을 추가하여 기존 루틴 데이터를 손상 없이 유지한다.
- [x] 일반(`regular`) 루틴 항목은 `activity_type_id`와 `muscle_group_id` 중 정확히 하나만 non-null이어야 하는 XOR 검증을 통과해야 하며, 기록 측정(`benchmark`) 루틴 항목은 `activity_type_id`만 허용하고 `muscle_group_id`를 거부(422)한다.
- [x] 부위가 삭제되면 해당 부위를 참조하던 `WorkoutRoutineItem`이 함께 정리된다.
- [x] 루틴 설정 모달(`WorkoutRoutineModal`)에서 `+ 부위 목표 추가` / `+ 활동 추가` 또는 대상 유형 전환을 통해 부위 목표(기본 목표 단위 `sets`, `reps`/`minutes`/`count`/`none` 선택 가능)와 개별 활동 목표를 자유롭게 혼용·순서 변경·저장할 수 있다.
- [x] 루틴 관리 목록(`TrackerWorkoutRoutinesSection`)의 요약 문자열이 부위 목표(예: `가슴 12세트`)와 개별 활동 목표를 명확히 구분해 표시한다.
- [x] 백엔드 HTTP API 심과 프론트엔드 통합 UI 심 테스트에서 혼용 루틴 CRUD, 유효성 검증, 부위 삭제 시 정리 동작이 검증된다.
