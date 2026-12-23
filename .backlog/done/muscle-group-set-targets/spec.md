# Spec: 운동 부위별 세트 목표 (Muscle Group Set Targets)

## Problem Statement (문제 정의)

현재 `workout` `Category`의 `Tracker`에서는 운동 루틴 항목이 개별 `Activity Type` 단위로만 목표(세트·횟수·시간·건수)를 설정할 수 있다. 그러나 실제 근력 운동에서는 "오늘 가슴 12세트, 등 12세트"처럼 **운동 부위 총량**을 목표로 삼고, 헬스장 기구 점유나 컨디션에 따라 현장에서 대체 종목(예: 케이블 플라이 대신 푸시업)을 자유롭게 선택해 세트를 누적하는 경우가 많다. 개별 활동별 고정 목표만으로는 부위 단위 목표 관리와 현장 종목 대체·합산이 불편하다.

## Solution (해결 방안)

운동 `Tracker`에 트래커별 **운동 부위(`WorkoutMuscleGroup`)** 관리 기능과 기본 7개 부위 시드를 도입하고, 각 운동 `Activity Type`에 단일 운동 부위를 지정할 수 있게 한다. 일반 운동(`regular`) 루틴에서는 **특정 활동**과 **운동 부위** 목표를 자유롭게 혼용·배치할 수 있으며, 오늘의 운동 화면에서는 부위 목표를 디폴트 빈 상태(`0 / N세트` + `+ 활동 추가`)로 깔끔하게 표시한 뒤 사용자가 기존 부위 활동을 하나씩 골라 바로 기록·합산한다. 아울러 운동 통계와 AI 요약 복사에도 부위별 세트 분포 및 부위 표기를 통합한다.

## User Stories (사용자 스토리)

1. As a `Member` (Owner/Editor), I want workout `Tracker`s to come with default muscle groups (`가슴`, `등`, `하체`, `어깨`, `팔`, `코어`, `유산소`) and let me add, rename, recolor, reorder, or delete them, so that I can tailor muscle-group categories to my training split.
2. As a `Member` (Owner/Editor), I want to assign a single muscle group to each workout `Activity Type`, so that every set I log contributes unambiguously to one muscle group without double-counting.
3. As a `Member` (Owner/Editor), I want to mix muscle-group targets (defaulting to `sets`) and individual `Activity Type` targets in a regular workout routine, so that I can plan sessions like "가슴 12세트 + 등 12세트 + 러닝 30분".
4. As a `Member` logging a workout on Today's Workout, I want each muscle-group target to start compactly with no pre-listed activities and let me pick existing activities from that muscle group via `+ 활동 추가`, so that I can flexibly choose or substitute exercises on the spot and see combined progress toward the target.
5. As a `Member` reviewing workout stats or sharing logs with AI, I want to see muscle-group set distribution in workout statistics and muscle-group tags/totals in AI copy output, so that I can track weekly volume balance across body parts.

## Implementation Decisions (구현 결정사항)

- **운동 부위 모델 (`WorkoutMuscleGroup`)**:
  - `workout` `Category`의 `Tracker`에 종속되는 엔티티로 `name`(트래커 내 비중복/비공백), `color`(기존 활동 색상 팔레트), `display_order`를 가진다.
  - 신규 `workout` `Tracker` 생성 시 및 기존 `workout` `Tracker` 마이그레이션 시 기본 7종(`가슴`, `등`, `하체`, `어깨`, `팔`, `코어`, `유산소`)을 자동 시드한다.
  - `Tracker Role` 검증: 조회는 `Viewer` 이상, 생성·수정·순서 변경·삭제는 `Editor`/`Owner`만 허용하며, `workout` 외 `Category`의 `Tracker` 요청은 422로 거부한다. 변경 시 기존 SSE 이벤트 패턴에 따라 실시간 동기화 이벤트를 발행한다.
- **활동 유형 (`Activity Type`) 연결**:
  - `ActivityType`에 nullable `muscle_group_id`(FK -> `WorkoutMuscleGroup`, `ON DELETE SET NULL`)를 추가한다.
  - 생성·수정 시 지정한 `muscle_group_id`가 동일 `Tracker` 소속인지 검증한다. 부위가 삭제되면 연결된 `Activity Type`은 자동으로 미지정(`NULL`)으로 전환된다.
- **운동 루틴 (`WorkoutRoutineItem`) 확장 및 불변식**:
  - 일반 운동(`regular`) 루틴 항목은 `activity_type_id` 또는 `muscle_group_id` 중 **정확히 하나만 non-null**이어야 하는 XOR 불변식을 만족한다.
  - 기록 측정(`benchmark`) 루틴 항목은 기존과 동일하게 `activity_type_id`만 허용하며 `muscle_group_id`를 거부한다.
  - 부위 대상 항목의 기본 `goal_type`은 UI에서 `sets`로 제안하되, 스키마·집계는 `sets | reps | minutes | count | none`을 모두 지원한다.
  - `WorkoutMuscleGroup` 삭제 시 해당 부위를 참조하는 `WorkoutRoutineItem`은 함께 정리(삭제)하여 깨진 루틴 참조를 남기지 않는다.
  - 오늘의 운동 집계 시 부위 대상 항목은 해당 `muscle_group_id`에 속한 모든 활성/기록 `Activity Type`의 오늘(`deleted_at IS NULL`, 비-벤치마크) `Entry`를 합산한다.
