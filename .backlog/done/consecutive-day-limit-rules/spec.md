# Spec: 연속 사용일 제한 일과 규칙(consecutive_days) 및 제한 규칙 공통 확인 경고

## Problem Statement (문제 정의)

스테로이드 연고처럼 일정 기간 연속 사용한 뒤 반드시 휴약 기간을 가져야 하는 돌봄 활동은 기존 일과 규칙(`elapsed_interval`, `daily_window`, `count_interval`)으로 표현할 수 없습니다. 또한 타임라인 기본 조회가 최신 50건 페이지네이션으로 동작하기 때문에, 육아 `Tracker` 기준 며칠 전부터 수주 전까지의 연속 사용 이력을 클라이언트 타임라인 목록만으로는 정확히 판정할 수 없습니다.

아울러 현재 `restricted`(제한) 상태인 일과 규칙은 `일과 가이드` 카드와 퀵 액션 `제한` 배지로 시각적 안내만 제공할 뿐, 제한 상태에서 사용자가 실수로 `Entry`를 기록하거나 `Active Timer`를 시작하려 할 때 사전 확인 절차가 없어 의도치 않은 예외 사용이 발생하기 쉽습니다.

## Solution (해결 방안)

1. 일과 규칙(`RoutineRule`)에 `consecutive_days`(연속 사용일 제한, `intent="restricted"` 전용) 유형을 신설하여, 커스텀 `Activity Type`(및 기존 선택형 세부 필터 `source_activity_filters`)에 대해 최대 연속 사용 일수(`max_consecutive_days`, 1~90일)와 필요 휴약 일수(`rest_days`, 1~90일)를 설정할 수 있게 합니다.
2. 타임라인 페이지네이션 밖의 과거 기록이 누락되지 않도록, 백엔드에서 `consecutive_days` 대상 활동의 장기 이력을 조회해 클라이언트 규칙 평가 컨텍스트와 병합합니다.
3. 모든 `restricted` 상태 일과 규칙(`elapsed_interval`, `daily_window`, `count_interval`, `consecutive_days`)에 공통으로 적용되는 **제한 규칙 확인 경고 모달**을 도입하여, 제한 대상 활동(`select` 세부 필터 일치 포함)을 기록·시작할 때 사용자의 명시적 확인("그래도 기록하기")을 거친 뒤 저장하도록 합니다.

## User Stories (사용자 스토리)

