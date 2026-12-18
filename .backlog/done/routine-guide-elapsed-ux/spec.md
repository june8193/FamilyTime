# Spec: 일과 가이드 경과 기준 표기 및 규칙 시간+분 입력 개선

## Problem Statement (문제 정의)

메인 기록 화면의 **일과 가이드** 카드 우측에 `**분 경과`(예: `2시간 15분 경과`)만 표시되어, 가족 구성원(`Member`)이 해당 시간이 **어떤 `Activity Type`의 시작 또는 종료 시점으로부터 경과한 것인지** 즉시 파악하기 어렵습니다. 특히 규칙 이름에 기준 활동이 직접 드러나지 않거나(예: `낮잠 깨시 도달`, `수유텀 도달`) 여러 `Activity Type`(분유·모유수유·이유식)을 묶은 규칙일수록 혼동이 커집니다.

또한 `Tracker` 설정의 일과 규칙 생성·편집 모달에서는 경과 시간 기반 규칙의 최소·최대 경과를 `180`, `240`처럼 총 분 단위 정수로만 입력해야 해, `Member`가 시간 단위를 매번 암산해 입력해야 하는 불편함이 있습니다.

## Solution (해결 방안)

1. **안 A(기준 보조줄) 일관 적용**: 인터랙티브 프로토타입(`routine-guide-ui-prototype.html`)에서 확정된 **안 A** 레이아웃을 도입하여, 일과 가이드 활성 카드(`권장`·`초과`·`제한`), `다음 권장` 펼침 목록, 그리고 `Tracker` 설정 규칙 미리보기 카드에 기준 `Activity Type`·기준 시점(`시작`/`종료`, 시점형 `Entry`는 생략)·기준 시각(`HH:MM` / `어제 HH:MM` / `M/D HH:MM`)을 보조줄로 표시합니다.
2. **규칙 설정/편집 모달 시간+분 입력**: 기존 백엔드 API(`min_minutes`, `max_minutes`) 계약은 유지한 채, 프론트엔드 모달의 `최소 경과`·`최대 경과(선택)` 입력을 각각 숫자 입력 2칸(`[시간] 시간 [분] 분`)으로 개편합니다.

## User Stories (사용자 스토리)

1. As a `Member` (`Owner`, `Editor`, `Viewer`), I want elapsed-time routine guide cards (`권장`, `초과`, `제한`) to show a subtitle indicating which `Activity Type` and timestamp (`시작`/`종료` when applicable) the elapsed time is measured from, so that I immediately understand what triggered the guidance without guessing.
2. As a `Member`, I want point-in-time `Entry` logs (e.g., formula, diaper) to omit redundant `시작`/`종료` labels while interval `Entry` logs (e.g., sleep) explicitly show `시작` or `종료`, and previous-day timestamps to show `어제 HH:MM` (or `M/D HH:MM`), so that morning routine cards remain unambiguous and easy to scan.
3. As a `Member`, I want the expanded `다음 권장` list to display the same reference subtitle alongside the remaining duration, so that upcoming guidance is just as transparent as active cards.
4. As an `Owner` or `Editor`, I want to enter minimum and optional maximum elapsed durations as separate `시간` and `분` numeric fields in the routine rule modal, so that I do not have to mentally convert hours into total minutes.
5. As an `Owner` or `Editor`, I want the live preview card inside the routine rule modal to reflect the same reference subtitle layout as the main guide card, so that I can verify how the rule will appear before saving.

## Implementation Decisions (구현 결정사항)

