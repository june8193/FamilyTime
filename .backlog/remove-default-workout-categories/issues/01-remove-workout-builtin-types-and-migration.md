# 01 — 운동 기본 활동 유형 3종 DB 마이그레이션 삭제 및 스펙·UI 정리

**Spec:** [spec.md](../spec.md)

**What to build:** 새 Alembic 마이그레이션으로 `workout` 카테고리의 기본 `Activity Type` 3종(`strength`, `cardio`, `mobility`)과 이를 참조하는 기존 DB 데이터를 일괄 삭제하고, 백엔드·프론트엔드의 3종 전용 스펙·카탈로그·아이콘·경과 요약 기본값·타임라인 전용 렌더러를 완전히 제거한다(`benchmark` 내장 활동과 `입력 프리셋` 기능은 유지).

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Alembic 마이그레이션 실행 시 `workout` 카테고리의 `strength`·`cardio`·`mobility` 기본 `Activity Type`과 이를 참조하는 기존 `Entry`, `WorkoutRoutineItem`, `TrackerActivityOverride`, `TrackerActivityColorOverride`, `EntryFieldPreset`, `RoutineRule` 행이 FK 오류 없이 모두 삭제되며, `benchmark`(기록 측정) 기본 `Activity Type`은 유지된다.
- [ ] 새/기존 `workout` `Tracker` 조회 시 기본 `Activity Type`으로 `benchmark`만 반환되고 `strength`·`cardio`·`mobility`는 존재하지 않으며, 백엔드 내장 스펙 레지스트리에도 3종이 남아있지 않다.
- [ ] 프론트엔드 활동 카탈로그·아이콘 매핑·타임라인 전용 `strength` 분기·경과 요약 기본 키에서 3종 잔재가 제거되고, 커스텀 운동 `Activity Type`(세트·횟수·커스텀 필드) 기록·타임라인 표시 및 `benchmark`·`입력 프리셋` 기능이 정상 동작한다.
- [ ] 영향받는 백엔드·프론트엔드 테스트가 3종 대신 커스텀 운동 `Activity Type`(또는 `benchmark`) 기준으로 갱신되어 모두 통과한다.
