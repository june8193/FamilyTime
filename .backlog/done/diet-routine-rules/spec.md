# Spec: 식단·수면(diet) 트래커 일과 규칙 활성화 및 하루 고정 시간대 대상 세부 필터

## Problem Statement (문제 정의)

현재 `diet`(식단/수면) 카테고리 `Tracker`에서는 `경과 요약 배너`와 `일과 가이드`가 단일 카테고리 지원 조건에 함께 묶여 비활성화되어 있습니다. 그 결과 `Member`는 `diet` 트래커에서 식사·간식·음주·수면 일과 규칙(예: 14:00 카페인 컷오프, 14:30 낮잠 금지, 20:00 식사·음주 컷오프, 22:30 스크린 오프, 23:00 취침 권장 등)을 등록하거나, 홈 화면 일과 가이드·빠른 기록 상태 배지·제한 규칙 확인 모달을 활용할 수 없습니다.

또한 `하루 고정 시간대(daily_window)` 규칙은 대상 `Activity Type`의 세부 속성 필터(`target_activity_filters`)를 허용하지 않습니다. 이로 인해 단일 활동으로 묶여 있는 `수면`(`낮잠` / `밤잠`)이나 `식사`(`아침` / `점심` / `저녁` / `야식`)에서 `낮잠`만 제한하거나, 특정 식사 구분·`밤잠` 기록 시에만 권장 카드를 자동 완료하는 정밀한 시간대 규칙을 구성할 수 없습니다.

## Solution (해결 방안)

1. **카테고리별 기능 지원 분리 (`경과 요약` vs `일과 규칙`)**:
   - `경과 요약` 지원(`babycare`, `general`)과 `일과 규칙` 지원(`babycare`, `general`, `diet`)을 분리합니다.
   - `diet` 트래커에서는 `경과 요약 배너` 및 `활동 관리` 내 경과 요약 설정 숨김을 그대로 유지하고, 설정의 `일과 규칙` 탭, 홈 화면(`오늘 식단/수면 요약 바` 아래)의 `일과 가이드` 및 빠른 `+ 임시 가이드` 추가, `빠른 기록` 규칙 상태 배지, 제한 규칙 확인 모달을 활성화합니다.
2. **`하루 고정 시간대(daily_window)` 대상 활동 세부 속성 필터 지원**:
   - 기존 `RoutineRule`의 `target_activity_filters` JSON 컬럼을 그대로 재사용(DB 마이그레이션 불필요)하여 `daily_window` 규칙에서도 대상 `Activity Type`의 세부 속성 필터(`select`, `multi_select`, `text`)를 저장·검증·평가·편집·요약 표시할 수 있도록 확장합니다.

## User Stories (사용자 스토리)

