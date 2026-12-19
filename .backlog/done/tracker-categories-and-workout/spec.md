# Spec: 트래커 카테고리 체계, 대상자 제거 및 운동·일반 트래커

## Problem Statement (문제 정의)

현재 `Tracker` 생성 시 `Category`를 선택할 수 없고 `babycare`로 고정되어 있어, 운동·일반 등 다른 도메인 트래커를 목적에 맞게 생성하고 활용할 수 없습니다. 또한 모든 `Tracker`에 `Subject`(대상자) 입력 및 선택이 강제되어 있어 "내 운동"·"일반"처럼 트래커 이름만으로 충분한 경우에도 불필요한 중복 입력을 요구하고, 권한·네비게이션·데이터 구조가 필요 이상으로 복잡합니다.

## Solution (해결 방안)

`Subject` 엔티티를 제거해 `Tracker` 중심의 단순한 구조로 전환하고(기존 `birth_date`는 `babycare` 카테고리의 선택 필드로 이관), `육아(babycare)` · `운동(workout)` · `일반(general)` 3개 `Category`를 도입합니다. 생성 모달에서 카테고리를 선택해 바로 트래커를 만들 수 있으며, 카테고리별로 기본 제공 `Activity Type`, 전용 설정/위젯 격리, `요약·통계` 대시보드, AI 복사 포맷을 분리하여 운동 트래커(종목 단위 세트·볼륨·주간 빈도 분석)와 일반 트래커(커스텀 전용 + 범용 요약·통계)를 완결성 있게 제공합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want to create a `Tracker` by choosing a `Category` (`육아`, `운동`, `일반`) and entering a tracker name without creating or selecting a separate `Subject`, so that starting a new tracker is fast and uncluttered.
2. As a `Member`, I want to optionally enter `birth_date` only for `babycare` trackers (at creation or in tracker settings), so that baby age calculation (`생후 N일 / M개월`) works where relevant without cluttering workout or general trackers.
3. As a `Member`, I want the sidebar and tracker switcher to show a flat list of my accessible `Tracker`s with category badges/icons, so that I can switch trackers in one tap.
4. As a `Member`, I want babycare-only settings and widgets (such as `birth_date`, night sleep window, and babycare elapsed banner) to appear only on `babycare` trackers, so that non-babycare trackers stay focused.
5. As an `Owner` or `Editor` of a `workout` tracker, I want built-in `Activity Type`s (`근력 운동`, `유산소`, `스트레칭/회복`, all timer-capable) available immediately, so that I can log workouts right away without manual setup.
6. As an `Owner` or `Editor` of a `workout` tracker, I want to record a strength exercise as a single `Entry` with exercise name, optional body part (`가슴`/`등`/`하체`/`어깨`/`팔`/`코어`/`전신`), and a dynamic list of sets (`weight_kg`, `reps`, allowing 0/empty weight for bodyweight exercises), so that pyramid/drop sets are captured accurately and the timeline stays readable.
7. As a `Member` viewing a `workout` tracker, I want the `요약·통계` tab to show weekly workout frequency, daily/period total sets and total volume ($\sum \text{weight} \times \text{reps}$), body-part distribution, and cardio summary (duration, distance, calories), so that I can track training consistency and load.
8. As a `Member` viewing a `workout` tracker, I want AI Copy (`AI 복사`) to output a workout-specific Markdown summary (sets, volume, weekly frequency, exercise log), so that I can review or share my training log with an AI coach.
9. As an `Owner` or `Editor` of a `general` tracker, I want a clean tracker with no built-in `Activity Type`s where I can define custom `Activity Type`s freely, so that I can track any habit or life log.
10. As a `Member` viewing a `general` tracker, I want the `요약·통계` tab and AI Copy to summarize counts per activity type, total tracked duration (for timed entries), and weekly active days, so that every tracker provides useful insights.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - `GLOSSARY.md`에서 `Subject (대상자)` 용어를 제거하고, `Tracker`를 최상위 독립 기록·권한·통계 공간으로 재정의하며, `Category`를 `babycare` · `workout` · `general`로 명확히 기술합니다.
  - [ADR-0001](../../docs/adr/0001-hybrid-entry-json-schema.md)(공통 `Entry` 테이블 + `details` JSON 하이브리드 스키마) 및 [ADR-0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md)(단일 포트 FastAPI + SQLite WAL + SSE)을 준수합니다.
- **데이터 모델 및 마이그레이션 (`Subject` 제거 & `birth_date` 이관)**:
  - `trackers` 테이블에 `birth_date` (nullable `Date`) 컬럼을 추가하고, 기존 `subjects.birth_date` 값을 연결된 `babycare` 트래커로 무손실 이관합니다.
  - `trackers.subject_id` 컬럼과 `subjects` 테이블을 제거합니다.
- **카테고리 불변식 및 기능 격리**:
  - 허용 카테고리는 `'babycare' | 'workout' | 'general'`이며, 트래커 생성 시 선택하고 생성 후 변경은 불가합니다.
  - `birth_date` 및 `night_sleep_start`/`night_sleep_end` 설정, 육아 경과 배너는 `babycare` 카테고리에서만 의미가 있으며 UI·설정에서 `babycare`에만 노출합니다.
