# 02 — 트래커 설정 모달 프리셋 일괄 관리 및 순서 변경

**Spec:** [spec.md](../spec.md)

**What to build:** 프리셋 순서 변경 API(`PUT /api/trackers/{tracker_id}/presets/reorder`)와 `Tracker` 설정 모달 내 활동 유형·필드별 프리셋 일괄 관리 섹션(조회, 추가, 삭제, `▲`/`▼` 순서 변경)을 구현하고, 변경된 목록과 순서가 기록 시트의 인라인 칩에 즉시 반영되도록 연동합니다.

**Blocked by:** 01-field-presets-api-and-inline-chips

**Status:** ready-for-agent

- [ ] `PUT /api/trackers/{tracker_id}/presets/reorder` 엔드포인트가 `Owner`/`Editor`만 허용(`Viewer` `403`, 미할당 `404`)하며, 해당 `activity_type_id`·`field_key`의 전체 프리셋 ID 집합 일치 여부를 검증한 뒤 `display_order`를 `0..N-1`로 영속 갱신한다.
- [ ] `Tracker` 설정 모달에 활동 유형과 지원 필드별로 프리셋을 한눈에 보고 추가·삭제·순서(`▲`/`▼`) 조정할 수 있는 관리 섹션이 제공된다.
- [ ] 설정 모달에서 추가·삭제·재정렬한 결과가 기록 시트의 칩 목록 및 노출 순서에 즉시 반영된다.
- [ ] 백엔드 `reorder` API 테스트와 프론트엔드 설정 모달·기록 시트 연동 테스트가 모두 통과한다.
