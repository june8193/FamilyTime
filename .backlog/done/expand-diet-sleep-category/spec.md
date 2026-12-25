# Spec: 식단 트래커 카테고리 식단/수면 확대

## Problem Statement (문제 정의)

기존 `diet` `Category`는 식사·간식·음주만 기본 제공하여, 성인 건강 관리에서 식단과 밀접하게 연관된 수면 패턴을 동일한 `Tracker` 안에서 함께 기록·요약·분석하고 AI 상담에 활용하기 어렵다. `Member`가 수면을 별도 `Tracker`에 분리 기록하면 하루 일과 흐름, 통계 추이, AI 복사 컨텍스트가 단절된다.

## Solution (해결 방안)

내부 `Category` 코드 `diet`는 그대로 유지하여 기존 `Tracker`, DB 데이터, HTTP API, MCP 도구의 호환성을 완벽히 보존하면서 UI 표시명과 도메인 용어를 **식단/수면**으로 확대한다. 육아(`babycare`) `Category`와 동일한 사전 정의 `sleep` `Activity Type` 스펙 및 자정(`00:00`) 기준 분할 집계를 재사용하여 수면 기록, 홈 오늘 요약, 통계 대시보드, AI 복사를 엔드투엔드로 통합한다.

## User Stories (사용자 스토리)

1. As a Member, I want to see the `diet` `Category` labeled as `식단/수면` across category selectors, badges, and glossary documentation while keeping existing `Tracker` data intact, so that the category clearly reflects both diet and sleep tracking without breaking compatibility.
2. As a Member, I want to log `수면` (`밤잠`/`낮잠`) in a `diet` `Tracker` using either an `Active Timer` (start/stop) or direct time entry with auto-suggested sleep type, so that I can track sleep with the same effortless UX as `babycare`.
3. As a Member, I want `diet` `Tracker` instances to default to an adult-friendly night sleep window (`21:00`~`06:00`) and allow editing or restoring that default in Tracker Settings, so that sleep type auto-suggestions match adult sleep habits without affecting `babycare` (`18:00`~`05:00`).
4. As a Member, I want to see today's completed sleep duration alongside today's meals/snacks and this week's alcohol days on both the home top summary bar and the desktop right summary card, so that I can grasp today's core diet and sleep status at a glance.
5. As a Member, I want to inspect sleep on the `diet` stats dashboard via calendar indicators and selected-day entries, an average sleep KPI card (with average bedtime and waketime), and a daily night/nap sleep bar chart, so that I can analyze sleep trends together with diet and alcohol patterns.
6. As a Member, I want AI copy (HTTP API and MCP) for `diet` `Tracker` instances to export a `식단/수면 일지` including total/night/nap sleep summary, midnight-split completed sleep segments interleaved chronologically with meals/snacks/alcohol, and ongoing sleep `Active Timer` records, so that AI consultations receive complete, accurate real-time context.

## Implementation Decisions (구현 결정사항)

- **내부 코드 유지 및 UI 용어 전환**:
  - 내부 `Category` 코드 값은 `diet`로 유지하고, UI 표시명·배지·선택기와 `GLOSSARY.md` 도메인 설명을 `식단/수면`으로 통일한다.
- **사전 정의 `sleep` `Activity Type` 재사용**:
  - `diet` `Category`에 built-in `sleep` `Activity Type`(`code = "sleep"`, `name = "수면"`, `supports_timer = true`, 필수 선택 필드 `sleep_type`: `낮잠` / `밤잠`)을 마이그레이션으로 시드한다.
  - 스펙은 `babycare`의 `sleep` 스펙을 그대로 재사용하여 분기하지 않는다. 추가 속성이 필요한 경우 기존 커스텀 필드 스키마 확장 기능을 그대로 활용한다.
- **밤잠 기준 시간대 정책**:
  - `diet` `Tracker`의 밤잠 기준 시간대 기본값은 `21:00`~`06:00`으로 설정한다(신규 `diet` `Tracker` 생성 시, 기존에 `18:00`~`05:00` 기본값을 수정하지 않고 유지 중인 `diet` `Tracker` 마이그레이션 시, 트래커 설정의 '기본값 복원' 동작 시).
  - `babycare` `Tracker`의 기본값(`18:00`~`05:00`)과 사용자가 이미 변경한 기존 `diet` `Tracker`의 밤잠 기준 시간대는 변경하지 않는다.
  - 트래커 설정 UI는 `sleep` `Activity Type`을 보유한 `diet` `Tracker`에도 밤잠 기준 시간대 편집 섹션을 노출한다.
- **자정(`00:00`) 기준 분할 집계 불변식**:
  - 완료된 수면 `Entry` 및 진행 중인 수면 `Active Timer`의 일자 귀속은 `babycare`와 동일하게 로컬 자정(`00:00`) 기준으로 분할한다.
  - 홈 오늘 요약, 통계 API/대시보드, AI 복사 모두 동일한 자정 분할 규칙을 공유하여 기간 합계와 타임라인이 일치하도록 보장한다.
