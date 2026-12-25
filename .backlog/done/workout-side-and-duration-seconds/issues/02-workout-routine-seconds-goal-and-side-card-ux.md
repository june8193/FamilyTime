# 02 — 운동 루틴 `시간(초)` 목표, 오늘의 운동 좌/우 현황 배지 및 원탭 반대편 전환

**Spec:** [spec.md](../spec.md)

**What to build:** 일반 운동 루틴에서 목표 유형 **`시간(초)(seconds)`**를 생성·수정·표시할 수 있고, `오늘의 운동` 루틴 카드에서 `seconds`/`minutes` 목표가 이중 집계와 분 반올림 오차 없이 초 합산 기반으로 정확히 계산되며, `side`가 켜진 `Activity Type` 항목(개별 항목 및 부위 목표 하위 활동 행)에 목표 단위 연동 **좌/우 현황 배지**와 반대편 자동 전환 **원탭 즉시 기록(`⚡`)** 버튼이 완결되는 E2E 경로.

**Blocked by:** 01-workout-side-and-duration-template-fields

**Status:** resolved

## Prototype-confirmed Shape

```ts
type WorkoutRoutineGoalType = 'none' | 'reps' | 'sets' | 'seconds' | 'minutes' | 'count'
```

- 소요 초 집계 우선순위: `details.duration_seconds > 0` → else 완료된 `Active Timer` 경과 초 `(ended_at - started_at)` → else `details.duration_minutes * 60`.
- `seconds`: 오늘의 소요 초 합계 / `minutes`: 오늘의 소요 초 합계를 먼저 구한 뒤 분 환산.
- 원탭 레이블 예시(`side: true`): `⚡ 우 · 30초`, `⚡ 우 · 10회`, `⚡ 우 · 3세트`, `⚡ 우`.
- 좌/우 현황 배지 예시: `seconds` → `좌 30초 · 우 0초`, `minutes` → `좌 1분 · 우 0분`, `reps` → `좌 10회 · 우 0회`, `sets` → `좌 2세트 · 우 0세트`, `count`/`none` → `좌 1 · 우 0` (양쪽 > 0 시 강조 스타일).

## Acceptance Criteria

- [ ] Backend: 일반 운동 루틴 항목의 `goal_type: "seconds"`와 양의 정수 `goal_value` 생성·조회·수정이 가능하며, `benchmark` 루틴이나 `goal_value` 누락/비양수 값은 `422`로 거부된다.
- [ ] Frontend: 루틴 추가·수정 모달의 목표 유형 선택지에 `시간(초)`가 추가되고 루틴 목록 요약과 오늘의 운동 카드에 `60초` 단위로 표시된다.
- [ ] Frontend: `seconds` 목표는 `details.duration_seconds`와 완료된 `Active Timer` 경과 초를 이중 집계 없이 합산하며, `minutes` 목표는 초 합산 후 분으로 환산해 30초 기록 2건이 `1분`으로 정확히 계산된다.
- [ ] Frontend: `template_fields.side === true`인 항목(개별 활동 항목 및 운동 부위 목표의 하위 활동 행)에 목표 단위에 맞춘 좌/우 현황 배지가 표시되고, 양쪽 값이 모두 `0`보다 크면 완료 강조 스타일이 적용된다.
- [ ] Frontend: `template_fields.side === true`이고 `supports_timer === false`이며 직전 기록이 있는 항목의 원탭 `⚡` 버튼이 반대편 레이블(`⚡ 우 · 30초`, `⚡ 우 · 10회`, `⚡ 우 · 3세트`, `⚡ 우`)로 표시되며, 탭 시 모달 없이 반대편 `Entry`(`memo: null`)가 즉시 저장되고 버튼과 좌/우 배지가 다음 방향으로 즉시 갱신된다.
- [ ] Frontend: 원탭 저장 시 제한 규칙 확인, 중복 탭 방지, 완료 토스트 및 `Viewer` `Tracker Role` 읽기 전용 제약이 기존과 동일하게 유지된다.
- [ ] Backend HTTP API 심 및 Frontend `TrackerShell` + `InMemoryTrackerTransport` 심 테스트가 TDD(Red-Green-Refactor)로 작성되어 통과하고 기존 운동 홈·루틴 설정 테스트 회귀가 없다.
