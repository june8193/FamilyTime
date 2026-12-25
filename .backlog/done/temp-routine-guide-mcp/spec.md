# Spec: 임시 일과 가이드, 규칙 1회 해제 및 MCP 조작 지원

## Problem Statement (문제 정의)

1. 육아(`babycare`)·일반(`general`) `Tracker`의 기록 탭 일과 가이드에서 규칙이 발동했을 때, 예외 상황(컨디션 저하, 외출 등)으로 이번 회차만 건너뛰고 싶어도 규칙 자체를 비활성화하거나 삭제해야 해 다음 회차에 다시 켜는 것을 놓치기 쉽다.
2. 활성시간대(`active_window`) 외에 대기 중인 규칙이 기록 탭에 노출되지 않아, 어떤 규칙이 설정되어 있고 언제 다시 활성화되는지 한눈에 파악하기 어렵다.
3. 투약 간격 변경·진료 일정·임시 케어 지침 등 단기간만 적용할 임시 가이드를 정규 영구 규칙과 구분해 기록 탭에서 빠르게 등록하고 만료 관리할 수 없다.
4. FamilyTime MCP 서버가 현재 읽기 전용이어서, AI 상담 중 임시 가이드 등록이나 기존 규칙 1회 해제를 즉시 `Tracker`에 반영할 수 없다.

## Solution (해결 방안)

1. **1회 한시적 규칙 해제·복원 및 대기/해제 규칙 표시**: `RoutineRule`에 `dismissed_at`(UTC)을 저장하고 SSE(`routine_rules_updated`)로 가족 `Member` 기기에 실시간 공유한다. 해제된 사이클 동안 가이드 카드·빠른 기록 배지·제한 확인 모달을 모두 억제하며, 규칙 유형별 현재 발동 사이클이 끝나면 별도 조작 없이 자동 복귀한다. 일과 가이드 하단 접힌 영역에서 **다음 규칙**, **이번 회차 해제됨(되돌리기/복원 버튼 포함)**, **활성시간대 외(대기 중) 규칙**을 함께 표시한다.
2. **임시 일과 가이드**: `RoutineRule`에 만료 일시(`expires_at`, UTC, nullable)를 통합해 모든 기존 규칙 유형을 임시 규칙으로 사용할 수 있게 하고, `Activity Type` 연결 없이 제목·의도(`recommended`/`restricted`)·메모·선택적 활성시간대·만료 일시만으로 동작하는 `temporary_guide`(임시 안내) 유형을 추가한다. 기록 탭 일과 가이드 헤더에 `+ 임시 가이드` 빠른 추가 버튼(프리셋: 오늘 자정·내일·3일·직접 지정)을 제공하고, 만료 시 기록 탭에서 자동 숨김 처리한 뒤 규칙 설정 화면에서 `만료됨` 배지로 보관(재사용·일괄 정리 가능)한다.
3. **MCP 조작 툴**: 기존 `Tracker Role`(`Owner`/`Editor`만 쓰기 허용, `Viewer` 거부)과 SSE 실시간 브로드캐스트를 그대로 적용해 **임시 가이드(`expires_at` 필수) 생성·수정·삭제**, **정규·임시 규칙 1회 해제·복원**, **규칙 상태 조회** 툴을 추가한다. 정규 영구 규칙(`expires_at IS NULL`)의 수정·삭제는 MCP에서 차단해 안전 경계를 유지한다.

## User Stories (사용자 스토리)

