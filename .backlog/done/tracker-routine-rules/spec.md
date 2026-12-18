# Spec: 트래커 일과 규칙 (권장 식사 · 수면 시각 · 간식 제한)

## Problem Statement (문제 정의)

가족 구성원(`Member`)이 육아 `Tracker`에서 이전 식사나 수면 `Entry` 이후 경과 시간만 보고 "지금 먹여야 할 때인지", "낮잠 깨시가 지났는지", "지금 간식을 주면 저녁 식사·취침에 방해되는 시간인지"를 매번 머릿속으로 계산해야 합니다. 가족 구성원마다 기준 시간이 다르면 일과 리듬이 흔들리기 쉽고, 특히 간식 제한 시간대처럼 주의를 환기해야 하는 규칙을 앱 내에서 한눈에 파악하기 어렵습니다.

## Solution (해결 방안)

`Tracker` 단위로 범용 **일과 규칙(Routine Rule)** 목록을 서버 DB에 저장해 가족 구성원 전체가 실시간(SSE)으로 공유하고, 메인 기록 화면에 **방안 A** UI(상단 전용 **일과 가이드** 영역 + 빠른 기록 버튼 `권장`/`초과`/`제한` 배지 및 강조 링 연동, 기록 입력 자체는 비차단)를 통해 앱 내 실시간 시각적 강조를 제공합니다. `Owner`와 `Editor` 모두 `Tracker` 설정의 **`일과 규칙`** 서브탭에서 5종 추천 프리셋을 1클릭으로 추가하거나, 경과 시간·고정 시간대 규칙을 자유롭게 생성·편집·ON/OFF·순서 변경할 수 있습니다.

## User Stories (사용자 스토리)

