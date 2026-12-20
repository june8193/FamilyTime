# Spec: 운동 카테고리 기본 활동 유형 3종 제거 및 커스텀 중심 요약·통계 정리

## Problem Statement (문제 정의)

`workout` 카테고리가 완전 커스텀 `Activity Type`(단일 종목 단위: 푸시업, 풀업, 벤치프레스, 러닝 등)과 운동 루틴(`일반 운동` / `기록 측정`) 구조로 개편되었음에도, 과거 추상적 기본 `Activity Type` 3종(`근력 운동(strength)`, `유산소(cardio)`, `스트레칭/회복(mobility)`)이 DB 시드와 백엔드/프론트엔드 코드에 그대로 남아 있다.

이로 인해 새 `workout` `Tracker`에 불필요한 기본 항목이 노출되고, `오늘 운동 요약` 카드와 `AI 운동 복사` 요약이 여전히 삭제 대상 3종(`근력 운동`, `부위별`, `유산소`, `스트레칭/회복`)에 묶여 커스텀 단일 종목 `Entry`를 제대로 요약하지 못한다.

## Solution (해결 방안)

1. `workout` 카테고리의 기본 `Activity Type` 3종(`strength`, `cardio`, `mobility`)을 DB 마이그레이션(기존 참조 데이터 포함 일괄 삭제)과 백엔드·프론트엔드 코드에서 완전히 제거한다.
2. **`기록 측정(benchmark)` 내장 `Activity Type`**과 **`입력 프리셋` 기능(설정 탭·모달 UI·API)**은 기존대로 유지한다.
3. `workout` 통계 집계에서 3종 전용 죽은 필드(`cardio_*`, `mobility_*`, `body_parts`)를 제거하고, 비-benchmark 커스텀 운동 `Entry`의 `sets`에서 `total_sets`·`total_volume_kg`를 범용 집계한다.
4. `오늘 운동 요약` 카드를 커스텀 활동 중심 3타일(`오늘 기록(건)`, `활동 유형(종)`, `오늘 세트(또는 소요 시간)`)로 재구성하고, `AI 운동 복사` 요약을 `운동 일수 · 총 기록 · 활동별 요약(횟수·세트·볼륨·시간) · 기록 측정` 중심으로 개편한다.

## User Stories (사용자 스토리)

1. As a `Member` (`Owner` or `Editor`), I want `근력 운동`, `유산소`, `스트레칭/회복` built-in `Activity Type`s removed from `workout` `Tracker`s while keeping `기록 측정(benchmark)`, so that my workout activity list stays clean around individual custom exercises (e.g., push-ups, pull-ups).
2. As a `Member`, I want existing `입력 프리셋` functionality preserved in `workout` `Tracker`s, so that I can continue using presets for fields such as `benchmark` exercise names or memos when needed.
3. As a `Member`, I want workout set and volume statistics aggregated from any custom workout `Activity Type` that records `sets`, so that my training load is accurately tracked without relying on the removed `strength` built-in type.
4. As a `Member`, I want the `오늘 운동 요약` card to show today's entry count, distinct activity count, and today's sets (or duration when no sets are logged), so that the summary reflects all custom workouts rather than dead cardio/strength-only tiles.
5. As a `Member`, I want `AI 운동 복사` to summarize my workout period by active days, total entries, per-activity breakdown (count/sets/volume/duration), and benchmark count, so that exported Markdown logs accurately represent custom single-exercise workouts.

## Implementation Decisions (구현 결정사항)

- **DB 마이그레이션 (하드 삭제)**:
  - 새 Alembic 마이그레이션에서 `workout` 카테고리의 `strength`, `cardio`, `mobility` 기본 `Activity Type` 행을 삭제한다.
  - 삭제 전 해당 3종 `activity_type_id`를 참조하는 기존 DB 행(`Entry`, `WorkoutRoutineItem`, `TrackerActivityOverride`, `TrackerActivityColorOverride`, `EntryFieldPreset`, `RoutineRule` 등)을 FK 순서에 맞춰 함께 삭제한다.
  - `benchmark` 기본 `Activity Type`은 건드리지 않는다.
