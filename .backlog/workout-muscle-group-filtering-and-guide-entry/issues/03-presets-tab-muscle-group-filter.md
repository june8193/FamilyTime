# 03 — 입력 프리셋 탭 운동 부위 필터 칩 적용

**Spec:** [spec.md](../spec.md)

**What to build:** 운동 `Category`의 `Tracker` 설정 `입력 프리셋` 탭 상단에 공용 `Muscle Group` 필터 칩 바(검색창 제외, 활성 `Activity Type` 기준 개수 표시)를 적용해 많은 운동 활동의 프리셋을 부위별로 좁혀서 관리할 수 있게 한다.

**Blocked by:** 01-activity-management-muscle-group-filter

**Status:** ready-for-agent

- [ ] 운동 `Category`의 `Tracker` 설정 `입력 프리셋` 탭 상단에 공용 `Muscle Group` 필터 칩 바가 노출되며, 이름 검색창은 표시되지 않고 활성 `Activity Type` 기준으로 각 칩의 개수를 표시한다(`Muscle Group`이 0개이면 숨김).
- [ ] 특정 `Muscle Group`(또는 `미지정`) 칩을 선택하면 해당 `Activity Type`의 프리셋 그룹만 렌더링되며, 필터가 적용된 상태에서도 프리셋 추가·삭제·순서변경이 정상 동작한다.
- [ ] 선택 중이던 `Muscle Group`이 삭제되거나 `미지정` 활성 `Activity Type`이 0건이 되면 선택 필터가 자동으로 `'all'`로 복귀한다.
- [ ] 비운동 `Category`(`babycare`, `diet`, `general`)의 `Tracker` 설정 `입력 프리셋` 탭에는 `Muscle Group` 필터 칩 바가 노출되지 않는다.
- [ ] 프론트엔드 테스트 및 프로덕션 빌드가 통과한다.