1. As a `Member` (`Owner` or `Editor`), I want to create, edit, reorder, and delete a `consecutive_days` routine rule for a custom `Activity Type` (optionally filtered by `select` detail fields) with `max_consecutive_days` and `rest_days`, so that steroid ointment usage limits can be managed per `Tracker`.
2. As a `Member`, I want `일과 가이드` to display ongoing consecutive usage progress under `다음 규칙` before hitting the limit (e.g., `3/5일차 · 2일 남음`, and `5/5일차 · 내일부터 2일 휴약 예정` on the max day while still allowing same-day logging), so that I know how many days remain without noisy alarms.
3. As a `Member`, I want `일과 가이드` to surface a prominent `제한` card (e.g., `휴약 1/2일차 · M/D부터 사용 가능`) and show a `제한` badge on matching quick-action buttons starting at `00:00` on the day after reaching the consecutive-day limit, so that caregivers immediately see the rest period.
4. As a `Member`, I want the consecutive-day counter to reset immediately if I skip at least 1 day before reaching the limit, and to automatically clear the rest restriction at `00:00` after completing `rest_days` consecutive unused days, so that the rule recovers naturally without manual resets.
5. As a `Member`, I want any accidental usage during the rest period to keep the `restricted` status active and require a fresh `rest_days` consecutive unused days starting the day after that latest usage, so that rest protection is not bypassed prematurely.
6. As a `Member`, I want `consecutive_days` evaluation to remain accurate even when older relevant `Entry` records fall outside the initial 50-item timeline page, so that multi-day and multi-week streaks are never miscalculated.
7. As a `Member`, I want a confirmation warning dialog whenever I attempt to log an `Entry` or start an `Active Timer` matching any active `restricted` routine rule (respecting `select` detail filters), showing the rule name, reason, and message with "취소" and "그래도 기록하기", so that intentional overrides are possible while accidental violations are prevented.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 `GLOSSARY.md`를 준수합니다 (`Member`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`, `Notice`).
  - 단일 포트 FastAPI + SQLite(WAL, Alembic) + 하이브리드 JSON `Entry` 스키마(ADR-0001) + SSE 실시간 동기화(ADR-0002) 아키텍처를 유지합니다.
- **데이터 모델 및 서버 불변식 (`consecutive_days`)**:
  - `RoutineRule.rule_type` 허용값: `"elapsed_interval" | "daily_window" | "count_interval" | "consecutive_days"`.
  - `routine_rules` 테이블 Alembic 마이그레이션: nullable 정수 컬럼 `max_consecutive_days`, `rest_days` 추가.
  - `consecutive_days` 교차 검증 불변식 (`422` 거부 조건):
    - `intent`는 반드시 `"restricted"`여야 합니다 (`"recommended"` 거부).
    - `source_activity_type_ids` 최소 1개 이상; `source_activity_filters`는 `source_activity_type_ids` 소속 및 각 `Activity Type`의 허용 `select` 필드·옵션으로 검증합니다.
    - `target_activity_type_ids`는 선택 입력(비어 있으면 `source_activity_type_ids`와 동일하게 해석)이며, `target_activity_filters`는 반드시 `{}`여야 합니다.
    - `1 <= max_consecutive_days <= 90`, `1 <= rest_days <= 90`.
    - `target_count`, `anchor`, `min_minutes`, `max_minutes`, `active_window_start`, `active_window_end`, `daily_start`, `daily_end`는 모두 `null`이어야 합니다.
  - 기존 유형(`elapsed_interval`, `daily_window`, `count_interval`)은 `max_consecutive_days`와 `rest_days`가 반드시 `null`이어야 하며 기존 불변식을 100% 유지합니다.
  - `Tracker Role` RBAC(`Owner`/`Editor` 쓰기, `Viewer` `403`, 미할당 `404`) 및 SSE `routine_rules_updated` 브로드캐스트를 유지합니다.
- **장기 이력 조회 계약 (페이지네이션 한계 보완)**:
  - 루틴 규칙 조회 경로 하위에 읽기 전용 이력 엔드포인트(예: `GET /api/trackers/{tracker_id}/routine-rules/history`)를 추가하여 `Tracker` 접근 권한을 가진 모든 `Member`(`Owner`/`Editor`/`Viewer`)가 조회할 수 있게 합니다.
  - 서버는 해당 `Tracker`의 활성화된(`is_enabled=true`) `consecutive_days` 규칙들을 검사하여 필요한 조회 기간(예: 최대 `max_consecutive_days + rest_days`에 여유 일수를 더한 기간, 상한 180일) 내의 대상 `source_activity_type_ids`에 속한 미삭제 `Entry` 목록을 반환합니다. 활성 `consecutive_days` 규칙이 없으면 빈 목록을 반환합니다.
  - 프론트엔드 트래커 스토어는 루틴 규칙과 함께 이 이력을 조회하고(`Entry` 생성/수정/삭제/복구 및 루틴 규칙 변경, SSE 이벤트 시 갱신), 현재 로드된/낙관적 `entries`와 `entry.id` 기준으로 중복 제거·병합하여 루틴 평가 컨텍스트에 전달합니다.
- **연속 사용일 상태 머신 (`consecutive_days`, 승인된 UI/UX 프로토타입 기준)**:
  - 규칙 비활성(`!is_enabled`), 활성 대상 활동이 0개인 경우, 대상 활동의 `Active Timer`가 실행 중인 경우 → `inactive`.
  - `started_at <= now`인 미삭제 매칭 `Entry`(활동 ID 및 `source_activity_filters` 일치)를 로컬 달력 날짜(`YYYY-MM-DD`, 자정 00:00 기준) 집합으로 중복 제거·정렬합니다. 같은 날 여러 번 기록해도 1일 사용으로 계산합니다.
  - 프로토타입에서 검증된 시간순 폴드 전이 규칙 `(streak, inRest, lastDate, restTriggeredOnLastDate)`:
    - 첫 사용일: `streak = 1`, `inRest = (streak >= max_consecutive_days)`, `restTriggeredOnLastDate = inRest`.
    - 다음 사용일 `d` (`gap = diffDays(lastDate, d) - 1`, 즉 중간 미사용 일수):
      - `inRest === true`일 때: `gap >= rest_days`이면 휴약 완료 후 새 사이클 시작(`streak = 1`, `inRest = (streak >= max_consecutive_days)`, `restTriggeredOnLastDate = inRest`); `gap < rest_days`이면 휴약 중 예외 사용(`streak += 1`, `inRest = true`, `restTriggeredOnLastDate = false`).
      - `inRest === false`일 때: `gap === 0`이면 연속 증가(`streak += 1`, `streak >= max_consecutive_days` 도달 시 `inRest = true`, `restTriggeredOnLastDate = true`); `gap >= 1`이면 리셋(`streak = 1`, `inRest = (streak >= max_consecutive_days)`, `restTriggeredOnLastDate = inRest`).
  - 기준일 `today`에서의 최종 판정 (`diff = diffDays(lastDate, today)`):
    - `diff === 0` (오늘 사용함):
      - `inRest && !restTriggeredOnLastDate` → `restricted` (`연속 N일 사용 · R일 휴약 필요`, 해제 예정일 `today + R + 1`)
      - `inRest && restTriggeredOnLastDate` (상한 당일, 예: 5/5일차) → `upcoming` (`M/M일차 · 내일부터 R일 휴약 예정`)
      - 그 외 → `upcoming` (`N/M일차 · (M-N)일 남음`)
    - `diff >= 1` (오늘 미사용):
      - `inRest`: `diff <= rest_days`이면 `restricted` (`휴약 D/R일차 · M/D부터 사용 가능`), `diff > rest_days`이면 `inactive` (휴약 완료)
      - `!inRest`: `diff === 1`이면 `upcoming` (`N/M일차 · 오늘 사용하면 (N+1)일차`), `diff >= 2`이면 `inactive` (연속 중단 리셋)
- **모든 `restricted` 루틴 규칙 공통 확인 경고 모달**:
  - `consecutive_days`뿐만 아니라 `elapsed_interval`, `daily_window`, `count_interval`을 포함한 모든 `restricted` 상태 루틴 규칙에 공통 적용됩니다.
  - 퀵 액션 즉시 기록, 퀵 액션 타이머 즉시 시작, 상세 입력 모달 저장, 타임라인 직접 기록 등 모든 `Entry` 생성 및 `Active Timer` 시작 진입점을 가로채어 검사합니다.
  - 매칭 판정: 현재 평가된 `restricted` 규칙 중 `targetActivityTypeIds`에 해당 활동이 포함되고, 해당 활동에 적용되는 선택형 세부 필터(`target_activity_filters`가 있으면 우선, 없으면 암묵적 대상인 `source_activity_filters`)가 존재할 경우 입력된 `details`가 필터 조건과 일치할 때만 경고를 띄웁니다(예: `연고(스테로이드)`만 경고, `연고(보습제)`는 즉시 저장).
  - 접근 가능한 `<dialog>` 모달로 매칭된 모든 제한 규칙(규칙명, 제한 사유/시각, 안내 메시지)을 표시하고 `취소` / `그래도 기록하기` 버튼을 제공합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 HTTP API 계약·교차 검증·RBAC·장기 이력 조회·SSE 브로드캐스트, `consecutive_days` 상태 전이, 일과 가이드/모달 UI, 공통 제한 확인 경고 팝업의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API, Alembic Migration & SSE boundary (TestClient + ':memory:' SQLite)`:
    - **Catches**: `consecutive_days` 마이그레이션, `intent="restricted"` 강제, `max_consecutive_days`/`rest_days` 범위 및 교차 검증(`422`), `PATCH` 부분 수정 불변식, 장기 이력 조회 엔드포인트의 기간·활동 필터링, `Tracker Role` RBAC 및 SSE 브로드캐스트 회귀.
    - **Misses**: 클라이언트 로컬 자정 기준 날짜 그룹핑, `일과 가이드` 카드 렌더링, `RoutineRuleModal` 인터랙션 및 제한 확인 경고 모달 UX.
  - `Frontend Tracker Store, Routine Evaluation & UI boundary (Vitest + React Testing Library with mocked transport & fake timers)`:
    - **Catches**: `consecutive_days` 상태 머신 전이(연속 증가, 상한 당일 `upcoming`, 휴약 `restricted`, 휴약 중 예외 사용 연장, 조기 중단 리셋, 휴약 완료 해제), 페이지네이션 외부 장기 이력 병합, `RoutineGuideSection`/`QuickActionBar` 배지 표시, `RoutineRuleModal` 생성·편집·미리보기·요약 표시, 모든 `Entry`/`Active Timer` 진입점의 공통 `restricted` 확인 경고 모달(세부 필터 매칭 및 취소/확인 동작) 회귀.
    - **Misses**: 실제 SQLite Alembic 마이그레이션 제약 오류 및 실기기 모바일 터치 레이아웃.
- *(위 심 목록은 `/ticket-runner` 실행 시 사전 합의된 심(Pre-agreed Seams)으로 사용됩니다.)*
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드 `routine_rules` API·SSE 테스트 패턴과 프론트엔드 `routineRules`, `RoutineRulesGuide`, `RoutineRulesSettings`, `trackerLiveStore` 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 1일 최대 횟수 제한이나 최소 도포 간격 전용 규칙 유형 추가 (기존 `elapsed_interval`로 대체 가능)
- 기본 `투약` 활동의 텍스트 필드(`medicine_name`) 기반 문자열 일치/포함 필터링
- 휴약 기간 중 기록 버튼 완전 비활성화(하드 블록)
- 서로 다른 타임존 이동 시 서버 측 타임존 저장·변환

## Further Notes (기타 참고사항)

- 장기 이력 조회 엔드포인트는 활성 `consecutive_days` 규칙이 없는 `Tracker`에서는 DB 조회를 생략하고 즉시 빈 배열을 반환하므로 기존 트래커 로딩 성능에 영향을 주지 않습니다.