- **스펙·카탈로그·UI 정리**:
  - 백엔드 내장 `Activity Type` 스펙 레지스트리와 프론트엔드 활동 카탈로그·아이콘 매핑·타임라인 전용 `strength` 분기·경과 요약 기본 키(`workout` 기본값에서 `strength`/`cardio` 제거)에서 3종 정의를 완전히 제거한다.
  - 커스텀 운동의 세트(`workout_sets`)·횟수·커스텀 필드 렌더링 경로와 `benchmark` 경로, `입력 프리셋` 경로는 유지한다.
- **통계 스키마 및 집계 일반화**:
  - `workout` 통계 집계에서 `code == "strength"` 분기 대신 비-benchmark 운동 `Entry`의 `details.sets`에서 `total_sets`·`total_volume_kg`를 범용 집계한다.
  - `workout` 통계 응답 스키마(백엔드 및 프론트엔드 타입)에서 3종 전용 죽은 필드(`total_cardio_*`, `total_mobility_*`, 일별 `cardio_*`/`mobility_minutes`, `cardio_summary`, `body_parts`)를 제거한다.
- **오늘 운동 요약 카드 재구성**:
  - `workout` `Category`의 `오늘 운동 요약` 3타일을 ① `오늘 기록` (`workout_count`건), ② `활동 유형` (당일 기록된 고유 활동 수 `activities.length`종), ③ `오늘 세트` (`total_sets > 0`이면 `{total_sets}세트`, 세트가 0이고 총 소요 시간이 있으면 소요 시간, 둘 다 0이면 `0세트`)로 표시한다.
- **AI 운동 복사 개편**:
  - `workout` AI 복사 포매터에서 3종 전용 불릿 포매터와 고정 요약 라인(`근력 운동`, `부위별`, `유산소`, `스트레칭/회복`)을 제거한다.
  - 요약 섹션을 `운동 일수(주간 빈도)`, `총 기록`, `활동별 요약(by_activity_type 기반 횟수·세트·볼륨·소요 시간)`, `기록 측정(건수)` 중심으로 출력한다.
- **도메인 제약 준수**:
  - 단일 `Entry` 테이블 + JSON `details` 구조(`ADR-0001`), `Tracker Role` 기반 RBAC(`Owner`/`Editor`/`Viewer`), SSE 실시간 동기화 계약을 유지한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 HTTP API 계약, DB 마이그레이션 정합성, 사용자 관점의 외부 관찰 동작을 검증한다.
- **사전 합의된 테스트 심 (Pre-agreed Testing Seams)**:
  1. **Backend HTTP API + Alembic Migration 심 (`FastAPI TestClient` + 격리 SQLite DB 세션)**:
     - *Catches*: Alembic 마이그레이션 FK 참조 삭제 누락 및 스키마 오류, 삭제된 3종 조회·검증 잔재, 커스텀 운동 `sets` 기반 통계 집계 및 `AI 운동 복사` Markdown 출력 불일치, `benchmark`·`입력 프리셋` 회귀.
     - *Misses*: 프론트엔드 컴포넌트 렌더링, 반응형 모바일 레이아웃, 실제 브라우저 DOM 상호작용.
  2. **Frontend `TrackerShell` + `InMemoryTrackerTransport` 통합 심 (Vitest + React Testing Library)**:
     - *Catches*: 커스텀 운동 `Activity Type` 생성·기록·타임라인 렌더링, `benchmark` 및 `입력 프리셋` 유지 여부, `오늘 운동 요약` 카드 3타일 및 `요약·통계` 캘린더·PR 카드 렌더링 회귀.
     - *Misses*: 실제 HTTP 직렬화·SQLite 마이그레이션 제약, 실기기 모바일 터치·CSS 렌더링.
- **참고할 기존 테스트 패턴(Prior art)**:
  - 백엔드: `test_workout_backend`, `test_workout_stats_and_ai_copy`, `test_ai_copy_api`, `test_mcp_server`
  - 프론트엔드: `WorkoutHome`, `WorkoutLogging`, `WorkoutStatsAndAiCopy`, `EntryTimeline`, `elapsedSummary`

## Out of Scope (범위 제외 사항)

- `기록 측정(benchmark)` 내장 `Activity Type` 제거
- `workout` 또는 기타 `Category`의 `입력 프리셋` 기능 제거·변경
- `babycare`, `diet`, `general` `Category`의 기본 `Activity Type`·홈·통계 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD(Red-Green-Refactor) 원칙과 격리 테스트 환경 원칙을 준수한다.