1. As an `Owner` or `Editor` `Member`, I want to dismiss a currently triggered routine rule for this cycle only, so that its guide card, quick-action badge, and restricted confirmation modal are suppressed across all family devices without permanently disabling the rule.
2. As a `Member`, I want a dismissed rule to automatically return once its current triggering cycle ends (next reference/reset `Entry`, end of daily window, or end of day/rest cycle), so that I never forget to re-enable recurring care rules.
3. As a `Member`, I want the collapsed area under the routine guide to show upcoming rules, rules dismissed for this cycle (with a restore action for `Owner`/`Editor`), and active rules waiting outside their `active_window`, so that I can understand the full state of configured rules at a glance.
4. As an `Owner` or `Editor` `Member`, I want a `+ 임시 가이드` quick-add action in the logging tab header with expiration presets (today midnight, tomorrow, 3 days, custom), so that I can quickly post short-term care guidance or temporary rules without navigating to settings.
5. As a `Member`, I want expired temporary guides to disappear automatically from the logging tab, so that stale instructions do not clutter daily logging.
6. As an `Owner` or `Editor` `Member`, I want the routine rules settings view to label temporary and expired rules with expiration timestamps, allow renewing an expired rule's expiration to reuse it, and offer bulk cleanup of expired temporary rules, so that settings stay organized.
7. As an AI agent (MCP client) acting on behalf of an `Owner` or `Editor` `Member`, I want to inspect routine rules including expiration and dismissal states, create/update/delete temporary guides, and dismiss/restore any rule for one cycle with immediate SSE updates to web/PWA clients, so that care advice can be reflected directly in FamilyTime.
8. As an `Owner` or `Editor` `Member`, I want MCP tools to block updating or deleting permanent routine rules (`expires_at IS NULL`), so that automated actions cannot accidentally corrupt long-term care rules.
9. As a `Viewer` `Member`, I want read-only access in both the logging UI and MCP tools with no ability to dismiss/restore rules or manage temporary guides, so that permissions remain consistent across surfaces.

## Implementation Decisions (구현 결정사항)

### 데이터 모델 확장 (`RoutineRule`)
- `dismissed_at: datetime | None` (UTC, nullable): 현재 발동 사이클의 1회 해제 시각.
- `expires_at: datetime | None` (UTC, nullable): 임시 규칙 만료 시각. `expires_at IS NOT NULL`인 규칙을 임시 규칙으로 정의한다.
- 위 두 컬럼 추가에 대한 Alembic 마이그레이션을 포함한다.

### 신규 규칙 유형 (`temporary_guide`)
- `source_activity_type_ids`, `target_activity_type_ids`, `source_activity_filters`, `target_activity_filters`는 모두 비어 있어야 한다.
- `expires_at`이 필수다.
- `intent`는 `recommended` 또는 `restricted`를 허용한다.
- `active_window_start` / `active_window_end`는 선택 사항이며 둘 다 설정되거나 둘 다 null이어야 한다.
- `message`는 선택 사항(최대 160자)이다.
- 타 유형 전용 필드(`anchor`, `min_minutes`, `max_minutes`, `daily_start`, `daily_end`, `target_count`, `max_consecutive_days`, `rest_days`, `target_unit`, `activated_date`)는 모두 null이어야 한다.

### 만료 규칙 및 상한 계산
- `Tracker`당 최대 30개 규칙 상한 계산 시 이미 만료된 임시 규칙(`expires_at <= now`)은 제외한다.
- 만료된 임시 규칙은 기록 탭 평가 대상에서 제외되어 자동으로 숨겨진다.
- 규칙 설정 화면에서는 `임시` / `만료됨` 배지와 만료 시각으로 구분해 보관하고, 만료 일시 갱신으로 재사용할 수 있다.

### 1회 해제·복원 REST API 및 사이클 자동 복귀 규칙
- 해제(`POST .../routine-rules/{rule_id}/dismiss`): `dismissed_at = utcnow()` 저장 후 SSE `routine_rules_updated` 발행 (`Owner`/`Editor` 전용).
- 복원(`POST .../routine-rules/{rule_id}/restore`): `dismissed_at = None` 저장 후 SSE `routine_rules_updated` 발행 (`Owner`/`Editor` 전용).
- 규칙 유형별 자동 복귀(평가 엔진 불변식):
  - `elapsed_interval`: 최신 기준(source) `Entry` 시각이 `dismissed_at` 이하인 동안 해제 유지; `dismissed_at` 이후 새 기준 `Entry`가 발생하면 자동 복귀.
  - `count_interval`: `dismissed_at` 이후 대상(target/리셋) `Entry`가 없는 동안 해제 유지; 리셋 `Entry`가 발생하면 자동 복귀.
  - `daily_window`: `dismissed_at`이 현재 발동 시간대 `[windowStartMs, windowEndMs)` 안에 있을 때만 해제 유지; 시간대 종료 후 다음 회차 시작 시 자동 복귀.
  - `consecutive_days`: 당일(로컬 날짜 일치) 또는 현재 휴식 사이클 종료 시 자동 복귀.
  - `daily_goal`: 기존 `오늘 해제`(`activated_date = null`) 흐름을 그대로 유지.
  - `temporary_guide`: `dismissed_at`이 설정되어 있으면 수동 복원하거나 만료될 때까지 해제 유지.
