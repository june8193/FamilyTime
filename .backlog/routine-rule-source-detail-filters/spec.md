# Spec: 일과 규칙 기준 활동 세부 필터 (수면 낮잠·밤잠 및 범용 선택 속성 구분)

## Problem Statement (문제 정의)

육아 `Tracker`에서 `수면`은 단일 `Activity Type`으로 기록되고 세부 속성(`sleep_type`: `낮잠`/`밤잠`)으로 구분되지만, 현재 일과 규칙의 기준 활동(`source_activity_type_ids`)은 `Activity Type` ID 단위만 선택할 수 있어 `수면(밤잠)` 이후 첫 낮잠 권장 시간과 `수면(낮잠)` 이후 밤잠 권장 시간을 분리해 설정할 수 없습니다. 마찬가지로 `기저귀`(`소변`/`대변`/`혼합`), `모유수유`(`좌`/`우`), 커스텀 `Activity Type`의 `select` 속성도 세부 값별 기준 규칙을 만들 수 없습니다.

## Solution (해결 방안)

기존 `Activity Type` 구조와 빠른 기록·통계·`Active Timer` 동작은 유지한 채, 일과 규칙(`RoutineRule`)의 기준 활동에 범용 세부 속성 필터(`source_activity_filters`)를 도입합니다. `elapsed_interval` 평가 시 각 기준 `Activity Type`의 가장 최근 `Entry`가 지정된 세부 필터와 일치할 때만 기준 시각으로 채택하여, 다른 세부 유형의 `Entry`가 새로 들어오면 이전 유형 기준 규칙이 자연스럽게 비활성화(`inactive`)되도록 합니다. `Tracker` 설정의 규칙 모달에는 활동 체크 시 세부 옵션을 선택하는 2단계 칩 UI를 제공하고, 기존 추천 프리셋 중 `낮잠 깨시`와 `밤잠 권장`을 `수면(밤잠)`·`수면(낮잠)` 기준으로 갱신합니다.

## User Stories (사용자 스토리)

