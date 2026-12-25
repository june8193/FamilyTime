# 01 — 운동 활동 `좌/우 방향` · `시간(초)` 템플릿 옵션 및 반대편 추천 입력

**Spec:** [spec.md](../spec.md)

**What to build:** 운동 커스텀 `Activity Type` 설정에서 **`좌/우 방향(side)`**과 **`시간(초)(duration_seconds)`** 기본 입력 템플릿 옵션을 켜고 저장할 수 있으며, 새 `Entry` 모달·상세 모달·`Active Timer` 보정 시트·타임라인에서 두 필드를 입력·수정·표시하고, `copy_previous_entry`가 켜진 상태에서도 `side`만 반대편(`좌` ↔ `우`)으로 자동 추천·선택되며 `duration_seconds` 프리셋 칩이 동작하는 E2E 경로.

**Blocked by:** None — can start immediately

**Status:** resolved

## Prototype-confirmed Shape

```ts
type WorkoutTemplateFields = {
  sets: boolean
  reps: boolean
  duration_seconds: boolean
  side: boolean
  memo: boolean
}
// Entry.details: side?: '좌' | '우', duration_seconds?: integer >= 1 (both required=False)
```

## Acceptance Criteria

- [ ] Backend: 운동 `Tracker`에서 커스텀 `Activity Type` 생성·수정 시 `template_fields.side`와 `template_fields.duration_seconds`가 저장·조회되며, 기존 레코드에서 두 키가 누락된 경우 `false`로 하위호환된다.
- [ ] Backend: 활성화된 `template_fields`의 `"side"` 또는 `"duration_seconds"`와 키가 충돌하는 커스텀 필드는 `422`로 거부된다.
- [ ] Backend: `Entry` 페이로드 검증이 `side`를 `"좌" | "우"`로, `duration_seconds`를 1 이상의 정수로 검증하고, 두 필드 모두 선택(`required=False`)으로 유지되어 동일 `Activity Type`의 `benchmark` PR `Entry` 저장과 충돌하지 않으며 `duration_seconds`가 필드 프리셋을 지원한다.
- [ ] Frontend: 활동 유형 관리 화면의 `기본 입력 템플릿`에 `시간(초)`와 `좌/우 방향` 체크박스가 노출되고 생성·수정 시 상태가 올바르게 반영된다.
- [ ] Frontend: 새 `Entry` 모달에서 `side`는 2열 칩 버튼(`좌`/`우`)으로 렌더링되고 `prefill`을 통해 직전 방향의 반대편(`좌` → `우`, `우` 또는 없음 → `좌`)이 자동 선택되며 직전 기록이 있을 때 추천 배지(`직전: 좌 → 반대편(우) 추천`)가 표시된다.
- [ ] Frontend: `copy_previous_entry`가 켜진 상태에서도 `side`만 직전 값 복사 대신 반대편으로 토글되고, `duration_seconds`·`reps`·`sets`·`memo`는 기존처럼 복사되며 `duration_seconds` 입력란에서 필드 프리셋 칩을 사용할 수 있다.
- [ ] Frontend: `Entry` 상세 모달, `Active Timer` 보정 시트, 타임라인 요약에서 `side`(`좌측`/`우측`)와 `duration_seconds`(`30초` 등)가 정상 표시·수정된다.
- [ ] Backend HTTP API 심 및 Frontend `TrackerShell` + `InMemoryTrackerTransport` 심 테스트가 TDD(Red-Green-Refactor)로 작성되어 통과하고 기존 운동 로깅·카탈로그 테스트 회귀가 없다.
