# 03 — 커스텀 Activity Type 색상 저장 API 및 설정 UI 선택기 구현

**Spec:** [spec.md](../spec.md)

**What to build:** 백엔드 `ActivityType` 모델·DB·API에 선택적 `color` 프리셋 필드를 추가하고, `Tracker` 설정의 커스텀 활동 유형 관리 폼에서 `자동` 또는 12색 스와치를 선택·수정하여 `QuickActionBar`, `EntryTimeline`, 커스텀 활동 목록에 실시간 반영되도록 합니다.

**Blocked by:** 02-activity-color-palette-and-record-ui

**Status:** ready-for-agent

- [ ] `activity_types` 테이블에 nullable `color` 컬럼을 추가하는 Alembic 마이그레이션과 ORM 모델 필드를 추가한다.
- [ ] 커스텀 `Activity Type` 생성(`POST`)·수정(`PATCH`) 스키마 및 라우터에서 12색 프리셋 리터럴 또는 `null`을 허용·저장하고, 미허용 값 `422` 거부, `Owner` 전용 RBAC, `built-in` 유형 `403` 보호를 백엔드 테스트로 검증한다.
- [ ] 프론트엔드 `ActivityTypeItem` 타입에 선택적 `color?: string | null`을 추가하고, 커스텀 활동 관리 폼에 접근성 있는 `자동` + 12색 스와치 라디오 선택기와 목록 컬러 도트를 구현한다.
- [ ] 커스텀 활동 생성 시 선택한 색상이 저장되고, 수정 시 기존 색상이 복원·변경(또는 `자동` 초기화)되며 `QuickActionBar`와 `EntryTimeline`에 즉시 반영됨을 통합 테스트로 검증한다.
