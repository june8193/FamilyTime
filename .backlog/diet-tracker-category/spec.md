# Spec: 식단(diet) 트래커 카테고리 추가

## Problem Statement (문제 정의)

현재 `FamilyTime`은 `babycare`(육아) · `workout`(운동) · `general`(일반) 3개 `Category`만 지원하여, 가족 구성원이 일상 식사·간식·수분·음주 이력을 전용 활동 유형과 통계로 관리하기 어렵습니다. `general` 트래커로 커스텀 유형을 직접 만들 수는 있으나, 시간대별 식사 구분 자동 제안, 수분 직전 섭취량 prefill, 주간·월간 음주 빈도 추적, 식단 전용 `오늘 요약`·`경과 배너`·`AI 식단 복사`를 제공하지 못합니다.

## Solution (해결 방안)

`diet`(식단) `Category`를 4번째 공식 카테고리로 도입합니다. 부담 없이 일상 식단을 기록할 수 있도록 4종의 단발성(`supports_timer = false`) 기본 `Activity Type`(`meal` 식사, `snack` 간식, `water` 수분, `alcohol` 음주)을 제공하며, 칼로리는 선택 입력으로 두고 탄단지 필드는 기본 스키마에서 제외합니다. `오늘 요약` 카드와 `경과 요약 배너`를 식단 맥락에 맞게 제공하고, `요약·통계` 대시보드와 `AI 식단 복사`에서 **음주 일수(술 마신 날)** 기준의 이번 주/이번 달·주별·최근 6개월 월별 음주 빈도 및 일별 식사·간식·수분·칼로리 집계를 제공합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want to create a `Tracker` with the `diet` (`식단`) `Category`, so that I can manage meals, snacks, hydration, and drinking logs in a dedicated space separated from babycare or workout trackers.
2. As an `Owner` or `Editor` of a `diet` tracker, I want 4 built-in non-timer `Activity Type`s (`식사`, `간식`, `수분`, `음주`) available immediately upon creation, so that I can log right away without manual setup.
3. As an `Owner` or `Editor`, I want `식사` to auto-suggest `meal_type` (`아침`/`점심`/`저녁`/`야식`) from the entry timestamp and allow optional `menu` (with append presets) and optional `calories_kcal`, so that logging meals is fast without forcing calorie entry.
4. As an `Owner` or `Editor`, I want `간식` to record optional `menu` (with append presets) and optional `calories_kcal`, so that snacks are captured quickly.
5. As an `Owner` or `Editor`, I want `수분` to record optional `amount_ml` with last-logged amount prefill and presets, so that repeated water logging takes one tap.
6. As an `Owner` or `Editor`, I want `음주` to record optional `drink_type` (`맥주`/`소주`/`와인`/`위스키`/`기타`), optional `amount` (text with presets, e.g. `2잔`, `1병`), and optional `calories_kcal`, so that I can track drinking habits with minimal friction.
7. As a `Member` viewing a `diet` tracker, I want the `오늘 요약` card to show today's meal/snack count, today's water intake (ml), and this week's drinking days (with calories shown only when recorded), and the elapsed banner to default to last meal, last water, and last alcohol, so that I can check daily intake and sobriety elapsed time at a glance.
8. As a `Member` viewing a `diet` tracker, I want the `요약·통계` tab to show this week's and this month's drinking days (based on drinking days, with entry counts as secondary info), weekly and last-6-months monthly drinking trends, drink-type distribution, daily meal/snack/water/calorie trends, and meal-type distribution, so that I can manage weekly and monthly alcohol frequency alongside daily eating habits.
9. As a `Member` viewing a `diet` tracker, I want `AI 식단 복사` to output a diet-specific Markdown summary (meals, hydration, optional calories, weekly/monthly drinking days & drink types, daily timeline), so that I can review or consult with an AI assistant.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 카테고리 불변식**:
  - `GLOSSARY.md`의 `Category` 정의에 `diet`(식단)를 추가하여 허용 카테고리를 `'babycare' | 'workout' | 'diet' | 'general'`로 확장합니다. 생성 후 카테고리 변경 불가 불변식과 `babycare` 전용 설정(`birth_date`, 밤잠 시간대) 격리를 유지합니다.
  - [ADR-0001](../../docs/adr/0001-hybrid-entry-json-schema.md)(공통 `Entry` 테이블 + `details` JSON 하이브리드 스키마) 및 [ADR-0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md)(단일 포트 FastAPI + SQLite WAL + SSE)을 준수합니다.
- **`diet` 기본 `Activity Type` 4종 및 `Entry.details` 스키마 (모두 `supports_timer = false`)**:
  - `meal` (식사):
    - `meal_type`: 필수 select (`"아침" | "점심" | "저녁" | "야식"`), 서브타입 색상 지원, 시각 기반 기본값 자동 제안(`05:00~10:59` 아침, `11:00~15:59` 점심, `16:00~20:59` 저녁, `21:00~04:59` 야식; 사용자가 수동 선택하기 전까지 `started_at` 변경 시 자동 동기화)
    - `menu`: 선택 text (최대 120자, `append` 프리셋 지원)
    - `calories_kcal`: 선택 정수 (`>= 0`, `replace` 프리셋 지원)
  - `snack` (간식):
    - `menu`: 선택 text (최대 120자, `append` 프리셋 지원)
    - `calories_kcal`: 선택 정수 (`>= 0`, `replace` 프리셋 지원)
  - `water` (수분):
    - `amount_ml`: 선택 정수 (`1 ~ 5000`, `replace` 프리셋 지원, 엔트리 prefill API의 `water_last_amount_ml`로 직전 섭취량 자동 채움)
  - `alcohol` (음주):
    - `drink_type`: 선택 select (`"맥주" | "소주" | "와인" | "위스키" | "기타"`), 서브타입 색상 지원
    - `amount`: 선택 text (최대 120자, 예: `2잔`, `1병`, `replace` 프리셋 지원)
    - `calories_kcal`: 선택 정수 (`>= 0`, `replace` 프리셋 지원)