- 해제 유지 중인 규칙은 가이드 카드, 빠른 기록 배지, 제한 규칙 확인 모달에서 모두 억제된다.

### 활성시간대 외(대기 중) 규칙 노출
- `active_window_start` / `active_window_end`가 설정되어 현재 시각이 시간대 밖인 활성 규칙(`elapsed_interval`, `count_interval`, `temporary_guide`)을 일과 가이드 하단 접힌 영역에 대기 중 상태로 표시하고 다음 활성화 시각 안내를 포함한다.
- 일과 가이드 하단 접힌 영역은 **다음 규칙**, **이번 회차 해제됨(되돌리기/복원 버튼)**, **활성시간대 외(대기 중)** 항목을 함께 노출한다.

### 임시 가이드 일괄 정리 API
- 만료된 임시 규칙(`expires_at <= now`)을 일괄 삭제하는 REST 엔드포인트(`DELETE .../routine-rules/expired`)를 추가한다 (`Owner`/`Editor` 전용, 삭제 후 SSE `routine_rules_updated` 발행). 정규 영구 규칙과 아직 만료되지 않은 임시 규칙은 삭제 대상에서 제외한다.

### REST–MCP 공통 로직 공유
- 규칙 교차 필드 검증, 임시 규칙 생성/수정/삭제, 1회 해제/복원, SSE(`routine_rules_updated`) 발행 로직은 REST와 MCP가 공유하는 서비스/헬퍼 계층을 통해 중복 없이 처리한다.

### MCP 툴 계약 및 안전 경계
- **조회**: 규칙 조회 툴(`list_routine_rules` 등) 및 기존 `get_tracker_detail` 응답에 `dismissed_at`, `expires_at`, 임시/만료 여부를 포함한다.
- **쓰기 툴**:
  - `create_temporary_routine_guide`: `expires_at` 필수(과거 시각 거부). 간편 `temporary_guide` 및 기존 규칙 유형의 임시 등록 지원.
  - `update_temporary_routine_guide`: 대상 규칙이 임시 규칙(`expires_at IS NOT NULL`)인 경우에만 수정 허용; `expires_at`을 null로 제거하거나 과거 시각으로 설정하는 변경은 거부(또는 명확히 검증).
  - `delete_temporary_routine_guide`: 대상 규칙이 임시 규칙(`expires_at IS NOT NULL`)인 경우에만 삭제 허용.
  - `dismiss_routine_rule`: 정규·임시 규칙 모두 현재 회차 1회 해제 허용.
  - `restore_routine_rule`: 정규·임시 규칙 모두 해제 복원 허용.
- **안전 경계**: 정규 영구 규칙(`expires_at IS NULL`)에 대한 `update_temporary_routine_guide` / `delete_temporary_routine_guide` 호출은 오류를 반환하며 상태를 변경하지 않는다.
- **권한 및 실시간성**: 기존 `Tracker Role`(`Owner`/`Editor`만 쓰기, `Viewer`/외부인 거부)을 그대로 적용한다. 모든 쓰기 툴은 `readOnlyHint=False` 어노테이션을 부여하고 성공 시 `routine_rules_updated` SSE 이벤트를 발행한다. MCP 서버 instructions 문구를 읽기 전용에서 임시 가이드/1회 해제 조작 지원 안내로 갱신한다.

