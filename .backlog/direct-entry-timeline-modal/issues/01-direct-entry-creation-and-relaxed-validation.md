# 01 — 비타이머 활동 즉시 타임라인 추가 · 필수 입력 제약 완화 · 상세 모달 편집

**Spec:** [spec.md](../spec.md)

**What to build:** `memo` 및 커스텀 `Activity Type`의 필수 입력 제약을 생성(`POST`)·수정(`PATCH`) 모두에서 완화하고, 빠른 기록 바에서 비타이머 `Activity Type`을 클릭하면 모달 없이 현재 시각 기준으로 `Entry`를 즉시 타임라인에 추가한 뒤 타임라인 행을 클릭해 상세 모달에서 세부 필드·메모·시각을 부분 편집·저장할 수 있도록 엔드투엔드로 구현합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 백엔드 `Entry` 생성(`POST`) 및 수정(`PATCH`) 시 `memo` 활동의 빈 메모 거부(`422`)와 커스텀 `Activity Type`의 `required` 필드 누락 거부(`422`)를 제거하되, 전달된 값의 타입·범위·선택지·알 수 없는 키 검증은 그대로 유지한다.
- [ ] 빠른 기록 바에서 비타이머 `Activity Type`(`supports_timer: false`)을 클릭하면 입력 모달을 열지 않고 즉시 `POST /api/trackers/{tracker_id}/entries`를 호출해 타임라인에 반영한다 (`diaper`는 `소변`, `formula`·`baby_food`·`medication`·`hospital`·`bath`·`memo`·커스텀 활동은 `details: {}`, `memo: null`).
- [ ] 즉시 기록 성공 시 별도 성공 토스트를 표시하지 않고 타임라인을 즉시 갱신하며, 요청 진행 중에는 중복 클릭을 차단하고 실패 시에만 경고 토스트를 표시한다 (`Viewer`는 버튼 비활성 유지).
- [ ] 타임라인에서 추가된 `Entry`를 클릭해 열린 상세 모달에서 `memo` 및 커스텀 필드의 HTML `required` 차단 없이 시각이나 일부 필드만 먼저 수정·저장할 수 있다.
- [ ] 백엔드 HTTP API 테스트와 프론트엔드 트래커 기록 테스트가 모두 통과한다.
