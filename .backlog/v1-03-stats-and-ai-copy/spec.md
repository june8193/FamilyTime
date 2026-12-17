# Spec: v1-03 육아 통계 5종 · AI 상담용 하루 일과 클립보드 복사

## Problem Statement (문제 정의)

가족이 누적한 육아 `Entry` 데이터를 한눈에 파악해 수면·수유 리듬을 점검하고, 외부 AI 앱(ChatGPT, Gemini 등)에 아이 상태를 상담할 때 매번 수동으로 일과를 정리해 타이핑하는 번거로움을 없애야 합니다. 또한 자정(`00:00`)을 넘기는 밤잠 시간이나 자정 이후 입면 시각을 잘못 합산하면 통계와 AI 전달 수치가 왜곡되는 문제가 있습니다.

## Solution (해결 방안)

자정(`00:00`) 기준 구간 분할, 밤잠 입면·기상 시각 원형/24시+ 평균, 분유·모유수유·이유식 통합 식사 간격을 일관되게 계산하는 공유 집계 엔진을 구축합니다. 이 엔진을 기반으로 v1 필수 통계 5종(KPI 카드, 24시간 일과 블록 차트, 일별 수면 추이, 일별 분유량·식사 횟수 추이, 일별 기저귀 추이)과 데스크톱 우측 보조 컬럼 요약 미리보기, 그리고 `Subject` 월령·기간 요약이 포함된 구조화 마크다운 AI 클립보드 복사를 제공합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want sleep intervals crossing midnight (`00:00`) split accurately across each calendar day while excluding `Active Timer`s and soft-deleted `Entry` items, so that daily totals are never inflated or skewed.
2. As a `Member`, I want a statistics view with `7일(기본)` / `14일` / `30일` presets, `< >` date navigation, and explicit `YYYY-MM-DD` / `MM/DD` labels, showing KPI cards, 24-hour routine block chart, daily sleep trend, daily formula/meal trend, and daily diaper trend, so that I can spot pattern changes easily.
3. As a desktop `Member`, I want the right secondary column to display today's summary KPI, a 24-hour routine block preview, and a quick AI copy trigger, so that key context sits beside the timeline.
4. As a `Member`, I want to copy a structured Markdown summary to the clipboard for a preset (`오늘`, `최근 24시간` default, `최근 3일`, `최근 7일`) or custom date range (`시작일 ~ 종료일`), including `Subject` age from `birth_date`, period totals, and chronological `Entry` bullets with `memo`—without `Active Timer`s, author `display_name`, or prompt templates—so that I can paste clean context directly into external AI apps.

## Implementation Decisions (구현 결정사항)

- **참조 용어**: 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 엄격히 준수합니다 (`Subject`, `Tracker`, `Activity Type`, `Entry`, `Active Timer`, `Member`).
- **공유 집계 엔진 불변식**:
  - 모든 통계 및 AI 복사는 `deleted_at IS NULL`이고 `ended_at IS NOT NULL`(시점형은 `started_at` 기준, `Active Timer` 제외)인 `Entry`만 집계합니다.
  - **자정(`00:00`) 구간 분할**: 예컨대 `21:30 ~ 익일 06:30` 수면은 당일 `2시간 30분`, 익일 `6시간 30분`으로 분할 합산합니다.
  - **밤잠 입면·기상 시각 평균**: `night`로 태깅된 수면 `Entry`의 실제 시작·종료 시각 기준으로 집계하며, 자정 이후 입면(예: `00:30`)이 전날 저녁(예: `23:30`)과 평균 낼 때 낮 시간으로 왜곡되지 않도록 원형 평균 또는 24시+ 보정을 적용합니다.
  - **통합 식사 간격**: `분유` + `모유수유` + `이유식` 통합 그룹의 연속 시작 시각 간격 평균으로 계산합니다.