### 적용 범위 및 브라우저 지원
- 기존 일과 가이드 지원 `Category`(`babycare`, `general`) 모두 동일하게 적용한다.
- 프론트엔드는 저장소의 Baseline / 점진적 향상 브라우저 지원 정책을 준수한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 HTTP/JSON 계약, DB 마이그레이션 정합성, SSE 이벤트 발행, 사용자 관점의 UI 상호작용과 상태 전이를 검증한다.
- **사전 합의 테스트 심 (Pre-agreed Seams)**:
  1. **Backend REST API + SQLite/Alembic 심** (`TestClient` HTTP 요청/응답 + 인메모리/임시 SQLite + Alembic 마이그레이션 + SSE 브로커 구독):
     - *Catches*: DB 마이그레이션 정합성, `dismissed_at`/`expires_at`/`temporary_guide` 스키마·교차 필드 불변식, 만료 규칙 30개 상한 제외 계산, 일괄 정리 대상 필터링, `Tracker Role` RBAC(`Owner`/`Editor`/`Viewer`/외부인), `routine_rules_updated` SSE 이벤트 발행.
     - *Misses*: 프론트엔드 평가 엔진의 사이클 만료 계산, UI 상호작용 및 렌더링.
  2. **Backend MCP Streamable HTTP 심** (`TestClient` `/mcp` JSON-RPC 호출 + Bearer 인증 + SSE 브로커 검증):
     - *Catches*: MCP 툴 등록 및 입출력 스키마, 정규 영구 규칙 수정·삭제 차단 안전 경계, 임시 가이드 CRUD 및 1회 해제·복원 동작, `Tracker Role` RBAC 및 변경 시 SSE 브로드캐스트.
     - *Misses*: 외부 MCP 클라이언트 연동 UX 및 프론트엔드 화면 반영.
  3. **Frontend `TrackerShell` + `InMemoryTrackerTransport` 심** (Vitest + React Testing Library 기반 기록 탭·규칙 설정 탭 E2E 통합 테스트):
     - *Catches*: 1회 해제·복원 UI 흐름, 규칙 유형별 사이클 종료 시 자동 복귀, 제한 확인 모달 및 빠른 기록 배지 억제, 접힌 영역(다음 규칙·해제됨·활성시간대 외 대기) 표시, `+ 임시 가이드` 빠른 추가, 만료 가이드 자동 숨김 및 규칙 설정 `만료됨` 배지·재사용·일괄 정리.
     - *Misses*: 실제 HTTP/JSON 직렬화 불일치, SQLite/Alembic 마이그레이션, 실제 브라우저 레이아웃/CSS 시각 회귀.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드 루틴 규칙 REST API 및 Alembic 마이그레이션 통합 테스트
  - 백엔드 MCP Streamable HTTP 인증·권한·툴 호출 통합 테스트
  - 프론트엔드 `TrackerShell` + `InMemoryTrackerTransport` 기반 일과 가이드, 제한 규칙 확인 모달, 규칙 설정 통합 테스트

## Out of Scope (범위 제외 사항)

- 외부 플러그인 저장소(`jun-agy-plugins`, `plugins/family-time`)의 스킬·설정 수정
- MCP에서의 정규 영구 규칙 생성·수정·삭제, `Notice`·`Entry` 쓰기 툴
- 별도 API Key 권한 스코프 분리 및 MCP 전역 쓰기 토글 설정
- 대상 `Activity Type` 1회 기록 시 자동 종료되는 1회성 만료 조건 (만료는 `expires_at` 기준으로 통일)

## Further Notes (기타 참고사항)

- **시간대 처리**: DB에는 UTC(`TIMESTAMPTZ` / ISO8601)로 저장하고, 프론트엔드의 프리셋("오늘 자정", "내일", "3일" 등)은 사용자의 로컬 타임존 기준으로 계산해 UTC ISO 문자열로 전송한다.
- **권한 일관성**: `Viewer`는 기록 탭에서 1회 해제·복원·`+ 임시 가이드` 버튼이 노출되지 않으며, API 및 MCP에서 직접 호출해도 거부된다.
