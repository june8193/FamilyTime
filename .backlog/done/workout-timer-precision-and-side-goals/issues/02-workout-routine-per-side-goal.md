# 02 — 운동 루틴 항목 좌/우 각각 목표 설정 및 방향별 진행률

**Spec:** [spec.md](../spec.md)

**What to build:** 일반 운동 루틴의 방향(`side`) 지원 개별 `Activity Type` 항목에 `좌/우 각각 목표` (`goal_per_side`) 옵션을 DB·API·루틴 설정 모달·`오늘의 운동` 루틴 카드 전반에 걸쳐 추가해, 양쪽 모두 목표를 달성해야 완료 처리하고 방향별 진행 상태와 상한 합산(50%+50%) 진행바를 표시한다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [x] Alembic 마이그레이션이 `workout_routine_items` 테이블에 `goal_per_side` (`BOOLEAN NOT NULL DEFAULT 0`) 컬럼을 추가하며, 신규·기존 DB 모두 오류 없이 적용되고 기존 항목은 `false`로 유지된다.
- [x] 백엔드 `workout_routines` API가 `goal_per_side`를 생성·수정·조회에 반영하며, `routine_type="benchmark"`, `muscle_group_id` 지정, `goal_type="none"`, 또는 대상 `Activity Type`의 `template_fields.side`가 `true`가 아닌 경우 `goal_per_side=true` 요청을 `422`로 거부한다.
- [x] 루틴 설정 모달은 일반 루틴의 개별 `Activity Type` 항목이 `side: true`이고 `goal_type !== 'none'`일 때만 `좌/우 각각 목표` 체크박스와 안내 문구를 표시하고, 조건을 벗어나면 자동으로 `false`로 초기화하며, 저장·재오픈 시 `goal_per_side` 값이 정확히 유지된다.
- [x] `오늘의 운동` 루틴 카드는 `goal_per_side: true`인 항목에 대해 방향별 진행(`좌 N/M<단위>`, `우 N/M<단위>` 개별 완료 강조 + `각 M<단위>`)을 표시한다.
- [x] `goal_per_side: true`일 때 진행바 비율은 `(min(left, goal) + min(right, goal)) / (goal * 2)`로 계산되어 한쪽만 목표의 2배(예: `좌 60초 · 우 0초`, 목표 `각 30초`)를 채워도 진행바가 `50%`로 유지되고 미달성 상태가 되며, 양쪽 모두 `goal` 이상일 때만 항목 및 루틴 `목표 달성`으로 표시된다.
- [x] 추후 `Activity Type`에서 `side` 옵션이 비활성화되면 `오늘의 운동` 프로젝션이 오류 없이 총합 목표로 폴백한다.
- [x] 백엔드 테스트(`pytest`)와 프론트엔드 테스트 및 빌드가 통과한다.