- **v1 통계 5종 및 날짜 표기**:
  - 조회 기간: `7일(기본)` / `14일` / `30일` 프리셋 + `< >` 기간 이동.
  - 날짜 레이블은 `"오늘/어제/내일"` 같은 상대 표현 대신 `YYYY-MM-DD` 및 `MM/DD` 명시적 날짜를 사용합니다.
  - 5종 구성: (1) 핵심 요약 KPI 카드(일 평균 총 수면시간, 평균 밤잠 입면·기상 시각, 평균 식사 간격, 일 평균 분유량), (2) 24시간 일과 블록 차트(최근 7일/14일 수면·수유 리듬), (3) 일별 총 수면시간 추이(낮잠/밤잠 누적 막대), (4) 일별 총 분유량(`ml`) 및 수유·식사 횟수 추이, (5) 일별 기저귀(`소변`/`대변`/`혼합`) 횟수 추이.
  - 데스크톱 우측 보조 컬럼에 오늘 요약 KPI·24시간 일과 블록 미리보기·AI 복사 진입점을 연결합니다.
- **AI 상담용 클립보드 복사 포맷 (v1 기획 06번 확정 예시)**:
  - 기간 선택: `오늘`, `최근 24시간`(기본값), `최근 3일`, `최근 7일`, 직접 날짜 범위(`시작일 ~ 종료일`).
  - `Subject`의 `birth_date`로 생후 일수/월령을 자동 계산해 헤더에 포함합니다(`birth_date` 미입력 시 생략).
  - `Active Timer`, 작성자 호칭(`display_name`), 하단 AI 질문 템플릿 문구는 반드시 제외합니다.
  - 출력 형식 기준 예시 (출처: `.backlog/done/family-time-v1-plan/issues/06-daily-ai-copy-format-and-statistics-spec.md`):
    ```markdown
    # 장현 육아 일과 (생후 120일 / 4개월)
    기간: 2026-12-16 11:00 ~ 2026-12-17 11:00

    ## 요약
    - 총 분유량: 780ml (5회) | 모유수유: 1회 (15분) | 이유식: 1회
    - 총 수면시간: 13시간 20분 (밤잠 9시간 40분 / 낮잠 3시간 40분)
    - 기저귀: 총 6회 (소변 4, 대변 1, 혼합 1)

    ## 2026-12-16
    - 14:10 ~ 15:30 수면 (낮잠, 1시간 20분) — 잘 잤음
    - 16:00 분유 160ml
    ```

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 자정 분할·원형 평균·통합 식사 간격 수치 정확성, 제외 조건(`Active Timer`/Soft Delete), 마크다운 출력 포맷 및 차트/복사 UI 상호작용을 외부 관찰 동작으로 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI Statistics & AI Export API boundary (TestClient + ':memory:' SQLite)`: Catches midnight interval splitting math, circular/24h+ night bedtime averaging, unified meal interval calculation, Active Timer & soft-deleted exclusion, `Subject` age calculation, and exact Markdown structure / Misses chart canvas/SVG visual aesthetics.
  - `Frontend Stats Tab & AI Copy UI boundary (Vitest + React Testing Library with mocked API & clipboard)`: Catches 7/14/30d & `< >` navigation, 5 chart/KPI view rendering, desktop right-column preview, AI copy preset/custom-range selection, and clipboard write + feedback / Misses real browser clipboard permissions.
- **참고 패턴**: `v1-01`~`v1-02`에서 확립된 `:memory:` SQLite Alembic 픽스처 및 Vitest + RTL 패턴을 사용합니다.

## Out of Scope (범위 제외 사항)

- 앱 내 LLM API 직접 호출 및 자동 요약/질문 생성
- 자정(`00:00`) 외 커스텀 일과 시작 시각 설정
- 식단·운동 등 육아 외 `Category` 통계 차트

## Further Notes (기타 참고사항)

- **선행 Feature**: `v1-02-babycare-logging-timers` 완료 후 실행해야 합니다.
