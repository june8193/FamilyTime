# 04 — 추가 시 이전 기록(상세 필드·메모) 자동 복사 기능

**Spec:** [spec.md](../spec.md)

**What to build:** `copy_previous_entry`가 켜진 `Activity Type`으로 새 기록을 추가하거나 타이머를 시작할 때 해당 `Tracker`의 가장 최근 비삭제 `Entry`에서 상세 필드(`details`)와 메모(`memo`)를 그대로 복사(시각은 현재 시각)해 적용하는 백엔드·프론트엔드 E2E 흐름을 구현합니다.

**Blocked by:** 02-tracker-activity-overrides-and-extra-fields-backend

**Status:** ready-for-agent

- [ ] 백엔드가 `Tracker` 내 `Activity Type`별 가장 최근 비삭제 `Entry`의 `details`와 `memo`를 현재 유효한 필드 스키마에 맞게 필터링해 제공할 수 있다(현재 타임라인 페이지에 로드되지 않은 오래된 기록 포함).
- [ ] `copy_previous_entry`가 `true`인 활동을 퀵 액션으로 바로 기록 생성하거나 타이머 시작할 때, 직전 기록의 `details`와 `memo`가 그대로 복사되고 시각은 현재 시각으로 설정된다.
- [ ] 입력 모달이 열리는 활동(예: 운동)에서 `copy_previous_entry`가 `true`이면 모달 초기값에 직전 기록의 `details`와 `memo`가 미리 채워진다.
- [ ] 직전 기록이 없거나 `copy_previous_entry`가 `false`(기본값)인 경우에는 기존 기본 생성/자동 추천(`sleep_type`, 모유 좌/우 교대 등) 동작이 유지된다.
- [ ] 필드 스키마가 변경(필드 삭제·타입 변경)된 이후에도 이전 기록 복사가 검증 에러 없이 유효한 필드만 안전하게 복사한다.
- [ ] 백엔드 및 프론트엔드 통합 테스트가 모두 통과한다.
