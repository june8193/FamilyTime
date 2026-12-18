# Spec: 목욕 세부 구분(물목욕·거품목욕) 및 횟수 누적 일과 규칙

## Problem Statement (문제 정의)

육아 `Tracker`에서 `목욕` (`bath`) `Activity Type`은 현재 세부 속성 없이 단일 기록으로만 남아 `물목욕`과 `거품목욕`을 구분해 기록하거나 타임라인·AI 일과 복사에서 확인할 수 없습니다. 또한 기존 일과 규칙(`RoutineRule`)은 경과 시간 기반(`elapsed_interval`)과 하루 고정 시간대(`daily_window`)만 지원하여, "3일에 한 번 거품목욕(물목욕 3회 누적 후 거품목욕 1회 권장)"처럼 특정 활동이 일정 횟수 누적되었을 때 다음 활동을 안내하고 대상 활동 기록 시 자동 초기화되는 반복 횟수 규칙을 구성할 수 없습니다.

## Solution (해결 방안)

사전 정의 `목욕` (`bath`) `Activity Type`에 필수 `select` 세부 속성 `bath_type`(`물목욕` / `거품목욕`)을 추가하되, 기존 `기저귀` 패턴과 동일하게 퀵 액션 1탭 시 기본값 `물목욕`으로 즉시 기록하고 거품목욕일 때는 타임라인에서 탭해 변경할 수 있게 합니다. 세부 색상 구분을 지원하고 기존 빈 `details` 목욕 `Entry`에 대한 비파괴 하위 호환을 유지합니다.

동시에 일과 규칙(`RoutineRule`)에 횟수 누적 기반 유형(`count_interval`)을 신설하여, "기준 활동(+세부 필터)이 N회 누적되면 대상 활동(+세부 필터)을 권장/제한하고, 대상 활동 기록 시 카운트를 자동 리셋"하는 범용 모델을 제공합니다.

## User Stories (사용자 스토리)