1. As an `Owner` or `Editor`, I want to create, edit, toggle ON/OFF, reorder, and delete routine rules in `Tracker` settings (`일과 규칙` sub-tab) using either elapsed-time intervals or daily fixed time windows, so that family `Member`s share consistent daily guidance for meals, sleep, and snack restrictions.
2. As an `Owner` or `Editor`, I want to start from an empty rule list with 1-click recommended presets (`권장 식사`, `낮잠 깨시`, `밤잠 권장`, `저녁 간식 제한`, `식사 전 간식 제한`), so that unwanted alerts do not appear uninvited while common babycare patterns take one tap to set up.
3. As an `Owner` or `Editor`, I want elapsed-time rules to configure the reference timestamp (`시작 시각` vs `종료 시각(없으면 시작)`), an optional maximum bound, an optional daily active time window (e.g., `07:00~21:00`), and optionally separate highlighted target `Activity Type`s (e.g., source=식사, target=간식), so that night-time noise is avoided and cross-activity restrictions work naturally.
4. As an `Owner`, `Editor`, or `Viewer`, I want the main log view to show a compact collapsible upcoming-guidance summary during calm hours and highlighted `권장` / `초과` / `제한` cards when a rule triggers (re-evaluated automatically every minute), so that I can see what is due next at a glance.
5. As an `Owner` or `Editor`, I want matching quick-action buttons to display `권장` / `초과` / `제한` badges and highlight rings without blocking entry creation, so that I immediately spot which action to take or avoid while retaining full manual override.
6. As a `Member`, I want an active rule's highlight to be automatically suppressed while an `Active Timer` is running for its target `Activity Type`, so that ongoing sleep or feeding does not trigger redundant reminders.
7. As a `Member`, I want changes to routine rules, `Entry` logs, or `Active Timer`s made by another family `Member` to update my main view via SSE, so that everyone sees the same live guidance.
8. As a `Viewer` or `Editor`, I want `Tracker Role` boundaries strictly enforced—`Viewer` sees main guidance only without editing UI, `Editor` accesses only permitted `Tracker` settings tabs (`입력 프리셋`, `일과 규칙`) while `기본 · 권한` and `커스텀 활동` stay `Owner`-only, and unassigned `Member`s receive `404` on all endpoints.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `Subject`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`).
  - 단일 포트 FastAPI + SQLite(WAL, Alembic) + SSE 실시간 동기화 아키텍처([ADR-0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md))를 따릅니다.
- **데이터 모델 (`routine_rules` 테이블)**:
  - 컬럼: `id`, `tracker_id` (CASCADE, indexed), `name` (String 80, 공백 제거 후 비어 있지 않아야 함), `intent` (`'recommended' | 'restricted'`), `rule_type` (`'elapsed_interval' | 'daily_window'`), `source_activity_type_ids` (JSON `list[int]`), `target_activity_type_ids` (JSON `list[int]`), `anchor` (`'start' | 'end_or_start' | null`), `min_minutes` (`int | null`, `1..2880`), `max_minutes` (`int | null`, `min_minutes < max_minutes <= 2880`), `active_window_start` / `active_window_end` (`HH:MM | null`, 쌍으로 존재), `daily_start` / `daily_end` (`HH:MM | null`, `daily_start != daily_end`, 자정 넘김 허용), `message` (`String 160 | null`), `is_enabled` (Bool, default `True`), `display_order` (Int, default `0`), `created_by` / `updated_by` (`Member` FK, SET NULL), `created_at` / `updated_at`.
  - `Tracker`당 최대 30개 규칙 제한 (초과 시 `422` 반환).
  - 교차 검증 불변식:
    - `source_activity_type_ids`와 `target_activity_type_ids`의 모든 ID는 해당 `Tracker`에서 사용 가능한 활성 `Activity Type`(사전 정의 또는 해당 `Tracker` 커스텀)이어야 합니다.
    - `elapsed_interval`: `source_activity_type_ids` 1개 이상, `anchor`, `min_minutes` 필수 (`daily_start`, `daily_end`는 `null`). `active_window_start`/`end`는 둘 다 있거나 둘 다 `null`이어야 하며 동일 시각은 허용하지 않습니다.
    - `daily_window`: `daily_start`, `daily_end` 필수 (`source_activity_type_ids=[]`, `anchor`/`min_minutes`/`max_minutes`/`active_window_*`는 `null`).
- **API 계약 및 `Tracker Role` RBAC**:
  - `GET /api/trackers/{tracker_id}/routine-rules`: `Owner` / `Editor` / `Viewer` 허용, 미할당 `Member`는 `404`. `(display_order, id)` 순으로 반환.
  - `POST /api/trackers/{tracker_id}/routine-rules`: `Owner` / `Editor` 허용 (`Viewer` `403`). `display_order`는 기존 최대값 + 1.
  - `PATCH /api/trackers/{tracker_id}/routine-rules/{rule_id}`: `Owner` / `Editor` 허용 (`Viewer` `403`). 부분 수정 및 `is_enabled` 토글 지원.
  - `DELETE /api/trackers/{tracker_id}/routine-rules/{rule_id}`: `Owner` / `Editor` 허용 (`Viewer` `403`).
  - `PUT /api/trackers/{tracker_id}/routine-rules/reorder`: `Owner` / `Editor` 허용 (`Viewer` `403`). `{ rule_ids }`가 해당 `Tracker`의 전체 규칙 ID 집합과 일치하는지 검증 후 `0..N-1`로 일괄 갱신.
  - 모든 쓰기(`POST`/`PATCH`/`DELETE`/`PUT reorder`) 성공 시 해당 `Tracker`의 SSE 브로커로 `routine_rules_updated` 이벤트를 브로드캐스트합니다.
- **클라이언트 평가 상태 머신 (출처: 인터랙티브 프로토타입 `recommendation-ui-prototypes.html`, `tracker-settings-rules-prototype.html`)**:
  ```ts
  type RoutineRuleIntent = 'recommended' | 'restricted'
  type RoutineRuleType = 'elapsed_interval' | 'daily_window'
  type RoutineRuleAnchor = 'start' | 'end_or_start'
  type RoutineRuleStatus = 'inactive' | 'upcoming' | 'active' | 'overdue' | 'restricted'
  ```
  - 평가 시각은 클라이언트 로컬 타임존 기준이며, 1분 주기 자동 갱신 및 `Entry` / `Active Timer` / 규칙 변경 시 즉시 재평가합니다.
  - **억제 조건(`'inactive'`)**: `is_enabled === false`, `elapsed_interval`에서 `active_window` 밖이거나 기준 활동 기록이 없는 경우, 또는 규칙 대상(`target_activity_type_ids`, 비어 있으면 `source_activity_type_ids`) 중 `Active Timer`가 진행 중인 경우.
  - **`elapsed_interval` 전이**: 기준 활동의 최신 기록 시각(`anchor === 'start'`면 `started_at`, `'end_or_start'`면 `ended_at ?? started_at`)으로부터 경과 분을 계산합니다.
    - `elapsed < min_minutes`: `recommended` → `'upcoming'` (예정 시각 구간 표시), `restricted` → `'inactive'`.
    - `min_minutes <= elapsed` (및 `max_minutes === null` 또는 `elapsed <= max_minutes`): `recommended` → `'active'`, `restricted` → `'restricted'`.
    - `max_minutes !== null && elapsed > max_minutes`: `recommended` → `'overdue'`, `restricted` → `'inactive'`.
  - **`daily_window` 전이**: 현재 로컬 시각이 `daily_start..daily_end`(자정 넘김 `start > end` 포함) 안이면 `recommended` → `'active'`, `restricted` → `'restricted'`, 밖이면 `'inactive'`.
  - **빠른 기록 버튼 배지 우선순위**: 동일 버튼에 여러 규칙이 겹칠 경우 `restricted` > `overdue` > `active` 순으로 우선 표시합니다 (`upcoming`, `inactive`는 버튼 배지 없음).
- **UI 결정 (프로토타입 방안 A 및 설정 프로토타입 확정)**:
  - **메인 기록 화면 (방안 A)**: 경과 요약 배너 아래에 전용 **일과 가이드** 영역을 배치하고, 평상시에는 접기/펼치기 가능한 다음 권장 1줄 요약을, 조건 도달 시 `권장`/`초과`/`제한` 색상 카드를 표시합니다. 동시에 빠른 기록 버튼에도 `권장`/`초과`/`제한` 배지와 강조 링을 연동하며 입력은 차단하지 않습니다. `Owner` / `Editor`는 가이드 영역에서 `일과 규칙` 설정으로 바로 이동할 수 있습니다.
  - **`Tracker` 설정 (`일과 규칙` 서브탭)**: `Owner`는 4개 탭(`기본 · 권한`, `커스텀 활동`, `입력 프리셋`, `일과 규칙`), `Editor`는 2개 탭(`입력 프리셋`, `일과 규칙`)에 접근합니다. 초기 비어 있는 상태에서 5종 추천 프리셋 1클릭 추가, 규칙 목록(ON/OFF 토글, `↑`/`↓` 순서 변경, 편집, 삭제), 동적 생성/편집 모달과 실시간 미리보기 카드를 제공합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 `Tracker Role` RBAC, 서버 스키마 교차 검증, SSE 브로드캐스트, 클라이언트 평가 상태 전이, 방안 A 메인 UI 및 `Tracker` 설정 동적 폼의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API & SSE boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches `Tracker Role` RBAC(`Owner`/`Editor` 쓰기 vs `Viewer` `403` vs 미할당 `404`), 경과/고정 시간대 스키마 교차 검증(`HH:MM`, `min < max`, 타 `Tracker`/비활성 `Activity Type` 거부, 30개 상한), ON/OFF 토글 및 `reorder` 영속성, 규칙 변경 시 SSE `routine_rules_updated` 브로드캐스트 / Misses 클라이언트 로컬 타임존 자정 넘김 평가 및 모바일 좁은 화면의 배지·카드 레이아웃.
  - `Frontend App/Tracker Page boundary (Vitest + React Testing Library with mocked HTTP & fake timers)`: Catches 일과 규칙 평가 상태 전이(`upcoming`/`active`/`overdue`/`restricted`/적용 시간대/자정 넘김/`Active Timer` 억제/1분 주기 갱신), 메인 화면 방안 A 렌더링(일과 가이드 카드 + 접기/펼치기 예정 요약 + 빠른 기록 배지 우선순위 및 입력 비차단), `Tracker` 설정 `일과 규칙` 탭의 `Owner`/`Editor` 역할별 탭 노출·1클릭 프리셋·동적 생성/편집 모달·실시간 미리보기·토글/순서/삭제 및 메인 화면 연동 / Misses 실제 SQLite 마이그레이션 제약 오류 및 실기기 터치·스크롤 감각.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드의 역할별 SQLite/TestClient + SSE 테스트 패턴과 프론트엔드의 `App` 레벨 Vitest + RTL HTTP 목 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- OS / 브라우저 백그라운드 웹 푸시 알림 및 알림 사운드
- 일일 누적 횟수 또는 누적 용량 기반 목표/제한 규칙 (예: "하루 간식 2회 초과 시 제한")
- `Tracker` 생성 시 기본 일과 규칙 자동 시드
- `Member` 개인별 비공개 일과 규칙
- 제한 시간대 중 `Entry` 기록 입력 강제 차단

## Further Notes (기타 참고사항)

- 기존 규칙이 참조하던 커스텀 `Activity Type`이 추후 비활성화되더라도 메인 화면의 규칙 조회·평가가 오류 없이 동작하도록 알 수 없는/비활성 ID를 안전하게 무시하고, 설정 화면에서 해당 상태를 안내합니다.