- **오늘의 운동 상태 전이 규칙** *(승인된 UI 프로토타입 기준 확정)*:
  - 루틴 활성화 직후 부위 대상 항목은 **디폴트 빈 상태**(활동 목록 미노출, `0 / N세트` + 프로그레스 바 + `+ 활동 추가` 버튼)로 표시한다.
  - `+ 활동 추가`를 누르면 해당 부위에 속한 활성 `Activity Type` 중 아직 오늘 목록에 없는 종목만 인라인 피커에 표시한다.
  - 피커에서 종목을 고르면 오늘 목록에 추가되며, 0세트 대기 상태는 날짜별 `localStorage` 키로 유지하고 `×` 버튼으로 제거할 수 있다.
  - 해당 종목에 오늘 `Entry`가 1세트 이상(또는 `Active Timer` 진행 중) 기록되면 `×` 버튼이 사라지고 DB 오늘 기록 기준으로 모든 기기에 자동 표시·합산된다.
- **운동 통계 및 AI 요약 복사**:
  - 운동 통계 응답(`WorkoutStatsPayload`)에 선택 기간 내 부위별 집계 목록(`by_muscle_group`: 부위 메타데이터, `total_sets`, `total_volume_kg`, `workout_count`, `share_pct`)을 추가하고(미지정/벤치마크 처리 일관성 유지), `WorkoutStatsSection`에 부위별 세트 분포 시각화를 제공한다.
  - AI 요약 복사 출력에 각 활동의 부위 표기 및 부위별 세트 합계 요약을 반영한다.

## Testing Decisions (테스트 결정사항)

- 검증 기준: 내부 구현 세부가 아닌 HTTP API 계약, DB 불변식, 그리고 사용자 관점의 UI 상태 전이 및 렌더링 결과를 검증한다.
- 사전 합의된 테스트 심 (Pre-agreed Seams):
  1. **백엔드 HTTP API 심 (`FastAPI TestClient` + 격리 SQLite DB)**
     - *Catches*: 부위 CRUD/시드/RBAC 오류, 활동-부위 연결 및 삭제 시 `SET NULL`/루틴 항목 정리 불변식 위반, 루틴 항목 XOR 검증 및 기존 루틴 하위 호환성 깨짐, 부위별 통계 및 AI 복사 집계 오류.
     - *Misses*: Alembic 마이그레이션 업그레이드 경로(별도 마이그레이션 스키마 테스트로 보완), 프론트엔드 상태·렌더링·`localStorage` 동작.
  2. **프론트엔드 통합 UI 심 (`TrackerShell` + `createInMemoryTrackerTransport` + Vitest/RTL)**
     - *Catches*: 부위 관리/활동 부위 지정 UI 흐름, 루틴 모달의 부위·활동 혼용 편집, 오늘의 운동 디폴트 빈 상태 → `+ 활동 추가` → `localStorage` 대기/제거 → 1세트 기록 시 DB 기반 합산·목표 달성 전이, 부위별 통계 시각화 및 AI 복사 출력 오류.
     - *Misses*: 실제 HTTP 직렬화/DB 제약(백엔드 심이 커버), 실제 브라우저 CSS 레이아웃 및 터치 제처.
- 참고할 기존 테스트 패턴(Prior art): 기존 운동 루틴 백엔드/프론트엔드 테스트 스위트(`test_workout_routines`, `WorkoutRoutinesSettings`, `WorkoutHome`, `test_workout_stats_and_ai_copy`, `WorkoutStatsAndAiCopy`).

## Out of Scope (범위 제외 사항)

- 단일 `Activity Type`에 대한 다중 부위 지정 및 주동근/보조근 가중치 계산
- 사용자 기록 기반 부위별 주간 목표 자동 추천/코칭
- 홈 화면(오늘의 운동) 내에서의 새 커스텀 `Activity Type` 즉석 생성
- `workout` 외 다른 `Category`(`babycare`, `diet`, `general`)로의 부위/그룹 모델 확장

## Further Notes (기타 참고사항)

- 기존에 생성된 `workout` `Tracker`, `Activity Type`, `WorkoutRoutine` 데이터는 마이그레이션 이후에도 100% 하위 호환되어야 한다.
- 모든 신규 UI는 기존 FamilyTime 모바일/PWA 터치 타깃, 키보드 접근성, Baseline 브라우저 지원 정책을 준수한다.
