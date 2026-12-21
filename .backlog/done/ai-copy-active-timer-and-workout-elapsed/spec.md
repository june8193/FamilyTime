# Spec: AI 복사 진행 중 타이머 포함 및 운동 트래커 마지막 세트 경과 시간 표시

## Problem Statement (문제 정의)

1. `babycare` 등 트래커에서 AI 복사를 실행할 때 현재 진행 중인 `Active Timer`(예: 진행 중인 수면 `Entry`)가 완료된 `Entry` 조회에서 제외되어 복사 결과에 누락된다. 이로 인해 Member가 AI에게 현재 육아 상황을 상담할 때 지금 자고 있는 수면 정보가 빠지는 문제가 발생한다.
2. `workout` 카테고리 트래커의 '오늘의 운동' 화면에서 마지막 세트 또는 기록 후 몇 분이 지났는지 바로 확인할 수 없다. 이로 인해 운동 중 세트 간 휴식 시간이나 직전 종목 기록 시점을 직관적으로 파악하기 어렵다.

## Solution (해결 방안)

1. AI 복사 생성 시 모든 `Category`(`babycare`, `workout`, `diet`, `general`)의 진행 중인 `Active Timer`를 요청 기간과 겹치는 조건으로 함께 조회하여 `## 요약` 섹션(완료 합계 유지 + `진행 중` 별도 줄)과 일별 타임라인(`HH:MM ~ 진행 중`)에 반영한다.
2. `workout` 카테고리 트래커의 '오늘의 운동' 영역에서 오늘 기록이 있는 각 활성 루틴 카드 헤더(`마지막 세트 N분 전`)와 각 운동 항목 행(`N분 전`)에 1분 단위 경과 시간 배지를 실시간으로 표시한다.

## User Stories (사용자 스토리)

1. As a Member, I want ongoing `Active Timer` records (such as sleep in progress) to be included in AI copy across all tracker categories, so that AI consultations reflect the current real-time state.
2. As a Member, I want the `## 요약` section in AI copy to keep existing totals based on completed `Entry` records while listing ongoing `Active Timer` items on separate `진행 중` lines, so that daily statistics remain consistent with the stats dashboard.
3. As a Member, I want ongoing `Active Timer` items in the AI copy daily timeline to appear chronologically as `HH:MM ~ 진행 중` with elapsed duration (and split across midnight for overnight sleep), so that the timeline is accurate across day boundaries and `today` presets.
4. As a Member, I want past `custom` date ranges that do not overlap with an ongoing `Active Timer` to omit the ongoing timer, so that historical exports are not polluted by current activity.
5. As a Member, I want the MCP `get_tracker_ai_copy` tool to return the same `Active Timer`-aware Markdown as the HTTP AI copy endpoint, so that external AI integrations receive identical context.
6. As a Member, I want each active workout routine card header and each workout item row in '오늘의 운동' to show how many minutes have passed since the last set today (`마지막 세트 N분 전` / `N분 전` in 1-minute precision, or `진행 중` when a timer is running), so that I can gauge rest time during a workout.
7. As a Member, I want elapsed badges in '오늘의 운동' to appear only when there is a record today (for both regular and benchmark routines) and update immediately after logging as well as every 60 seconds, so that unstarted routines stay clean and rest times stay current.

## Implementation Decisions (구현 결정사항)

- **AI 복사 진행 중 `Active Timer` 포함 (백엔드 & MCP 공통)**
  - 기존 통계 대시보드 서비스는 완료된 `Entry`만 집계하는 계약을 그대로 유지하고, AI 복사 생성 파이프라인에서만 조회 기간(`[window_start, window_end)`)과 겹치는 `Active Timer`(`ended_at IS NULL`, `deleted_at IS NULL`)를 함께 조회한다.
  - `Active Timer`의 유효 종료 경계는 요청 기준 시각(`now`)과 조회 종료 시각(`window_end`)을 기준으로 클램핑하며, 과거 `custom` 기간처럼 `Active Timer`의 시작 시각 이후와 겹치지 않는 경우 제외한다.
  - `## 요약` 섹션의 기존 수치 합계(총 수면시간, 총 분유량, 총 기록 건수 등)는 완료된 `Entry` 기준으로만 산출하고, 진행 중인 `Active Timer`가 존재할 때만 요약 하단에 별도 `진행 중` 줄(예: `- 진행 중: 수면 (밤잠, 21:30~, 1시간 1분 경과)`)을 추가한다.
  - 일별 타임라인에서는 진행 중인 `Active Timer`를 `HH:MM ~ 진행 중` 형식과 경과 시간으로 시간순 정렬해 출력한다. 자정을 넘겨 진행 중인 수면(`sleep`)은 완료된 수면과 동일하게 자정(`00:00`) 기준으로 분할하여 전날 구간(`HH:MM ~ 24:00`)과 당일 구간(`00:00 ~ 진행 중`)으로 표현한다.
  - MCP `get_tracker_ai_copy` 도구는 동일한 AI 복사 생성 서비스를 호출하므로 HTTP API와 동일한 결과를 반환한다.

