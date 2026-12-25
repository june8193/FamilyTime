# 03 — 운동 루틴 카드 좌/우 듀얼 원탭 타이머 시작 및 배너 이동

**Spec:** [spec.md](../spec.md)

**What to build:** `오늘의 운동` 루틴 카드의 타이머 지원 `Activity Type` 항목에 `▶ 좌` · `▶ 우` 듀얼 원탭 시작 버튼(`side` 없는 종목은 `▶ 시작`)을 추가하여 원하는 쪽부터 모달 없이 `0분 00초`로 즉시 `Active Timer`를 시작하고, 미완료/반대편 방향을 스마트 강조하며, 실행 중에는 `타이머 보기` 버튼으로 상단 배너로 이동한다.

**Blocked by:** 01-timer-start-zero-and-second-preservation, 02-workout-routine-per-side-goal

**Status:** resolved

- [x] `오늘의 운동` 루틴 카드(개별 활동 행 및 운동 부위 목표의 하위 활동 행)에서 `supports_timer: true, side: true` 항목에 `▶ 좌`와 `▶ 우` 두 버튼을 모두 표시하고, `supports_timer: true, side: false` 항목에는 `▶ 시작` 버튼을 표시한다 (`Viewer` 권한에서는 숨김, 타이머 활동에는 `⚡` 즉시 기록 버튼 미노출 유지).
- [x] `▶ 좌` / `▶ 우` 강조(`recommendedSide`)는 `goal_per_side` 활성화 및 한쪽만 미완료일 때 미완료 방향을 강조하고, 그 외 직전 `Entry`의 `side`가 있으면 반대편을 강조하며, 직전 기록이 없고 양쪽 모두 `0`이면 두 버튼을 동일 중립 스타일로 표시해 자유 선택을 유도한다.
- [x] `▶ 좌`, `▶ 우`, `▶ 시작` 클릭 시 제한 규칙(restricted rule) 확인을 거친 뒤 모달 없이 클릭 시점(`0분 00초`)으로 낙관적 `Active Timer`를 시작하며, 명시적으로 선택한 방향(`{ side: '좌' }` 또는 `{ side: '우' }`)이 `copy_previous_entry` 설정에 의해 덮어써지지 않고 그대로 전송된다.
- [x] 시작 요청 진행 중에는 중복 탭이 방지되고, 서버 `409` 충돌 시 기존 `Active Timer` 롤백 및 재동기화 동작이 유지된다.
- [x] 해당 `Activity Type`의 `Active Timer`가 진행 중일 때는 `▶ ...` 버튼(들) 대신 `타이머 보기` 버튼이 표시되며, 클릭 시 상단 진행 중 타이머 배너로 부드럽게 스크롤 이동하고 기존의 단일 `진행 중` 배지 및 `+ 기록` 버튼은 그대로 유지된다.
- [x] `side` 방향 추천/보존 계약, 스토어 `detailsOverride` 전달, 홈 UI 통합 테스트를 포함한 전체 프론트엔드 테스트 및 빌드가 통과한다.
