# 02 — 운동 루틴 모달 인라인 활동 피커(추가·행 교체) 및 부위 필터·검색

**Spec:** [spec.md](../spec.md)

**What to build:** `Workout Routine` 추가·수정 모달(일반 운동·기록 측정 루틴 공통)에서 `+ 활동 추가` 시 `Muscle Group` 필터 칩과 이름 검색창을 갖춘 인라인 활동 피커로 활동을 연속 추가할 수 있게 하고, 배치된 개별 `Activity Type` 행은 활동명·부위 배지 + `변경` 버튼(클릭 시 현재 소속 부위가 기본 선택된 행 내부 교체 피커)으로 단순화한다.

**Blocked by:** 01-activity-management-muscle-group-filter

**Status:** ready-for-agent

- [ ] `Workout Routine` 모달(일반 운동·기록 측정 루틴 모두)에서 `+ 활동 추가` 클릭 시 빈 행을 추가하지 않고 공용 `Muscle Group` 필터 칩 + 이름 검색창이 포함된 인라인 추가 피커를 토글(`aria-expanded`)한다.
- [ ] 추가 피커에서 `Activity Type`을 탭하면 해당 항목이 루틴에 즉시 추가되고 피커는 열린 상태로 유지되어 연속 추가가 가능하며, 이미 루틴에 포함된 `Activity Type`에는 `✓` 표시가 나타난다.
- [ ] 배치된 개별 `Activity Type` 항목은 기존 드롭다운 대신 활동명·소속 `Muscle Group` 배지와 `변경` 버튼(`aria-label="활동 N 변경"`)으로 표시되며, 대상 유형(`부위 목표` / `개별 활동`) 배지, 순서 이동(`↑`/`↓`), 제거, 목표/측정단위/메모 입력이 정상 동작한다(`부위 목표` 행은 기존 `Muscle Group` 선택을 유지).
- [ ] `변경` 클릭 시 해당 행 바로 아래에 현재 `Activity Type`의 소속 `Muscle Group`(미지정이면 `'unassigned'`)이 기본 선택된 교체용 인라인 피커가 열리고, 추가 피커와 행 교체 피커는 상호 배타적으로 열린다(한쪽을 열면 다른 쪽이 자동으로 닫힘).
- [ ] 교체 피커에서 다른 `Activity Type`을 선택하면 해당 항목의 활동이 즉시 교체되면서 행 피커가 자동으로 닫히고, `goal_per_side` 자격이 재평가되어 비적격 시 `false`로 리셋된다.
- [ ] 기존 `Workout Routine` 모달의 sticky 헤더 및 무테두리 행 밀도 계약과 저장·수정·재오픈 동작이 회귀 없이 유지되며, 프론트엔드 테스트 및 프로덕션 빌드가 통과한다.