- **운동 트래커 마지막 세트 경과 시간 표시 (프론트엔드)**
  - `workout` 카테고리의 '오늘의 운동' 프로젝션에서 오늘 기록된 각 `Activity Type`별 최신 `Entry` 기준 시각(`ended_at ?? started_at`)과 해당 `Activity Type`의 `Active Timer` 진행 여부를 계산하고, 이를 바탕으로 각 활성 루틴 카드(일반 루틴 및 기록 측정 루틴 공통)의 루틴 단위 최신 기준 시각을 함께 산출한다.
  - 각 활성 루틴 카드 헤더에는 해당 루틴에 포함된 `Activity Type` 중 오늘 가장 최근 기록 기준으로 `마지막 세트 N분 전`(1분 미만은 `방금 전`, 진행 중 타이머가 있으면 `진행 중`) 배지를 표시한다.
  - 각 운동 항목 행에는 해당 `Activity Type`의 오늘 가장 최근 기록 기준으로 `N분 전`(1분 미만은 `방금 전`, 진행 중 타이머가 있으면 `진행 중`) 배지를 표시한다.
  - 경과 시간 포맷은 기존 앱의 1분 단위 상대 시간 형식(`방금 전`, `1분 전`, `2분 전` ...)을 재사용하며, 화면이 열려 있는 동안 60초 주기로 자동 갱신되고, 빠른 기록(`⚡`)이나 모달 기록 직후 즉시 갱신된다.
  - 오늘 기록이 없는 루틴 카드 헤더 및 운동 항목 행에는 경과 시간 배지를 표시하지 않는다(어제 이전 과거 기록을 경과 배지로 노출하지 않음).

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항(내부 헬퍼 함수나 CSS 클래스)이 아닌 사용자 관점의 외부 관찰 동작(HTTP/MCP 응답 마크다운과 화면에 렌더링되는 텍스트 및 실시간 갱신)을 검증한다.
- **사전 합의된 테스트 심(Pre-agreed Testing Seams)**:
  1. **AI 복사 HTTP API & MCP 도구 심 (`GET /api/trackers/{tracker_id}/stats/ai-copy`, `get_tracker_ai_copy`)**
     - Catches: `Active Timer` DB 조회 누락, 완료 기록 요약 합계 오염, 자정 걸침 수면 분할·경과 계산 오류, 과거 커스텀 범위 누수, 카테고리별(`babycare`/`workout`/`diet`/`general`) 마크다운 포맷 오류, MCP 응답 불일치.
     - Misses: 프론트엔드 AI 복사 모달의 클립보드 복사 UX 및 시각적 스타일.
  2. **운동 홈 통합 UI 심 (`TrackerShell` + `InMemoryTrackerTransport` + 가짜 타이머)**
     - Catches: 루틴 카드 헤더·운동 항목 행 경과 배지 누락/오표시, 오늘 미기록 항목의 과거 기록 오노출, 빠른 기록/세트 기록 직후 `방금 전` 즉시 갱신 누락, 60초 경과 시 자동 갱신 누락, 기록 측정 루틴 및 `Active Timer` 진행 중 상태 처리 오류.
     - Misses: 실제 모바일/데스크톱 브라우저에서의 미세한 CSS 줄바꿈 및 시각적 오버플로.
- **참고할 기존 테스트 패턴**:
  - 백엔드 AI 복사 API 및 MCP 테스트(`test_ai_copy_api`, `test_workout_stats_and_ai_copy`, `test_diet_stats_and_ai_copy`, `test_general_stats_and_ai_copy`, `test_mcp_server`).
  - 프론트엔드 운동 홈 통합 테스트(`WorkoutHome.test.tsx`).

## Out of Scope (범위 제외 사항)

- 통계 대시보드(`compute_tracker_stats_for_tracker`) 수치에 `Active Timer` 경과 시간 합산
- `workout` 카테고리에 상단 `ElapsedSummaryBanner` 활성화
- 초 단위 휴식 타이머/카운트다운/알람 기능
- 오늘 기록이 없는 과거 날짜 기준 경과(`1일 전`, `3일 전` 등) 표시

## Further Notes (기타 참고사항)

- `workout` 홈은 기존과 동일하게 상단 `ElapsedSummaryBanner`와 `RoutineGuideSection`을 렌더링하지 않는 계약을 유지한다.
- 타임존(`tz_offset_minutes`, `time_zone`) 및 DST 경계에서도 AI 복사 시간 계산과 자정 분할이 일관되게 동작해야 한다.
