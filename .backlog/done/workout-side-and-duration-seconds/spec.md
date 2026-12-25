# Spec: 운동 활동 좌/우 방향·시간(초) 템플릿 및 초 목표 지원

## Problem Statement (문제 정의)

1. 발목 스트레칭(`하프 닐링 발목 밀기`, `네발기기 종아리 늘리기` 등 좌/우 각 30초)이나 단측 근력 운동(`원암 덤벨 로우` 등)을 운동 `Tracker`에 등록하려면 매번 커스텀 `select` 필드를 수동으로 만들어야 한다.
2. 운동 커스텀 `Activity Type`은 기본적으로 `copy_previous_entry`(이전 기록 복사)가 켜져 있어, 커스텀 필드로 `좌`/`우`를 만들면 다음 `Entry` 작성 시 반대편이 아니라 직전 방향이 그대로 복사되며, `오늘의 운동` 루틴 카드의 원탭 즉시 기록(`⚡`)도 같은 쪽을 중복 저장하게 된다.
3. 30초 단위 홀드·스트레칭 운동은 `Active Timer` 없이 수동으로 초 단위를 입력하거나 `초(seconds)` 단위 루틴 목표(`60초`)를 설정할 수 없고, 기존 `minutes` 목표는 `Entry`별 분 반올림으로 합산 시 오차가 발생한다.

## Solution (해결 방안)

1. 운동 커스텀 `Activity Type`의 기본 입력 템플릿(`template_fields`)에 **`좌/우 방향(side)`**과 **`시간(초)(duration_seconds)`**을 1급 옵션으로 추가한다(ADR-0001 준수, DB 마이그레이션 없음).
2. `side`가 활성화된 `Activity Type`은 새 `Entry` 모달과 `오늘의 운동` 루틴 카드의 원탭 즉시 기록(`⚡`) 버튼에서 직전 방향의 반대편(`좌` ↔ `우`)으로 자동 추천·전환한다.
3. 일반 운동 루틴 목표 유형에 **`시간(초)(seconds)`**를 추가하고, `minutes` 목표도 초 단위로 먼저 합산한 뒤 분 환산하도록 개선하며, `오늘의 운동` 루틴 카드에 목표 단위 연동 **좌/우 현황 배지**를 표시한다.
4. 운동 요약·통계 및 `AI 운동 복사`에서도 `side`(`좌측`/`우측`)와 `duration_seconds`(`30초`, `1분 30초` 등)를 이중 집계 없이 일관되게 반영한다.

## User Stories (사용자 스토리)

1. As a Member, I want to toggle `좌/우 방향` and `시간(초)` in a workout custom `Activity Type`'s template settings, so that I can create unilateral and timed stretching exercises without manually defining custom fields each time.
2. As a Member, I want the entry modal to automatically pre-select the opposite side (`좌` ↔ `우`) with a recommendation badge based on my previous `Entry` even when `copy_previous_entry` is enabled, while still copying `duration_seconds`, `reps`, `sets`, and `memo` and offering preset chips for `duration_seconds`, so that logging alternating sides takes minimal taps.
3. As a Member, I want to view and edit `side` (`좌측`/`우측`) and `duration_seconds` (`30초`) in the `Entry` detail modal, `Active Timer` correction sheet, and timeline without breaking `benchmark` PR `Entry` validation on the same `Activity Type`, so that historical data and PR tracking stay consistent.
4. As a Member, I want to configure a `시간(초)(seconds)` goal on a regular workout routine item and have both manual `duration_seconds` and completed `Active Timer` elapsed seconds accumulate accurately across `seconds` and `minutes` goals, so that 30-second holds are never distorted by per-entry minute rounding.
5. As a Member, I want to see unit-aware left/right status badges (`좌 30초 · 우 0초`, `좌 10회 · 우 0회`, `좌 1 · 우 0`, highlighted when both sides > 0) on `오늘의 운동` routine cards for both individual activity items and muscle-group child activity rows, so that I immediately know which side still needs to be done today.
6. As a Member, I want one-tap quick-log (`⚡ 우 · 30초`, `⚡ 우 · 10회`, `⚡ 우`) to immediately save the opposite side without opening a modal and flip the button for the next tap, so that alternating sets/stretches can be completed in one tap.
7. As a Member, I want workout stats and `AI 운동 복사` output to display `좌측`/`우측` and `30초`/`1분 30초` clearly and include `duration_seconds` in activity duration totals without double-counting timer elapsed time, so that weekly reviews and AI coaching copy are accurate.
8. As a Viewer, I want `오늘의 운동` routine cards and `Entry` details to stay read-only with action controls disabled/hidden appropriately, so that `Tracker Role` boundaries remain intact.