- **홈 오늘 요약 UI 및 복사 버튼 계약**:
  - 홈 상단 요약 바와 데스크톱 우측 요약 카드 모두 3타일 구성(`오늘 식사·간식`, `오늘 수면`, `이번 주 음주`)을 사용하며, 칼로리 기록이 있는 경우 기존과 동일하게 보조 표시한다.
  - 우측 요약 카드의 AI 복사 버튼 라벨은 `AI 식단/수면 복사`로 갱신한다.
- **통계 API 및 대시보드 계약 (`diet`)**:
  - 통계 일별 항목에 자정 분할된 밤잠·낮잠 분(`night_sleep_minutes`, `nap_sleep_minutes`) 및 수면 구간(`sleep_segments` 또는 수면 내역)을 추가한다.
  - 통계 KPI에 기간 총 수면시간(밤잠/낮잠), 일평균 수면시간, 평균 밤잠 취침 시각, 평균 밤잠 기상 시각을 추가한다.
  - 캘린더 패널은 수면 기록이 있는 날짜에 인디고 인디케이터 점을 표시하고, 범례(`식사`, `음주`, `수면`)와 제목(`식단/수면 캘린더`)을 갱신하며, 선택 날짜 내역에 수면 항목(밤잠/낮잠, 시작~종료 시각, 소요 시간)을 표시한다.
  - KPI 스트립에 `일평균 수면` 카드(보조: 평균 취침·기상 시각 또는 밤잠/낮잠 요약)를 추가하고, `일별 수면시간 추이` 밤잠/낮잠 누적 바 차트를 렌더링한다.
- **AI 복사 계약 (HTTP API 및 MCP 공통)**:
  - 문서 제목은 `# {tracker_name} 식단/수면 일지`, 기록이 없을 때 문구는 `- 기록된 식단·수면 내역이 없습니다.`로 통일한다.
  - `## 요약`에는 완료된 수면 기준 `- 총 수면시간: ... (밤잠 ... / 낮잠 ...)` 줄을 추가하고, 진행 중인 `Active Timer`는 완료 합계를 오염시키지 않도록 별도 `진행 중` 줄로 표시한다.
  - 일별 타임라인에서는 자정 분할된 완료 수면 구간과 진행 중 수면(`HH:MM ~ 진행 중`, 자정 걸침 분할 포함)을 식사·간식·음주 항목과 시간순으로 통합 출력한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 마이그레이션 후 데이터 계약, HTTP/MCP 응답 스키마·마크다운, 사용자 관점의 UI 렌더링 및 인터랙션을 검증한다.
- **사전 합의된 테스트 심(Pre-agreed Seams)**:
  1. **Backend HTTP API (`FastAPI TestClient` + 격리 SQLite + Alembic 마이그레이션)**:
     - Catches: 마이그레이션 시드 누락, `diet` 트래커 기본 밤잠 시간대(`21:00`~`06:00`) 및 설정 변경 회귀, `sleep` `Entry` 생성·타이머·자정 분할 통계 및 AI 복사 포맷 오류, `babycare` 회귀.
     - Misses: 브라우저 반응형 레이아웃, DOM 인터랙션, 클라이언트 실시간 타이머 렌더링.
  2. **Backend MCP 도구 인터페이스 (`get_tracker_detail`, `get_tracker_stats`, `get_tracker_ai_copy`)**:
     - Catches: HTTP API와 MCP 응답 스키마·수면 집계·AI 복사 마크다운 불일치.
     - Misses: 실제 외부 MCP 클라이언트 전송 계층.
  3. **Frontend 컴포넌트·스토어 통합 테스트 (`Vitest + React Testing Library + InMemoryTrackerTransport`)**:
     - Catches: `식단/수면` 라벨 전환 누락, 트래커 설정 밤잠 시간대 노출/기본값 복원 오류, 홈 3타일 요약 계산 및 진행 중 수면 타이머 연동 오류, 통계 캘린더/KPI/일별 수면 차트 렌더링 오류.
     - Misses: 실제 네트워크 직렬화·SQLite 쿼리 및 모바일 실기기 픽셀 정렬.
- **참고할 기존 테스트 패턴(Prior art)**: 기존 `diet` 및 `babycare` 백엔드 통계/AI 복사/마이그레이션/MCP 테스트와 프론트엔드 홈 요약/통계/트래커 설정/카테고리 격리 테스트 패턴을 따른다.

## Out of Scope (범위 제외 사항)

- 내부 `Category` 코드(`diet`) 리네이밍 또는 별도 `sleep` `Category` 신설
- 성인 수면 전용 built-in 추가 필드(수면의 질, 피로도 등) 도입
- 기상일 기준 수면 귀속 집계 모드
- 24시간 수면·일과 블록 차트
- `diet` `Category`용 경과 시간 배너(`ElapsedSummaryBanner`) 및 루틴 규칙 도입
- 외부 플러그인 저장소(`jun-agy-plugins` 내 `jun-diet-report` 등) 수정

## Further Notes (기타 참고사항)

- 기존 `diet` `Tracker`의 식사·간식·음주 기록, 커스텀 `Activity Type`, `babycare`·`workout`·`general` `Category`의 동작에 회귀가 없어야 한다.
- `Tracker` 생성 및 마이그레이션 시 기존 사용자의 커스텀 밤잠 기준 시간대는 덮어쓰지 않고 보존한다.
