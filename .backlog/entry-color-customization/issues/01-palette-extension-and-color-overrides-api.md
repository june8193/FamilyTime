# 01 — 15색 팔레트 확장 및 트래커별 활동·세부 색상 오버라이드 API

**Spec:** [spec.md](../spec.md)

**What to build:** 백엔드 15색 프리셋 확장, `Tracker`별 기본/세부 유형(`수면`/`기저귀`/`모유`) 색상 오버라이드 DB 마이그레이션 및 조회·수정 API, 커스텀 `Activity Type`의 `Editor` 권한 확장, 그리고 프론트엔드 15색 Warm Paper CSS 토큰·타입 정의를 구현합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 백엔드 허용 색상 리터럴에 `yellow`, `brown`, `pink`를 추가해 15색 프리셋을 지원한다.
- [ ] `Tracker` 단위 색상 오버라이드 테이블(`tracker_id`, `activity_type_id`, `subtype_key`, `color`)을 추가하는 Alembic 마이그레이션을 작성하고, 다른 `Tracker`의 기본 활동 색상에 영향을 주지 않고 격리 저장한다.
- [ ] `ActivityTypeResponse`에 `subtype_colors`를 추가하고, 기본 `Activity Type` 조회 시 해당 `Tracker`의 대표 색상 오버라이드를 `color`에 병합해 반환한다.
- [ ] `PATCH /api/trackers/{tracker_id}/activity-types/{activity_type_id}/colors`로 대표 색상(`color`) 및 세부 유형 색상(`subtype_colors`: `sleep` `밤잠`/`낮잠`, `diaper` `소변`/`대변`/`혼합`, `breastfeeding` `좌`/`우`)을 설정하거나 `null`로 초기화할 수 있으며, 미허용 키·색상은 `422`로 거부한다.
- [ ] 색상 수정 API와 커스텀 `Activity Type` 생성·수정·비활성화 API 모두 `Owner`와 `Editor`에게 허용하고 `Viewer`는 `403`으로 차단하며, 기본 `Activity Type`의 이름·타이머·필드·삭제 불변성(`403`)은 유지한다.
- [ ] 프론트엔드 `ActivityColorKey` 및 CSS `[data-activity-color]` 토큰에 `yellow`, `brown`, `pink` 라이트/다크(`light-dark()` + `@supports not` 폴백) 스타일을 추가하고 `ActivityTypeItem.subtype_colors` 선택 필드를 정의한다.
- [ ] 백엔드 HTTP API 및 프론트엔드 색상 유틸리티 테스트가 모두 통과한다.
