# 01 — 운동 커스텀 활동 템플릿 및 상세 모달 프리필

**Spec:** [spec.md](../spec.md)

**What to build:** 사용자가 운동 트래커의 `활동 관리`에서 `세트(중량/횟수)`·`횟수`·`메모` 기본 템플릿 필드를 각각 ON/OFF하고 추가 커스텀 필드와 `바로 기록` 노출 여부를 설정해 운동 활동을 생성·편집하며, 상세 기록 모달(직전 입력값 자동 프리필)로 기록·수정·삭제할 수 있는 E2E 동작(기존 내장 4종 하위 호환 및 숨김 포함).

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] 백엔드 `ActivityTypeSpec` 및 커스텀 활동 유형 생성/수정 API가 템플릿 필드(`sets`, `reps`, `memo` 각각 ON/OFF, `workout_sets` 포함), 추가 커스텀 필드(`number`/`text`/`select`/`boolean`), 그리고 `바로 기록` 노출 플래그를 검증·저장한다.
- [ ] 기존 내장 운동 활동 4종(`strength`, `cardio`, `mobility`, `benchmark`)의 기존 기록 조회·수정·통계 호환이 유지되며, 트래커 설정에서 활성/비활성(숨김) 토글이 정상 동작한다.
- [ ] 프론트엔드 `활동 관리` UI에서 `세트`·`횟수`·`메모` 토글과 커스텀 필드 빌더, 단독 `바로 기록` 노출 설정으로 운동 활동을 생성·수정할 수 있다.
- [ ] 운동 상세 기록 모달이 해당 활동의 직전 기록값(세트 중량/횟수, 횟수, 커스텀 필드)을 자동 프리필하고, 저장·수정·삭제 시 타임라인에 즉시 반영된다.
- [ ] Backend HTTP API 심 및 Frontend `TrackerShell` + `InMemoryTrackerTransport` 심 테스트가 모두 통과한다.