- **도메인 용어**: [`GLOSSARY.md`](../../GLOSSARY.md) 어휘(`Member`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`)를 준수합니다.
- **평가 결과 확장 계약 (프로토타입 `routine-guide-ui-prototype.html` 확정)**:
  ```ts
  type EvaluatedRoutineReferenceAnchor = 'start' | 'end' | 'point'

  interface EvaluatedRoutineRule {
    // 기존 필드 유지 (rule, status, targetActivityTypeIds, elapsedMinutes, referenceTimeMs, nextAtMs, maxAtMs)
    referenceActivityName: string | null
    referenceAnchor: EvaluatedRoutineReferenceAnchor | null
  }
  ```
  - 경과 시간 기반(`elapsed_interval`) 규칙이 유효한 기준 `Entry`를 찾았을 때, 해당 `Entry`의 `Activity Type` 이름을 `referenceActivityName`으로 설정합니다.
  - `ended_at !== null`인 구간 `Entry`일 때만 `anchor === 'start'`이면 `'start'`, `'end_or_start'`이면 `'end'`로 설정하고, `ended_at === null`인 시점형 `Entry`는 `'point'`로 설정합니다.
  - `inactive`이거나 `daily_window` 규칙이면 두 필드는 `null`입니다.
- **기준 보조줄 표기 규칙 (안 A)**:
  - **활성 카드(`권장`·`초과`·`제한`)**: 헤더 우측의 `**분 경과` 표시는 유지하고, 헤더 바로 아래 보조줄에 `기준: {활동명}[ 시작| 종료] ({시각})`을 표시합니다.
  - **시점형 vs 구간형**: `'point'`는 `시작`/`종료`를 생략(`기준: 분유 (07:10)`)하고, `'start'`/`'end'`는 명시(`기준: 수면 종료 (10:30)`, `기준: 수면 시작 (09:00)`)합니다.
  - **로컬 날짜 포맷**: 기준 시각의 로컬 날짜가 현재 시각(`nowMs`)과 같은 날이면 `HH:MM`, 전날이면 `어제 HH:MM`, 2일 이상 전이면 `M/D HH:MM`으로 표기합니다.
  - **고정 시간대(`daily_window`)**: 기준 보조줄을 표시하지 않습니다.
  - **`다음 권장` 펼침 목록**: 펼침 목록 내 경과 시간 기반 항목 하단에 `기준: {활동명}[ 시작| 종료] ({시각}) · {남은 시간} 남음` 보조줄을 표시합니다.
  - **규칙 설정 모달 미리보기**: `elapsed_interval` 선택 시 선택된 첫 번째 기준 `Activity Type`과 기준 시각 설정(`supports_timer`가 true인 활동이면 `시작`/`종료` 반영, false면 생략)을 사용해 `기준: {활동명}[ 시작| 종료] (예시 10:00)` 보조줄을 실시간 표시하며, 기준 활동 미선택 시 안내 문구를 표시합니다.
- **규칙 설정/편집 모달 시간+분 입력 계약**:
  - `최소 경과`와 `최대 경과 (선택)`을 각각 숫자 입력 2칸(`시간`: `0..48`, `분`: `0..59`, `inputMode="numeric"`)으로 구성합니다.
  - 기존 규칙 편집 시 저장된 `min_minutes`/`max_minutes`를 `(Math.floor(m / 60), m % 60)`으로 변환해 프리필합니다(신규 규칙 `min_minutes=180` 기본값은 `3시간 0분`).
  - `최대 경과 (선택)`은 두 칸 모두 비워두면 `null`(미지정)로 처리하고, 한쪽 칸만 입력된 경우 빈 칸은 `0`으로 간주합니다.
  - 제출 시 `hours * 60 + minutes`로 합산해 기존 API 제약(`0 <= 분 <= 59`, `1 <= 최소 경과 <= 2880`, `최소 경과 < 최대 경과 <= 2880`)을 검증한 뒤 기존과 동일한 `min_minutes`/`max_minutes` 페이로드로 전송합니다. 백엔드 DB 스키마 및 API 계약은 변경하지 않습니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 `Member` 관점의 일과 가이드 렌더링, 로컬 날짜·기준 시점 구분 표기, 모달 시간+분 입력 변환 및 유효성 검증, 미리보기 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend App/Tracker Page & Routine Evaluation boundary (Vitest + React Testing Library with mocked HTTP & fake timers)`:
    - Catches: 다중 기준 `Activity Type` 중 최신 `Entry` 식별 및 시점형(`point`)/구간형(`start`·`end`) 라벨 구분, 오늘(`HH:MM`)·전날(`어제 HH:MM`)·2일 이상 전(`M/D HH:MM`) 로컬 날짜 포맷, 활성 카드·`다음 권장` 펼침 목록·규칙 설정 미리보기의 안 A 보조줄 렌더링, 시간+분 입력의 생성·편집 프리필·부분 입력·유효성 에러 및 `min_minutes`/`max_minutes` 페이로드 변환 회귀.
    - Misses: 실기기 모바일(360px)·큰 글씨 모드(`largeTextMode`)에서의 실제 시각적 줄바꿈·터치 감각 및 백엔드 DB 영속성(백엔드 API 스키마 변경 없음).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 프론트엔드 순수 일과 규칙 평가 단위 테스트 및 `App` 레벨 Vitest + RTL HTTP 목/fake timer 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- `초과` 카드에 권장 최대치 대비 초과량(`+30분`) 병기
- 백엔드 `routine_rules` 테이블 스키마 또는 REST API 변경
- 일과 가이드 카드 클릭 시 `Entry` 바로 기록 또는 `Active Timer` 시작 액션
- 상단 경과 요약 배너(`ElapsedSummaryBanner`) 문구 및 레이아웃 변경

## Further Notes (기타 참고사항)

- 360px 모바일 폭과 큰 글씨 모드(`largeTextMode`)에서도 카드 제목·우측 경과 시간·기준 보조줄이 깨지거나 겹치지 않도록 하고, `tabular-nums`로 시각·경과 시간 숫자의 정렬 안정성을 유지합니다.
