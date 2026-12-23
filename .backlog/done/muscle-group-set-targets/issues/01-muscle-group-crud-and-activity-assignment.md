# 01 — 운동 부위 관리(CRUD·시드) 및 활동별 부위 지정

**Spec:** [spec.md](../spec.md)

**What to build:** 운동 `Tracker` 전용 `WorkoutMuscleGroup` 데이터 모델·마이그레이션·기본 7종 시드, 부위 CRUD 및 순서 변경 API, `Activity Type`의 단일 부위(`muscle_group_id`) 연결 API, 그리고 트래커 설정 화면의 운동 부위 관리 및 활동별 부위 지정 UI를 완성한다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [x] Alembic 마이그레이션으로 `WorkoutMuscleGroup` 테이블과 `ActivityType.muscle_group_id`(`ON DELETE SET NULL`) 컬럼을 추가하고, 기존 `workout` `Tracker`들에 기본 7개 부위(`가슴`, `등`, `하체`, `어깨`, `팔`, `코어`, `유산소`)를 자동 시드한다.
- [x] 신규 `workout` `Tracker` 생성 시 기본 7개 부위가 자동 시드된다.
- [x] 운동 부위 조회·생성·수정·순서 변경·삭제 API가 `Tracker Role` RBAC(`Viewer` 조회, `Editor`/`Owner` 변경)와 `workout` `Category` 제한(비운동 트래커 422), 트래커 내 이름 중복 검증, SSE 이벤트 발행을 준수한다.
- [x] 부위 삭제 시 해당 부위에 연결된 `Activity Type`의 `muscle_group_id`가 `NULL`(미지정)로 전환된다.
- [x] 운동 `Activity Type` 생성·수정 API 및 직렬화 응답에 `muscle_group_id`가 포함되며, 동일 `Tracker` 소속 유효성 검증이 동작한다.
- [x] 프론트엔드 트래커 설정(운동 트래커 전용)에서 운동 부위 추가·수정·삭제·순서 변경 UI와 활동 관리 내 단일 부위 선택 드롭다운이 동작하고, 인메모리/HTTP 트랜스포트 및 스토어와 연동된다.
- [x] 백엔드 HTTP API 심(`FastAPI TestClient`)과 프론트엔드 통합 UI 심(`TrackerShell` + `createInMemoryTrackerTransport`) 테스트가 모두 통과한다.