## Implementation Decisions (구현 결정사항)

- **ADR-0001 준수 및 하위호환**: 단일 `Entry` 테이블 + JSON `details` 구조, JSON `template_fields`, 문자열 `goal_type`을 그대로 활용하므로 DB 스키마 마이그레이션은 필요 없다. 기존 커스텀 `Activity Type`의 누락된 `duration_seconds`/`side` 키는 모두 `false`로 간주한다.
- **핵심 스키마 및 타입 형태** (프로토타입 `workout_direction_prototype.html` 확정):

  ```ts
  type WorkoutTemplateFields = {
    sets: boolean
    reps: boolean
    duration_seconds: boolean
    side: boolean
    memo: boolean
  }

  type WorkoutRoutineGoalType = 'none' | 'reps' | 'sets' | 'seconds' | 'minutes' | 'count'

  // Entry.details (둘 다 API 검증에서 required=False, benchmark PR Entry 호환)
  // side?: '좌' | '우'
  // duration_seconds?: integer >= 1 (필드 프리셋 지원)
  ```

- **예약 키 충돌 방지**: 활성화된 `template_fields` 키(`"sets"`, `"reps"`, `"duration_seconds"`, `"side"`)와 동일한 커스텀 필드 키는 `422`로 거부한다.
- **반대편 자동 추천 규칙**:
  - `prefill.latest_by_activity`의 직전 `details.side`가 `"좌"`이면 `"우"`, `"우"`이거나 직전 기록이 없으면 `"좌"`를 추천한다.
  - `copy_previous_entry`가 켜져 있어도 `side`는 직전 값 복사 대신 반대편으로 토글한다(`duration_seconds`, `reps`, `sets`, `memo`는 기존 복사 동작 유지).
  - 새 `Entry` 모달은 `prefill`을 필드 섹션으로 전달해 추천 배지(`직전: 좌 → 반대편(우) 추천`)가 정상 표시되도록 한다.
- **소요 시간(초) 집계 우선순위 (이중 집계 방지)**:
  - `Entry` 단위 소요 초는 `details.duration_seconds > 0`이면 해당 값을 우선 사용하고, 없으면 완료된 `Active Timer`의 `(ended_at - started_at)` 초, 없으면 `details.duration_minutes * 60`을 사용한다.
  - `seconds` 목표는 오늘의 소요 초 합계를, `minutes` 목표는 오늘의 소요 초 합계를 먼저 구한 뒤 분 단위로 반올림한다.
- **원탭 즉시 기록(`⚡`) 규칙**:
  - 대상: 일반 운동 루틴 항목 중 `Owner`/`Editor` 역할이고 `supports_timer === false`이며 직전 기록이 존재하는 경우.
  - `template_fields.side === true`이면 반대편을 앞에 결합해 레이블을 표시한다(`⚡ 우 · 30초`, `⚡ 우 · 10회`, `⚡ 우 · 3세트`, `⚡ 우`).
  - 탭 시 모달 없이 직전 `details`에서 `side`만 반대편으로 전환하고 `memo: null`, `started_at: 현재 시각`으로 즉시 생성한다(제한 규칙 확인 모달, 중복 탭 방지, 완료 토스트 유지).