1. As a `Member` (`Owner` or `Editor`), I want a single tap on the `목욕` quick action to log `물목욕` immediately and allow switching to `거품목욕` from the timeline entry modal, so that everyday bath logging stays fast while distinguishing bath types.
2. As a `Member`, I want timeline entries and AI daily copy output to display `물목욕` or `거품목욕` for new bath `Entry` records while preserving `목욕 완료` (and `목욕` in AI copy) for legacy bath records without `bath_type`, so that historical logs remain intact and readable.
3. As an `Owner` or `Editor`, I want to customize individual subtype colors for `물목욕` and `거품목욕` in `Tracker` settings, so that bath types are visually distinguishable on the timeline.
4. As an `Owner` or `Editor`, I want to create, edit, reorder, and delete `count_interval` routine rules combining source activities (+detail filters), target count (`N`), target/reset activities (+detail filters), and an optional `active_window` (e.g., `목욕(물목욕)` 3회 누적 → `목욕(거품목욕)` 권장), so that recurring count-based care routines can be configured flexibly.
5. As a `Member`, I want `일과 가이드` to show current progress under `다음 규칙` before reaching `N` (e.g., `2/3회 · 1회 남음`), show the triggered guide card and target quick-action badge at `N`, and emphasize `지남(초과)` for recommended rules when exceeding `N`, so that I know at a glance when the next bubble bath is due.
6. As a `Member`, I want logging a matching target/reset `Entry` (e.g., `목욕(거품목욕)`) to reset the accumulated count to `0` immediately, so that the triggered card clears and the next cycle begins automatically.
7. As a `Member`, I want existing `elapsed_interval` and `daily_window` rules as well as rules referencing custom `Activity Type` `select` options that are later edited or removed to keep loading, evaluating, and editing without errors, so that backward compatibility is preserved.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `Subject`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`, `Notice`).
  - 단일 포트 FastAPI + SQLite(WAL, Alembic) + 하이브리드 JSON `Entry` 스키마([ADR-0001](../../docs/adr/0001-hybrid-entry-json-schema.md)) + SSE 실시간 동기화([ADR-0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md)) 아키텍처를 따릅니다.
- **목욕(`bath`) 세부 속성 스펙 및 하위 호환**:
  - 사전 정의 `bath` 스펙에 `bath_type` (`select`, `required: true`, 옵션 `["물목욕", "거품목욕"]`)을 추가합니다.
  - 프론트엔드 카탈로그: 1탭 직접 기록 기본값 `물목욕`(`directDefault: true`), 칩 선택 UI, `subtypeColorKey: true`(세부 색상 커스터마이징 및 추천 프리셋 지원), 일과 규칙 세부 속성 필터 자동 연동.
  - 기존 DB의 빈 `details: {}` 목욕 `Entry`는 마이그레이션으로 덮어쓰지 않고 그대로 유지합니다. 타임라인 요약은 `bath_type`이 존재하면 해당 값(`물목욕` / `거품목욕`)을, 없으면 `목욕 완료`를 폴백으로 표시합니다. 기존 빈 기록을 편집 모달에서 열면 `물목욕`이 기본 선택됩니다.
  - AI 일과 복사 포맷터는 `bath_type`이 존재하면 `HH:MM 목욕 (물목욕)` 형태로, 없으면 `HH:MM 목욕`으로 출력합니다.
- **횟수 누적 일과 규칙(`count_interval`) 데이터 모델 및 서버 불변식**:
  - `RoutineRule.rule_type` 허용값: `"elapsed_interval" | "daily_window" | "count_interval"`.
  - `routine_rules` 테이블 확장(Alembic 마이그레이션):
    - `target_activity_filters`: JSON 컬럼 (기본값 `{}`), 스키마 형태 `{ "<activity_type_id>": { "<field_key>": ["<value>", ...] } }` (`source_activity_filters`와 동일 규격).
    - `target_count`: nullable Integer (`count_interval`에서 필수, 허용 범위 `1 <= target_count <= 99`).
  - 교차 검증 불변식:
    - `count_interval`: `source_activity_type_ids` 최소 1개, `target_activity_type_ids` 최소 1개, `target_count` ∈ `[1, 99]`. `source_activity_filters` 키는 `source_activity_type_ids` 소속, `target_activity_filters` 키는 `target_activity_type_ids` 소속이어야 하며 각각 해당 `Activity Type`의 허용 `select` 필드·옵션 검증을 통과해야 합니다(빈 옵션 리스트 불가, 중복 제거). `active_window_start`/`active_window_end`는 선택 허용(둘 다 설정 또는 둘 다 `null`, 서로 달라야 함). `anchor`, `min_minutes`, `max_minutes`, `daily_start`, `daily_end`는 반드시 `null`이어야 합니다.
    - 기준 조건과 대상(리셋) 조건 충돌 방지: `source_activity_type_ids`와 `target_activity_type_ids`의 ID 집합이 동일하고 각 활동의 정규화된 필터 맵(`source_activity_filters` vs `target_activity_filters`)도 완전히 동일하면 `422`로 거부합니다(동일 이벤트가 카운트와 리셋을 동시에 유발하는 모순 방지).
    - `elapsed_interval` 및 `daily_window`: `target_activity_filters`는 반드시 `{}`이고 `target_count`는 반드시 `null`이어야 하며, 기존 불변식을 100% 유지합니다.
    - 기존 `Tracker Role` RBAC(`Owner`/`Editor` 쓰기, `Viewer` `403`, 미할당 `404`) 및 SSE `routine_rules_updated` 브로드캐스트를 유지합니다.
- **클라이언트 평가 상태 머신 (`count_interval`)**:
  - 규칙 비활성(`!is_enabled`), 활성 `source` 또는 `target` 활동이 하나도 남지 않은 경우, 대상 활동에 `Active Timer`가 실행 중인 경우, 또는 `active_window`가 설정되어 있고 현재 시각이 창 밖인 경우 → `inactive`.
  - 삭제되지 않은 `entries` 중 `target_activity_type_ids` + `target_activity_filters`에 매칭되는 가장 최근 `Entry`의 기준 시각(`started_at`, 동시각이면 최신 `id`)을 `resetEntry`로 탐색합니다.
  - `resetEntry`가 있으면 그 이후(`entry.started_at > resetEntry.started_at`, 또는 동시각이고 `entry.id > resetEntry.id`)에 기록된 매칭 `source` `Entry` 건수 `count`를 집계합니다. `resetEntry`가 없으면 전체 `entries`에서 매칭 `source` `Entry` 건수 `count`를 집계합니다.
  - `resetEntry === null && count === 0`(관련 이력이 전혀 없음) → `inactive`.
  - `count < target_count` → `upcoming` (`다음 규칙` 영역에 진행률 예: `2/3회 · 1회 남음` 및 기준 부제 표시).
  - `count === target_count` → `intent === 'restricted' ? 'restricted' : 'active'` (상단 일과 가이드 카드 + 대상 활동 퀵 액션 배지).
  - `count > target_count` → `intent === 'restricted' ? 'restricted' : 'overdue'` (권장 규칙은 `지남(초과)` 강조 + 대상 활동 퀵 액션 배지).
  - 커스텀 `Activity Type`의 `select` 옵션이 추후 삭제·변경되더라도 평가 시 예외 없이 비매칭으로 안전 처리하고, 모달 편집 시 무효 필터를 정리·안내합니다.
- **UI 및 설정 요약**:
  - 규칙 편집 모달의 규칙 유형 라디오에 `횟수 누적 기반`을 추가합니다: 기준 활동(+2단계 세부 필터 칩), 누적 횟수(`N회`, 1~99), 대상/리셋 활동(+2단계 세부 필터 칩), 선택적 적용 시간대(`active_window`), 안내 문구, 실시간 `RoutineGuideCard` 미리보기.
  - 규칙 목록 요약 문구는 `목욕(물목욕) 3회 누적 → 목욕(거품목욕)` 형식으로 표기하고, 적용 시간대가 있으면 ` · HH:MM~HH:MM`을 부가합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 HTTP API 계약·교차 검증·RBAC·SSE 브로드캐스트, 목욕 1탭 기록·편집·기존 기록 호환·AI 복사, 횟수 누적 평가 상태 전이, 일과 가이드 및 편집 모달의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API, Alembic Migration & SSE boundary (TestClient + ':memory:' SQLite)`: Catches `bath_type` 검증·영속화·AI 복사 포맷, `count_interval` 마이그레이션·`target_activity_filters`/`target_count` 교차 검증(`422`)·기준/대상 충돌 방지·`PATCH` 부분 수정 불변식·`Tracker Role` RBAC 및 SSE 브로드캐스트 회귀 / Misses 프론트엔드 1탭 기본값·타임라인 폴백 표시·횟수 평가 상태 전이 및 모달 인터랙션.
  - `Frontend Tracker Page, Activity Catalog & Routine Evaluation boundary (Vitest + React Testing Library with mocked HTTP/transport & fake timers)`: Catches `bath` 1탭 `물목욕` 생성·기존 빈 기록 `목욕 완료` 표시 및 편집 복원·세부 색상 옵션, `count_interval` 카운트/리셋/초과/`upcoming` 진행률/`active_window`/`Active Timer` 억제, `RoutineGuideSection`·`QuickActionBar` 배지 및 `RoutineRuleModal` 생성·편집·미리보기·요약 표시 회귀 / Misses 실제 SQLite 마이그레이션 제약 오류 및 실기기 터치 레이아웃.