1. As an `Owner` or `Editor`, I want to access the `일과 규칙` sub-tab in `diet` `Tracker` settings while elapsed summary settings remain hidden, so that I can create, edit, toggle, reorder, delete, and clean up diet/sleep routine rules without reintroducing babycare elapsed summary clutter.
2. As a `Member`, I want to see the `일과 가이드` section immediately below `오늘 식단/수면 요약 바` (and above the `Active Timer` banner) on the `diet` home screen without `경과 요약 배너`, with `+ 임시 가이드` and `규칙 설정` actions for `Owner`/`Editor` and read-only guidance for `Viewer`, so that I can follow daily routines alongside my today summary.
3. As a `Member`, I want `diet` `빠른 기록` buttons to display routine rule status badges (`권장` / `제한` etc.) and prompt a confirmation modal before logging restricted `Entry` items (e.g., meal, snack, or alcohol after 20:00), so that I am gently alerted before breaking active cutoff rules.
4. As an `Owner` or `Editor`, I want to configure target `Activity Type` detail filters (e.g., `수면(낮잠)`, `수면(밤잠)`, `식사(아침/점심/저녁)`) on `daily_window` rules in the rule editor modal and see concise filtered summaries in the rule list (`매일 14:30 ~ 21:00 · 대상: 수면(낮잠)`), so that I can express and scan precise time-window rules accurately.
5. As a `Member`, I want restricted `daily_window` rules with `target_activity_filters` to trigger the confirmation modal only when candidate `Entry` details match (e.g., a `수면(낮잠)` restriction warns for `낮잠` and allows `밤잠` without warning), so that false-positive alerts are avoided.
6. As a `Member`, I want recommended `daily_window` rules with `target_activity_filters` to auto-complete during the window and suppress via `Active Timer` only when the logged `Entry` or running `Active Timer` matches the target detail filters, so that logging the wrong meal/sleep subtype does not prematurely clear the guide card.
7. As a `Member`, I want existing `daily_window` rules without filters and rules whose custom `Activity Type` options were later modified or deleted to continue evaluating safely without errors (and be sanitized with a notice when opened for editing), so that backward compatibility is preserved.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`, `Notice`).
  - 단일 `Entry` 테이블 + JSON `details` 하이브리드 스키마([ADR-0001](../../docs/adr/0001-hybrid-entry-json-schema.md)) 및 단일 포트 FastAPI + SSE 실시간 동기화([ADR-0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md)) 아키텍처를 따릅니다.
- **카테고리 지원 플래그 분리**:
  - `경과 요약` 지원 `Category`: `babycare`, `general` (`diet`, `workout` 제외).
  - `일과 규칙` 지원 `Category`: `babycare`, `general`, `diet` (`workout` 기존 동작 유지).
  - `diet` `Tracker`의 `활동 관리` 내 경과 요약 설정은 계속 숨기며, 밤잠 기준 시간대 설정은 기존 조건을 유지합니다.
- **`diet` 홈 화면 세로 배치 순서**:
  - `Notice` → `오늘 식단/수면 요약 바` → `일과 가이드` → `Active Timer` 배너 → `빠른 기록` → `타임라인`.
  - `diet`의 `빠른 기록`에도 다른 일과 가이드 지원 `Category`와 동일하게 규칙 상태 배지를 전달합니다.
- **`daily_window` `target_activity_filters` 서버·스키마 계약**:
  - 기존 `target_activity_filters` JSON 컬럼(`{ "<activity_type_id>": { "<field_key>": ["<value>", ...] } }`)을 재사용하며 Alembic DB 마이그레이션은 불필요합니다.
  - `daily_window`는 `source_activity_type_ids`와 `source_activity_filters`가 계속 비어 있어야 합니다(위반 시 `422`).
  - `target_activity_type_ids`는 기존처럼 빈 배열(대상 없는 안내 카드)을 허용합니다.
  - `target_activity_filters`의 모든 활동 키는 `target_activity_type_ids`에 포함된 활성 `Activity Type` ID 문자열이어야 하며, 각 필드와 값은 해당 `ActivityTypeSpec`의 허용 `select` / `multi_select` / `text` 필터 스펙을 만족해야 합니다(빈 값, 잘못된 키·옵션, 불일치 시 `POST` 및 부분 `PATCH` 모두 `422`).
  - 정규화 규칙(중복 값 제거, 공백 정리, 빈 필터 정리)은 기존 `RoutineRule` 필터 규칙과 동일하게 적용합니다.
- **클라이언트 평가·요약·편집 UI 계약**:
  - **권장 `daily_window` 시간대 내 자동 완료**: `target_activity_filters`가 설정되어 있으면 시간대 내 기록 중 대상 활동 **및** 세부 필터를 모두 만족하는 `Entry`가 있을 때만 완료 처리(`upcoming` 전환)합니다.
  - **`Active Timer` 억제**: `target_activity_filters`가 설정된 경우 진행 중인 타이머의 `details`가 해당 필터와 일치할 때만 규칙을 억제합니다(필터가 없는 규칙은 기존처럼 `Activity Type` 단위로 억제).
  - **제한 규칙 확인 모달**: 후보 `Entry.details`가 `target_activity_filters`와 일치할 때만 경고를 표시합니다.
  - **목록 요약 표시**: 필터가 있는 대상 활동은 `활동명(값1·값2)` 형식으로 표기합니다(예: `매일 14:30 ~ 21:00 · 대상: 수면(낮잠)`).
  - **편집 모달 UI**: `daily_window`에서 `대상 활동 따로 지정`을 켜고 대상 활동을 선택하면 2단계 대상 세부 필터 UI(`select`/`multi_select`는 `전체` + 옵션 칩, `text`는 입력창 + 프리셋 칩)를 노출합니다. 대상 활동 체크 해제 또는 `대상 활동 따로 지정` 해제 시 관련 필터를 정리·제외하고, 편집 진입 시 유효하지 않게 된 커스텀 옵션 필터는 자동 정리 후 안내 문구를 표시합니다.
- **권한·실시간 동기화·MCP 호환성**:
  - 기존 `Tracker Role` RBAC(`Owner`/`Editor` 쓰기, `Viewer` 읽기 전용 및 `403`, 미할당 `404`)와 SSE `routine_rules_updated` 브로드캐스트를 그대로 유지합니다.
  - 임시 규칙 MCP 도구(`create_temporary_routine_guide` / `update_temporary_routine_guide`)는 공통 스키마·서비스 검증을 통해 `daily_window` + `target_activity_filters`를 자동으로 동일하게 검증합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 `Tracker Role` RBAC, 서버 교차 검증·정규화, SSE 브로드캐스트, 카테고리별 UI 노출 격리, 홈 배치 순서, 규칙 평가 상태 전이, 제한 확인 모달 및 편집 모달 인터랙션 등 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Backend HTTP API & SSE boundary (FastAPI TestClient + ':memory:' SQLite with Alembic migrations)`: Catches `daily_window`의 `target_activity_filters` 생성·수정(`POST`/`PATCH`) 영속화·정규화, `target_activity_type_ids`·`ActivityTypeSpec` 교차 검증(`422`), `PATCH` 부분 수정 불변식 위반, `Tracker Role` RBAC 및 SSE `routine_rules_updated` 브로드캐스트 회귀 / Misses 프론트엔드 홈 배치·UI 렌더링, 브라우저 `<dialog>` 포커스/접근성, 클라이언트 시간 평가 상태 전이.
  - `Frontend Tracker Page & Routine Evaluation boundary (Vitest + React Testing Library with InMemoryTrackerTransport / mocked HTTP & fake timers)`: Catches 카테고리별 `경과 요약` vs `일과 규칙` 노출 격리(`diet`에서 경과 요약 숨김 + 일과 규칙 탭/가이드/빠른 기록 배지 활성화), `diet` 홈 순서(`오늘 식단/수면 요약 바` → `일과 가이드`), `daily_window` 대상 세부 필터 모달 선택·저장·요약 표시, 시간대 내 세부 필터 일치 완료/타이머 억제, 제한 확인 모달 정밀 매칭(`수면(낮잠)` 차단 / `수면(밤잠)` 통과) / Misses 실제 SQLite 직렬화·Alembic 제약, 실제 네트워크 SSE 멀티탭 동기화, 실기기 모바일 터치·레이아웃 감각.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드: `routine_rules` API/SSE 테스트
  - 프론트엔드: `CategoryIsolation`, `DietLogging`, `RoutineRulesGuide`, `RoutineRulesSettings`, `RoutineRuleModal`, `RestrictedRuleConfirm`, `routineRules` 단위/통합 테스트

## Out of Scope (범위 제외 사항)

- `diet` 트래커의 `경과 요약 배너` 또는 `활동 관리` 내 경과 요약 설정 재도입
- `workout` 카테고리의 일과 규칙 활성화
- 요일별 적용(평일/주말 구분) 및 주간 횟수 제한(예: 음주 주 1회 이하) 신규 규칙 유형
- MCP 영구 일과 규칙 생성/수정 도구 추가 및 실제 운영 DB 데이터 자동 시드

## Further Notes (기타 참고사항)

- 요구사항 배경 문서: [준 수면·생활 루틴 계획 (A안 확정)](https://docs.google.com/document/d/1PGNw4vv7n50mmSs7YD5x9cYmyqDxw7Yh22rL_75njcg/edit)
- `GEMINI.md`의 브라우저 지원 정책(iOS Safari Standalone PWA, Android Chrome, 주요 데스크톱 브라우저) 및 격리된 테스트 환경 실행 원칙을 준수합니다.