- **오늘의 운동 루틴 카드 좌/우 현황 배지**:
  - `template_fields.side === true`인 `Activity Type`이 배치된 개별 항목 및 운동 부위 목표의 하위 활동 행에 표시한다.
  - 표시 단위는 루틴 항목의 목표 유형을 따른다: `seconds` → `좌 30초 · 우 0초`, `minutes` → `좌 1분 · 우 0분`, `reps` → `좌 10회 · 우 0회`, `sets` → `좌 2세트 · 우 0세트`, `count`/`none` → `좌 1 · 우 0`.
  - 양쪽(`좌`, `우`) 값이 모두 `0`보다 크면 강조(완료) 스타일을 적용한다.
- **통계 및 `AI 운동 복사` 포맷**:
  - `side`는 `좌측`/`우측`, `duration_seconds`는 `30초` 또는 `1분 30초`(60의 배수는 `N분`)로 표시한다.
  - 활동별 소요 시간 합계는 `details.duration_seconds`를 포함하되 `Active Timer` 경과 시간과 이중 집계하지 않는다.
  - 진행 중인 `Active Timer` 불릿에도 `side`가 있으면 함께 포함한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 사용자 관점의 공개 인터페이스와 외부 관찰 동작(API 응답/검증, UI 렌더링, 상태 전이, 집계/포맷 결과)을 검증한다.
- **사전 합의된 테스트 심 (Pre-agreed Testing Seams)**:
  1. **Backend HTTP API 심 (`FastAPI TestClient` + 격리 SQLite DB 세션)**: Catches `template_fields` (`side`, `duration_seconds`) 생성/수정·하위호환·예약 키 충돌(`422`), `Entry` 페이로드 검증(`side` 허용값, `duration_seconds` 정수 제약, 벤치마크 기록 호환), 루틴 `goal_type: "seconds"` 검증, 운동 통계 소요 시간 집계 및 `AI 운동 복사` 포맷 불일치 / Misses 프론트엔드 반대편 자동 추천/토글 UI, 루틴 카드 좌/우 배지 및 원탭 `⚡` 전환, 모바일 반응형 레이아웃.
  2. **Frontend `TrackerShell` + `InMemoryTrackerTransport` 통합 심**: Catches 활동 유형 관리의 `시간(초)`/`좌/우 방향` 설정 저장, 기록 모달의 반대편 자동 선택·추천 배지·`copy_previous_entry` 연동·프리셋 적용, 루틴 설정의 `시간(초)` 목표 저장, `오늘의 운동` 카드의 초/분 합산 진행률·목표 단위 연동 좌/우 배지·원탭 `⚡` 반대편 즉시 저장, 상세 모달·타임라인·통계 표시 및 `Viewer` 읽기 전용 제약 / Misses 실제 HTTP 직렬화·SSE 멀티탭 동기화, 실제 iOS Safari/Android Chrome 렌더링 및 클립보드 동작.
- **참고할 기존 테스트 패턴(Prior art)**:
  - 백엔드: `test_workout_backend`, `test_workout_routines`, `test_workout_stats_and_ai_copy`, `test_activity_type_spec`
  - 프론트엔드: `WorkoutLogging.test.tsx`, `WorkoutRoutinesSettings.test.tsx`, `WorkoutHome.test.tsx`, `WorkoutStatsAndAiCopy.test.tsx`, `activityCatalog.test.ts`

## Out of Scope (범위 제외 사항)

- `양쪽` 3지선다 방향 옵션 또는 세트 행(`workout_sets`)별 좌/우 지정
- 카운트다운·알람 기능이 있는 타이머
- 커스텀 운동 `Activity Type`의 `좌`/`우`별 서브타입 색상(subtype colors) 편집 UI
- 실제 운영 `준 운동` `Tracker`에 발목 스트레칭 `Activity Type` 및 루틴 데이터 직접 등록

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 규칙(Red-Green-Refactor), 격리 테스트 원칙, 모바일 우선 반응형 및 브라우저 지원/폴백 정책을 준수한다.
- UI 참조 프로토타입: `workout_direction_prototype.html`