- **경과 요약 배너 및 오늘 요약 카드**:
  - `diet` 경과 요약 배너 복합 키는 `__meal__`(`마지막 식사`, `meal` 매칭)을 제공하며, 기본 키는 `['__meal__', 'water', 'alcohol']`(`마지막 식사` · `마지막 수분` · `마지막 음주`)로 설정합니다.
  - `오늘 요약` 카드는 `오늘 식사·간식` (건), `오늘 수분` (ml), `이번 주 음주` (일) 3개 타일을 기본으로 표시하며, 당일 칼로리가 기록된 경우에만 칼로리 정보를 보조 표시합니다.
- **`diet` 통계 및 AI 복사 API 계약 (`/api/trackers/{id}/stats`, `/api/trackers/{id}/stats/ai-copy`)**:
  - `TrackerStatsResponse.category`에 `"diet"`를 추가하고 `diet` 페이로드를 반환합니다.
  - 음주 빈도 집계 기준은 **음주 일수(해당 날짜에 `alcohol` 기록이 1건 이상 존재하는 날 수)**이며, 기록 건수(`entry_count`)는 보조 지표로 함께 반환합니다.
  - `end_date`를 기준일로 하여 조회 기간(`start_date`~`end_date`)과 별도로 **이번 주(월요일~`end_date`) 음주 일수/건수**, **이번 달(1일~`end_date`) 음주 일수/건수**, **최근 6개월 월별 음주 일수/건수 추이**를 산출합니다(백엔드가 6개월 기준 윈도우를 포함해 조회).
  - 조회 기간(`start_date`~`end_date`)에 대해 일별 식사·간식·수분(ml)·칼로리(kcal)·음주 건수/일수, 주별 음주 일수/건수, 식사 구분별(`아침`/`점심`/`저녁`/`야식`) 분포, 주종별(`맥주`/`소주`/`와인`/`위스키`/`기타`/`미지정`) 분포, 기간 KPI(기록 일수, 일평균 수분, 칼로리 기록일 평균/총 칼로리, 기간 내 음주 일수·건수)를 반환합니다.
  - AI 복사 버튼 라벨은 `AI 식단 복사`로 표시하고, 기간 식단·수분·칼로리(기록 시) 요약, 이번 주/이번 달·기간 음주 일수 및 주종 요약, 일별 식단 타임라인 Markdown을 생성합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 `Tracker Role` RBAC, Alembic 마이그레이션 시드 정합성, `diet` 스펙 검증·정규화·프리셋·prefill, 통계 및 음주 빈도(주간·월간·6개월) 집계 정확도, AI 복사 출력, UI 기록·경과 배너·대시보드 렌더링 등 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API & Alembic SQLite boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches `diet` 카테고리 허용/불변식, 기본 `Activity Type` 4종 시드, `meal`/`snack`/`water`/`alcohol` `details` 검증 및 `422` 오류 처리, 프리셋·`water_last_amount_ml` prefill, 이번 주/이번 달/6개월 음주 일수 및 식단 통계 집계, `AI 식단 복사` Markdown 출력, `Tracker Role` RBAC / Misses 브라우저 뷰포트 레이아웃, 시간대 변경 시 클라이언트 폼 자동 제안 UX, 모바일 반응형 차트 가독성.
  - `Frontend App/Tracker Page boundary (Vitest + React Testing Library with mocked HTTP/Transport & EventSource)`: Catches 트래커 생성 모달의 `식단` 선택 및 `babycare` 설정 격리, 식사 구분 자동 제안 및 수동 편집 우선, 수분 prefill·프리셋, `diet` 경과 요약 배너(`마지막 식사`·`마지막 수분`·`마지막 음주`), `오늘 요약` 카드(칼로리 조건부 보조 표시), `요약·통계` 대시보드(주간/월간/6개월 음주 추이·식단 분포) 및 `AI 식단 복사` 모달 동작 / Misses 실제 SQLite Alembic 마이그레이션 제약 오류 및 실기기 모바일 터치·스크롤 감각.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드의 운동 트래커 백엔드/통계/AI 복사 테스트(`TestClient` + `:memory:` SQLite) 및 프론트엔드의 운동·일반 트래커 로깅/카테고리 격리/통계·AI 복사 Vitest + RTL 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 탄수화물·단백질·지방(탄단지) 매크로 기본 필드 및 매크로 비율 차트
- 일일 칼로리/수분 목표치 및 월간 음주 상한 전용 설정 (필요 시 기존 루틴 규칙·커스텀 필드 활용)
- 영양제·간헐적 단식 등 추가 기본 활동 유형 (커스텀 `Activity Type`으로 사용자 자유 추가 가능)
- 식단 사진 업로드 및 외부 식품 영양 DB 검색 연동
- 생성된 트래커의 카테고리 사후 변경

## Further Notes (기타 참고사항)

- `diet` 트래커에서도 기존 커스텀 `Activity Type`, 기본 활동 유형 확장 필드(`field_schema`), 입력 프리셋, 트래커 공지, 루틴 규칙(`consecutive_days`, `daily_window`, `count_interval`, `elapsed_interval`)이 그대로 동작해야 합니다.
- iOS Safari Standalone PWA 및 Android Chrome 모바일 뷰포트와 `largeTextMode`에서도 `오늘 요약` 카드, 경과 배너, 월별 음주 추이 차트가 넘치지 않도록 반응형 레이아웃을 유지합니다.