- **트래커 API 계약 정리**:
  - `/api/subjects` 엔드포인트를 제거하고 `/api/trackers` 중심으로 통합합니다.
  - `GET /api/trackers`는 현재 `Member`가 `Tracker Role`을 가진 트래커 목록을 반환합니다.
  - `POST /api/trackers`는 `category`, `name`, `birth_date` (선택, `babycare`용), `members`를 받아 트래커를 생성하고 생성자를 `Owner`로 할당합니다.
  - `PATCH /api/trackers/{id}`는 `name` 및 `birth_date`(`babycare` 카테고리) 수정을 지원합니다.
- **`workout` 기본 `Activity Type` 및 `Entry.details` 스키마 (ADR-0001 준수)**:
  - 3가지 built-in 활동 유형 모두 `supports_timer = true`로 제공합니다:
    - `strength` (근력 운동): `exercise_name` (필수 text, preset 지원), `body_part` (선택 select: `가슴`, `등`, `하체`, `어깨`, `팔`, `코어`, `전신`), `sets` (필수, 비어 있지 않은 배열)
      ```ts
      type WorkoutSet = {
        weight_kg?: number | null // >= 0 (맨몸 운동은 0 또는 생략 가능)
        reps: number              // 정수 >= 1
      }
      ```
    - `cardio` (유산소): `exercise_name` (선택 text, preset 지원), `distance_km` (선택 number `>= 0`), `calories_kcal` (선택 정수 `>= 0`)
    - `mobility` (스트레칭/회복): `exercise_name` (선택 text, preset 지원)
- **카테고리별 통계 및 AI 복사 API (`/api/trackers/{id}/stats`, `/api/trackers/{id}/stats/ai-copy`)**:
  - 응답에 `category`를 명시하고 카테고리별로 명확한 페이로드 구조를 반환합니다:
    - `babycare`: 기존 육아 10대 지표·일별 집계·24시간 루틴 블록 및 육아 AI 복사 유지
    - `workout`: 주간 운동 빈도(주별 운동 일수), 일/기간별 총 세트 수, 총 볼륨($\sum \text{weight\_kg} \times \text{reps}$), 부위별 세트/볼륨 분포, 유산소 요약(총 시간·거리·칼로리) 및 운동 일지 Markdown AI 복사
    - `general`: 활동 유형별 기록 횟수, 총 소요 시간(타이머 기반 완료 기록 합계), 주간 기록 일수 및 범용 Markdown AI 복사
- **UI 네비게이션 및 생성 모달**:
  - 사이드바 및 트래커 전환 목록은 `Subject` 그룹 헤더 없이 단순 목록 + 카테고리 배지/아이콘으로 표시합니다.
  - `새 트래커 만들기` 모달은 `카테고리 선택 → 트래커 이름 (+ babycare 선택 시 생년월일 선택) → 가족 공유` 순서로 간소화합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 `Tracker Role` RBAC, 마이그레이션 후 데이터 정합성, 카테고리별 스키마 검증, 통계 집계·AI 복사 출력, UI 상태 전이 등 사용자·클라이언트 관점의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API & Alembic SQLite boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches `Subject` 제거 및 `birth_date` 이관 마이그레이션 정합성, `Tracker` 카테고리 검증(`babycare`/`workout`/`general`, 변경 불가), `workout` 기본 활동 유형 시드 및 `sets` 배열 검증, 카테고리별 통계 집계(`stats`) 및 AI 복사 Markdown 출력, `Tracker Role` RBAC / Misses 브라우저 뷰포트에서의 동적 세트 행 UX, 사이드바·대시보드 반응형 레이아웃, 클라이언트 스토어 상태 전이.
  - `Frontend App/Tracker Page boundary (Vitest + React Testing Library with mocked HTTP/Transport & EventSource)`: Catches 트래커 중심 사이드바(카테고리 배지), 생성 모달 카테고리 선택 및 `babycare` 조건부 `birth_date` 입력, 카테고리별 설정·위젯 격리, 근력 운동 동적 세트 입력·복제·삭제 및 타임라인 볼륨 요약, 운동·일반 `요약·통계` 대시보드 및 AI 복사 모달 동작 / Misses 실제 SQLite Alembic 마이그레이션 제약 오류 및 실기기 모바일 터치·스크롤 감각.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드의 SQLite/TestClient 기반 트래커 RBAC·통계 테스트 패턴과 프론트엔드의 `TrackerShell`·모달·대시보드 Vitest + RTL 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 식단(`diet`) 등 추가 카테고리 도입
- 종목별 최고 중량(PR) / 추정 1RM 성장 그래프 드릴다운
- 일반 트래커 커스텀 숫자 필드의 동적 합계/평균 자동 집계
- 생성된 트래커의 카테고리 사후 변경
- 사이드바 트래커 수동 드래그 정렬

## Further Notes (기타 참고사항)

- 기존 운영 DB에 존재하는 `babycare` 트래커와 `subjects.birth_date` 데이터는 마이그레이션 과정에서 손실 없이 이관되어야 합니다.
- iOS Safari Standalone PWA 및 Android Chrome 모바일 뷰포트와 `largeTextMode`에서도 세트 입력 행과 통계 카드가 넘치지 않도록 반응형 레이아웃을 유지합니다.
