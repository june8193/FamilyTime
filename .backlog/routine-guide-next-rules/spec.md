# Spec: 일과 가이드 다음 규칙 개편 (상시 표시·제한 규칙 포함)

## Problem Statement (문제 정의)

현재 메인 기록 화면의 일과 가이드 영역에는 다음과 같은 사용성 문제가 있습니다:

1. **명칭 및 제한 규칙 누락**: 접기/펼치기 요약 바의 라벨이 `다음 권장`으로 되어 있어 권장 규칙만 다루는 것처럼 보이며, 실제로도 제한(`restricted`) 규칙의 예정 도래를 미리 파악할 수 없습니다.
2. **활성 카드 표시 시 숨김**: 활성 카드(`권장`·`초과`·`제한`)가 1개라도 표시되면 `다음 권장` 바가 화면에서 사라져, `Member`가 지금 당장 해야 할 일과 함께 곧 다가올 다음 일과 규칙을 미리 확인할 수 없습니다.
3. **도래 전 제한·매일 시간대 규칙 미표기**: 경과 시간 기반(`elapsed_interval`) 제한 규칙과 매일 시간대 기반(`daily_window`) 권장·제한 규칙이 도래 전에 `inactive`로 평가되어, 다가오는 제한 시점(예: 식사 전 간식 제한, 저녁 간식 제한)이나 다음 권장 시간대를 사전에 예측하기 어렵습니다.

## Solution (해결 방안)

1. **명칭 통일 및 상시 표시**: `다음 권장` 라벨을 `다음 규칙`으로 변경하고, 예정(`upcoming`) 상태의 규칙이 1개 이상 존재하면 활성 카드(`권장`·`초과`·`제한`)가 표시 중일 때도 **활성 카드 아래에 `다음 규칙` 바를 항상 함께 표시**합니다(`upcoming` 규칙이 0개이면 숨김).
2. **제한 규칙 및 매일 시간대 규칙의 `upcoming` 평가**:
   - 경과 시간 기반(`elapsed_interval`) 규칙에서 `min_minutes` 도달 전(`elapsedMinutes < min_minutes`)일 때 `recommended`뿐 아니라 `restricted` 규칙도 `upcoming`으로 평가합니다.
   - 매일 시간대 기반(`daily_window`) 규칙에서 현재 시각이 지정 시간대 밖일 때 `recommended`·`restricted` 모두 `upcoming`으로 평가하고, 다음 `daily_start` 도래 시각(`nextAtMs`)을 계산합니다.
3. **유형 배지 및 내일 예정·매일 시간대 보조줄 표기**:
   - `다음 규칙` 접힌 요약 바와 펼침 목록 항목 모두에 작은 `권장` / `제한` 배지를 함께 표시합니다.
   - `nextAtMs`가 다음 날이면 `내일 HH:MM 예정`(2일 이상 뒤면 `M/D HH:MM 예정`)으로 표기하고, `daily_window` 항목의 펼침 보조줄에는 `매일 {daily_start} ~ {daily_end} · {남은 시간} 남음`을 표시합니다.

## User Stories (사용자 스토리)

1. As a `Member` (`Owner`, `Editor`, `Viewer`), I want the collapsible `다음 규칙` bar to remain visible below active routine cards whenever at least one upcoming rule exists, so that I can plan upcoming care routines even while an active, overdue, or restricted card is shown.
2. As a `Member`, I want upcoming elapsed-time restricted rules (e.g., 식사 전 간식 제한) to appear in `다음 규칙` before their `min_minutes` threshold is reached, so that I can anticipate when a restriction will begin.
3. As a `Member`, I want upcoming `daily_window` rules (both `recommended` and `restricted`, e.g., 저녁 간식 제한) to appear in `다음 규칙` with their next start time (`HH:MM 예정` today or `내일 HH:MM 예정` tomorrow) and expanded subtitle `매일 HH:MM ~ HH:MM · N남음`, so that daily scheduled rules are just as predictable as interval-based rules.
4. As a `Member`, I want small `권장` / `제한` badges displayed in both the collapsed `다음 규칙` summary bar and the expanded list items, so that I can immediately tell whether an upcoming rule is a recommendation or a restriction.

## Implementation Decisions (구현 결정사항)