- *(위 심 목록은 사용자 승인 시 `/ticket-runner`의 사전 합의된 심(Pre-agreed Seams)으로 사용됩니다.)*
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드의 `activity_types` / `entry_ledger` / `stats_api` / `routine_rules` API·SSE 테스트 패턴과 프론트엔드의 `activityCatalog` / `activityColor` / `routineRules` / `RoutineRulesGuide` / `RoutineRulesSettings` 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 기존 `elapsed_interval`의 48시간(`2880`분) 상한 확대나 일(Day) 단위 경과 규칙 추가
- 기존 DB에 저장된 과거 목욕 기록의 `bath_type` 일괄 마이그레이션(백필)
- `목욕`을 `물목욕`/`거품목욕` 별도 `Activity Type` 및 별도 퀵 액션 버튼으로 분리하는 작업
- 숫자 범위·텍스트·불리언 등 `select` 외 세부 필드에 대한 조건식 필터링

## Further Notes (기타 참고사항)

- 현재 트래커의 기록 목록 조회 API는 삭제되지 않은 전체 `Entry`를 반환하므로 3일 이상 주기의 횟수 누적 평가도 별도 조회 API 없이 클라이언트에서 정확히 계산됩니다. 향후 기록 목록에 페이지네이션이나 기간 제한이 도입될 경우 서버 측 집계 또는 규칙 평가 전용 조회로 확장할 수 있습니다.