1. As an `Owner` or `Editor`, I want to distinguish `수면(밤잠)` and `수면(낮잠)` as reference activities in `elapsed_interval` routine rules, so that nap wake-window guidance and night-sleep guidance can be configured independently.
2. As an `Owner` or `Editor`, I want to filter not only `수면` but also `기저귀`(`소변`/`대변`/`혼합`), `모유수유`(`좌`/`우`), and custom `Activity Type` `select` fields via a 2-step chip UI, so that any categorical detail attribute can drive routine rules.
3. As a `Member`, I want a rule anchored to `수면(낮잠)` to become automatically `inactive` once a newer `수면(밤잠)` `Entry` is logged (e.g., waking up in the morning), so that yesterday's nap does not trigger spurious `overdue` alerts.
4. As an `Owner` or `Editor`, I want the 1-click presets `낮잠 깨시` (`수면(밤잠)` end + 2–3h during `07:00~19:00`) and `밤잠 권장` (`수면(낮잠)` end + 3–4h during `16:00~22:00`) updated to use detail filters out of the box, so that realistic sleep rhythm guidance takes one tap to set up.
5. As an `Owner` or `Editor`, I want the routine rules list in `Tracker` settings to summarize filtered source activities concisely (e.g., `수면(밤잠)`, `기저귀(대변·혼합)`), so that I can scan configured rules at a glance.
6. As a `Member`, I want existing routine rules without detail filters and rules whose custom `select` options were later edited to keep loading and evaluating without errors, so that backward compatibility is preserved.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `Subject`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`).
  - 단일 포트 FastAPI + SQLite(WAL, Alembic) + 하이브리드 JSON `Entry` 스키마([ADR-0001](../../docs/adr/0001-hybrid-entry-json-schema.md)) + SSE 실시간 동기화([ADR-0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md)) 아키텍처를 따릅니다.
- **데이터 모델 확장 (`routine_rules`)**:
  - `source_activity_filters` JSON 컬럼을 추가합니다(기본값 `{}`).
  - 스키마 형태: `{ "<activity_type_id>": { "<field_key>": ["<value>", ...] } }`.
  - 기존 레코드는 `{}`로 마이그레이션되어 세부 필터가 없는 기존 규칙과 100% 하위 호환됩니다.
- **서버 교차 검증 불변식**:
  - `daily_window` 규칙은 `source_activity_filters`가 반드시 빈 객체(`{}`)여야 합니다.
  - `source_activity_filters`의 모든 키는 `source_activity_type_ids`에 포함된 활성 `Activity Type` ID 문자열이어야 합니다.
  - 허용 가능한 필터 필드 및 옵션 값:
    - 사전 정의 `sleep`: `sleep_type` ∈ `{"낮잠", "밤잠"}`
    - 사전 정의 `diaper`: `diaper_type` ∈ `{"소변", "대변", "혼합"}`
    - 사전 정의 `breastfeeding`: `side` ∈ `{"좌", "우"}`
    - 커스텀 `Activity Type`: `field_schema` 내 `type == "select"`이며 비어 있지 않은 `options`를 가진 필드의 `key`와 그 `options` 값.
  - 옵션 값 리스트는 비어 있을 수 없으며(전체 매칭은 해당 필드 키를 생략), 중복 값은 순서를 유지해 제거합니다.
  - 기존 `Tracker Role` RBAC(`Owner`/`Editor` 쓰기, `Viewer` `403`, 미할당 `404`) 및 SSE `routine_rules_updated` 브로드캐스트를 유지합니다.
- **클라이언트 평가 규칙 (직전 기록 유형 일치)**:
  - `elapsed_interval` 평가 시 `source_activity_type_ids`의 각 `Activity Type`별로 삭제되지 않은 가장 최근 `Entry`(anchor 기준 시각 최대)를 찾습니다.
  - 해당 `Activity Type`에 `source_activity_filters`가 설정되어 있으면, 그 가장 최근 `Entry`의 `details`가 모든 필터 필드(필드 내 다중 값은 OR, 다중 필드 간은 AND)와 일치할 때만 기준 시각 후보로 채택합니다. 일치하지 않으면 해당 `Activity Type`은 후보에서 제외하며, 모든 기준 활동이 제외되면 `inactive`가 됩니다.
  - `Active Timer` 억제는 기존과 동일하게 대상 `Activity Type` 단위로 유지합니다(`수면` 타이머가 진행 중이면 낮잠/밤잠 규칙 모두 억제).
  - 추후 커스텀 `select` 옵션이 수정·삭제되어 저장된 필터 값이 더 이상 유효하지 않더라도 평가 시 예외 없이 비매칭으로 안전 처리합니다.
- **2단계 선택 UI 및 요약 표시**:
  - 규칙 추가/편집 모달의 기준 활동 체크박스는 `Activity Type` 단위로 유지하고, 체크된 활동 중 세부 선택 필드가 있는 항목에 한해 하위에 `전체` + 개별 옵션 칩 그룹을 노출합니다.
  - `전체` 선택 또는 모든 옵션 선택/해제 시 해당 필드 필터는 페이로드에서 생략하며, 기준 활동 체크 해제 시 해당 활동의 필터도 함께 정리합니다.
  - 규칙 목록 요약 문구는 필터가 있는 활동을 `활동명(값1·값2)` 형식으로 표기합니다.
- **추천 프리셋 갱신**:
  - `낮잠 깨시`: `elapsed_interval`, 기준 `수면(밤잠)`, `anchor: 'end_or_start'`, `120~180분`, 적용 시간대 `07:00~19:00`.
  - `밤잠 권장`: `elapsed_interval`, 기준 `수면(낮잠)`, `anchor: 'end_or_start'`, `180~240분`, 적용 시간대 `16:00~22:00`.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 `Tracker Role` RBAC, 서버 스키마 교차 검증, SSE 브로드캐스트, 클라이언트 평가 상태 전이, 2단계 세부 필터 칩 UI 및 목록 요약 표시의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API & SSE boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches `source_activity_filters` 마이그레이션·영속화, 사전 정의/커스텀 `select` 필드 교차 검증(`422`), `daily_window` 제약, `PATCH` 부분 수정 불변식, `Tracker Role` RBAC 및 SSE 브로드캐스트 회귀 / Misses 클라이언트 평가 상태 전이 및 모달 2단계 칩 UI 인터랙션.
  - `Frontend App/Tracker Page & Routine Evaluation boundary (Vitest + React Testing Library with mocked HTTP & fake timers)`: Catches 활동별 최신 기록 기준 세부 필터 매칭(`수면(낮잠)`/`수면(밤잠)` 교차 시 자동 비활성, 다중 값 OR/다중 필드 AND, 무효 옵션 안전 처리), `Active Timer` 억제, 갱신된 `낮잠 깨시`/`밤잠 권장` 1클릭 프리셋 생성, 모달 2단계 세부 필터 칩 선택·복원·저장 및 목록 요약 표시 / Misses 실제 SQLite 마이그레이션 제약 오류 및 실기기 터치 레이아웃.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드의 `routine_rules` API/SSE 테스트 패턴과 프론트엔드의 `RoutineRulesGuide` / `RoutineRulesSettings` / `routineRules` 단위 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- `수면` `Activity Type` 자체를 `낮잠`/`밤잠` 별도 활동 유형 및 별도 빠른 기록 버튼으로 분리하는 작업
- 숫자 범위/텍스트/불리언 등 `select` 외 세부 필드의 조건식 필터링
- `target_activity_type_ids`(강조 대상 버튼)의 세부 유형별 분리
- 중간에 다른 수면이 있어도 이전 유형 기록을 유지하는 단순 필터 모드 옵션화

## Further Notes (기타 참고사항)

- 커스텀 `Activity Type`의 `field_schema`가 추후 수정되어 기존 규칙의 세부 필터 값이 옵션 목록에서 사라지더라도 메인 화면 평가는 오류 없이 동작하고, 편집 모달 진입 시 무효 필터를 안전하게 정리·안내합니다.