- **도메인 용어**: `GLOSSARY.md` 어휘(`Member`, `Tracker`, `Activity Type`, `Entry`, `Active Timer`)를 준수합니다.
- **일과 규칙 평가 상태 전이 계약 (프로토타입 `routine-guide-next-rules-prototype.html` 확정)**:
  - **경과 시간 기반(`elapsed_interval`)**:
    - `elapsedMinutes < min_minutes`일 때 `intent === 'recommended'`와 `intent === 'restricted'` 모두 `'upcoming'`으로 평가하며 `nextAtMs = refMs + min_minutes * 60_000`으로 설정합니다.
    - `elapsedMinutes > max_minutes`일 때는 기존과 동일하게 `recommended`는 `'overdue'`, `restricted`는 `'inactive'`로 평가합니다.
    - 비활성 규칙(`!is_enabled`), 대상 `Active Timer` 실행 중, `active_window` 밖, 또는 기준 `Entry` 없음은 기존과 동일하게 `'inactive'`입니다.
  - **매일 시간대 기반(`daily_window`)**:
    - `daily_start`와 `daily_end`가 유효한 `HH:MM`이고 `daily_start !== daily_end`이며, 현재 로컬 시각이 `[daily_start, daily_end)` 밖일 때 `recommended`·`restricted` 모두 `'upcoming'`으로 평가합니다.
    - 다음 도래 시각 `nextAtMs`는 현재 로컬 시각이 `daily_start` 이전이면 오늘의 `daily_start`, `daily_start` 이상이면 내일의 `daily_start`로 계산합니다(당일 구간 및 자정 넘김 구간 모두 동일 규칙 적용).
    - 유효하지 않거나 시작·종료가 같은 시간대, 고아 대상 `Activity Type`, 비활성 규칙, 대상 `Active Timer` 실행 중은 `'inactive'`입니다.
  - **빠른 기록 버튼 배지 맵(`buildQuickActionStatusMap`)**: 기존과 동일하게 `'upcoming'`과 `'inactive'`를 무시하고 `restricted > overdue > active` 우선순위만 반영합니다.
- **일과 가이드 UI 레이아웃 및 포맷 계약**:
  - **라벨 변경**: `다음 권장`을 `다음 규칙`으로 변경합니다.
  - **상시 표시 조건**: `upcomingRules.length > 0`이면 `triggeredRules` 존재 여부와 무관하게 `다음 규칙` 접기/펼치기 바를 활성 카드 아래에 렌더링합니다. `upcomingRules.length === 0`이면 `다음 규칙` 바를 숨깁니다.
  - **정렬**: `upcomingRules`는 `nextAtMs` 오름차순으로 정렬합니다.
  - **권장/제한 배지**: 접힌 1줄 요약 바(`soonestUpcoming`)와 펼침 목록의 모든 항목에 기존 `권장`/`제한` 시각 팔레트를 따르는 작은 `권장` 또는 `제한` 배지를 규칙명 옆에 표시합니다.
  - **예정 시각 포맷**: `nextAtMs`의 로컬 날짜가 현재 시각(`nowMs`)과 같은 날이면 `HH:MM 예정`, 다음 날이면 `내일 HH:MM 예정`, 2일 이상 뒤면 `M/D HH:MM 예정`으로 표기합니다.
  - **펼침 목록 보조줄**:
    - `elapsed_interval` 항목: 기존과 동일하게 `기준: {활동명}[ 시작| 종료] ({시각}) · {남은 시간} 남음`을 표시합니다.
    - `daily_window` 항목: `매일 {daily_start} ~ {daily_end} · {남은 시간} 남음`을 표시합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 `Member` 관점의 일과 규칙 상태 전이, `다음 규칙` 상시 표시 및 배지·날짜·보조줄 렌더링, 빠른 기록 버튼 배지 비회귀를 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend App/Tracker Page & Routine Evaluation boundary (Vitest + React Testing Library with mocked HTTP & fake timers)`:
    - Catches: `elapsed_interval` 제한 규칙의 `upcoming` 전이, `daily_window` 다음 도래 시각 계산(당일 시작 전, 당일 종료 후 내일 넘김, 자정 넘김 구간, 유효하지 않거나 같은 시각 `inactive`), `다음 규칙` 라벨 및 활성 카드와 동시 렌더링, 접힌 요약 바·펼침 목록의 `권장`/`제한` 배지 표시, `내일 HH:MM 예정` 포맷, `매일 HH:MM ~ HH:MM · {남은 시간} 남음` 보조줄, 빠른 기록 버튼 배지의 `upcoming` 무시 비회귀.
    - Misses: 실기기 모바일(360px) 줄바꿈 심미성 및 큰 글씨 모드(`largeTextMode`)에서의 실제 터치 간격.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 기존 프론트엔드 순수 일과 규칙 평가 단위 테스트 및 `App` 레벨 Vitest + RTL HTTP 목/fake timer 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- `upcomingRules.length === 0`일 때 빈 상태(`예정된 규칙 없음` 등) 플레이스홀더 표시
- `active_window` 밖에 있는 `elapsed_interval` 규칙을 `upcoming`으로 표시
- 백엔드 `routine_rules` 스키마 또는 REST API 변경
- `다음 규칙` 항목 클릭 시 `Entry` 생성 또는 `Active Timer` 시작 액션

## Further Notes (기타 참고사항)

- 360px 모바일 폭과 큰 글씨 모드(`largeTextMode`)에서도 `다음 규칙` 배지·`권장`/`제한` 배지·규칙명·예정 시각(`내일 HH:MM 예정`)이 겹치거나 잘리지 않고 `tabular-nums` 정렬을 유지해야 합니다.
