# 02 — 운동 루틴(일반·기록 측정) 모델·API·설정 UI

**Spec:** [spec.md](../spec.md)

**What to build:** `일반 운동` 및 `기록 측정` 2가지 유형의 운동 루틴과 배치 항목(일일 목표 유형·목표값 또는 측정 단위·메모)을 저장하는 DB 스키마·RBAC CRUD·오늘 활성화/해제 API를 구축하고, 운동 `트래커 설정`에서 육아용 `일과 규칙`·`경과 요약`을 숨긴 뒤 `운동 루틴` 관리 탭을 제공하는 E2E 동작.

**Blocked by:** 01-custom-workout-activity-templates

**Status:** resolved

- [ ] 운동 루틴(`routine_type: 'regular' | 'benchmark'`, 이름, 색상, 메모, 순서, `activated_date`)과 루틴 배치 항목(`activity_type_id`, `goal_type`, `goal_value`, `metric_unit`, `note`, `display_order`)에 대한 DB 마이그레이션 및 모델이 추가된다.
- [ ] 루틴 CRUD, 배치 항목 관리, 오늘 활성화/해제 API가 `Owner`/`Editor`에게만 허용되고 `Viewer`는 차단(403)된다.
- [ ] `기록 측정` 루틴을 통해 입력되는 `Entry`가 `is_benchmark`·`metric_value`·`unit` 메타데이터로 저장·검증된다.
- [ ] 운동 카테고리의 `트래커 설정`에서 `일과 규칙`과 `경과 요약` 설정이 숨겨지고 `운동 루틴` 서브탭에서 루틴 생성·수정·삭제·순서 관리가 동작한다.
- [ ] Backend HTTP API 심 및 Frontend `TrackerShell` + `InMemoryTrackerTransport` 심 테스트가 모두 통과한다.
