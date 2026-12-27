# 01 — 활동 관리 탭 운동 부위 관리 접이식 축소 및 부위 필터·검색·자동 선택

**Spec:** [spec.md](../spec.md)

**What to build:** 공용 `Muscle Group` 필터 모델 및 칩 바를 도입하고, 운동 `Category`의 `Tracker` 설정 `활동 관리` 탭에서 상단 `운동 부위 관리`를 기본 접힘(요약 1줄 + 토글)으로 축소하며 `Activity Type` 목록에 부위 필터 칩·이름 검색·선택 부위 기반 `+ 새 활동 추가` 자동 선택을 제공한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 공용 `Muscle Group` 필터 로직과 칩 바가 `전체 N`, `Muscle Group` 순서별(`색상 점` + `이름 N`), 미지정 1건 이상일 때만 `미지정 N`을 표시하며, `Muscle Group`이 0개이면 칩 바를 숨기고 선택된 부위가 삭제되거나 미지정이 0건이 되면 자동으로 `'all'`로 정규화된다.
- [ ] `운동 부위 관리`는 `Muscle Group`이 1개 이상일 때 기본 접힘 상태(무테두리 `bg-[var(--ft-bg-subtle)]` 요약 바, 개수 + 이름 1줄 요약 + `부위 편집` 토글, `aria-expanded`)로 표시되고, 펼친 뒤 기존 부위 추가·수정·삭제·순서변경이 정상 동작하며, 0개일 때는 기존 빈 상태 안내와 `+ 부위 추가` 버튼이 그대로 유지된다.
- [ ] 운동 `Category`의 `Tracker` 설정 `활동 관리` 탭에서 `Muscle Group` 필터 칩과 이름 검색창(대소문자 무시 부분 일치, 숨김 `Activity Type` 포함, AND 조건)으로 목록을 필터링할 수 있고, 결과가 0건이면 빈 상태 안내와 `필터 초기화` 버튼을 제공한다.
- [ ] 특정 `Muscle Group` 필터가 선택된 상태에서 `+ 새 활동 추가` 폼을 열면 해당 `Muscle Group`이 기본 선택되고(수동 변경 가능), 저장·취소 후 기본값으로 초기화된다.
- [ ] 필터링된 상태에서 `Muscle Group`을 삭제해 연결된 `Activity Type`이 미지정으로 전환되면 선택 필터가 `'all'`로 안전하게 복귀한다.
- [ ] 비운동 `Category`(`babycare`, `diet`, `general`)의 `Tracker`에서는 `운동 부위 관리`, `Muscle Group` 필터 칩, 검색창이 노출되지 않으며 기존 밀도 계약이 유지된다.
- [ ] 한국어 IME 조합 입력 중 검색창이 포커스를 잃지 않도록 안정적인 입력 상태를 유지하고, 프론트엔드 테스트 및 프로덕션 빌드가 통과한다.
