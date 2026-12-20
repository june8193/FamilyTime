# Spec: 운동 트래커 기록 측정, 일일 목표 루틴 가이드 및 탭 제목 개선

## Problem Statement (문제 정의)

1. **퍼포먼스 테스트(`기록 측정`) 분리 추적 부재**: 운동(`workout`) 카테고리에서 푸시업 최대 반복수, 턱걸이 최대, 1RM, 플랭크 유지시간 같은 주기적 퍼포먼스 테스트를 기록할 때 기존 `근력 운동`(`strength`)을 사용하면 일상 훈련의 세트·볼륨 통계와 섞여 추이 파악이 어렵고, 종목·단위별 누적 최고 기록(PR)을 한눈에 확인할 수 없다.
2. **즉흥적 하루 루틴 가이드(`일일 목표`) 부재**: GTG(Grease the Groove)처럼 미리 요일을 고정하지 않고 하고 싶은 날에만 켜서 오늘 채워야 할 목표 세트 수나 기록 건수를 안내받는 하루 루틴 가이드가 없다.
3. **PC 브라우저 탭 식별 어려움**: PC에서 여러 트래커를 탭으로 열어 두고 사용할 때 브라우저 탭 제목(`document.title`)이 항상 `FamilyTime`으로 고정되어 있어 현재 보고 있는 트래커나 화면을 구분하기 어렵다.

## Solution (해결 방안)

1. **`workout` 기본 활동 유형 `기록 측정`(`benchmark`) 추가 및 PR 통계 연동**:
   - 즉시 기록(타이머 없음) 방식의 `기록 측정` 기본 활동 유형을 추가하고, 조회 기간 필터와 무관하게 전체 누적 기준으로 종목(+단위)별 최고 기록(PR), 최근 측정값, 직전 대비 변화량을 보여주는 `종목별 기록 측정(PR)` 통계 카드와 AI 운동 복사 포맷을 제공한다.
2. **`일과 규칙(RoutineRule)` 확장 (`일일 목표` + 텍스트 필터 + 오늘 원탭 활성화)**:
   - 기존 `일과 규칙`에 `일일 목표`(`daily_goal`) 규칙 유형과 텍스트 필드(`exercise_name` 등) 일치 필터를 추가한다.
   - 홈 `일과 가이드`에서 대기 중인 `일일 목표` 칩을 원탭으로 오늘 하루만 활성화(DB `activated_date` 영속 + SSE 동기화, 로컬 자정 경과 시 자동 해제)하고, 진행률과 목표 달성 시 `완료` 배지 전환을 제공한다.
3. **동적 브라우저 탭 제목(`document.title`)**:
   - 선택된 `Tracker` 이름과 현재 화면(트래커 화면, 앱 설정, 법적 고지, 비로그인/로딩/트래커 없음)에 맞춰 `document.title`을 즉시 동기화한다.

## User Stories (사용자 스토리)

1. As a Member using FamilyTime on PC, I want the browser tab title to show `FamilyTime - {Tracker Name}` (and `FamilyTime - 앱 설정`, `FamilyTime - 개인정보처리방침`, `FamilyTime - 이용약관`, or `FamilyTime` when appropriate), so that I can distinguish open tabs immediately.
2. As a Member using a workout Tracker, I want a built-in `기록 측정` (`benchmark`) Activity Type with instant logging (`exercise_name`, `metric_value`, `unit`, `memo`) and input presets, so that I can log periodic performance tests separately from regular strength training.
3. As a Member reviewing workout stats, I want an all-time `종목별 기록 측정(PR)` summary card showing each exercise+unit's best record, latest measurement, and delta from the previous test (independent of the selected date range), plus AI copy inclusion, so that I can track long-term progress across 2–4 week test intervals.
4. As a Tracker Owner or Editor, I want to filter Routine Rules by text detail fields such as `exercise_name` (trimmed, case-insensitive exact match), so that I can distinguish `푸시업` and `풀업` rules within the same `근력 운동` Activity Type.
5. As a Tracker Owner or Editor, I want to create `일일 목표` (`daily_goal`) Routine Rules specifying a target count and counting unit (`sets` or `entries`), so that I can prepare reusable daily targets like `푸시업 GTG (6세트)` or `풀업 훈련 (5세트)`.
6. As a Tracker Owner or Editor, I want to activate or deactivate a `daily_goal` rule for today only with one tap from the home Routine Guide section, synced across PC and mobile via server storage and SSE and automatically reset after local midnight, so that I can decide on the spot which routine to run today.
7. As a Member running an active `daily_goal` routine, I want the home Routine Guide card to show live progress and remaining count (e.g., `2 / 6세트 · 4세트 남음`) and switch both the guide card badge and quick-action button badge from `권장` to `완료` when the goal is met, so that I get clear completion feedback for the rest of the day.
8. As a Tracker Viewer, I want to see active daily-goal progress and completed badges in read-only mode without seeing activation or deactivation controls, so that Tracker Role permissions are respected.

## Implementation Decisions (구현 결정사항)

### 1. 동적 브라우저 탭 제목 (`document.title`)
- 활성 트래커 화면(기록 타임라인, 요약/통계, 트래커 설정): `FamilyTime - {tracker.name}`
- 앱 설정 화면: `FamilyTime - 앱 설정`
- 법적 고지 페이지: `/privacy`는 `FamilyTime - 개인정보처리방침`, `/terms`는 `FamilyTime - 이용약관`
- 로딩 중, 비로그인, 접근 거부(403), 선택된 트래커 없음 상태: `FamilyTime`
- 로그아웃, 언마운트, 트래커 전환 또는 트래커 이름 수정 시 즉시 `document.title`이 동기화되어야 한다.

### 2. `workout` 기본 활동 유형 `기록 측정` (`benchmark`, ADR-0001 준수)
- **Alembic 마이그레이션 시드**:
  - `category = "workout"`, `code = "benchmark"`, `name = "기록 측정"`, `source_type = "built-in"`, `supports_timer = False`, `is_active = True`, `display_order = 4`
- **필드 스펙 (`ActivityTypeSpec`)**:
  - `exercise_name`: `text`, 필수, 최대 120자, 입력 프리셋 지원
  - `metric_value`: `number`, 필수, `min_value = 0`
  - `unit`: `select`, 필수, 선택지 `("회", "kg", "초", "분", "km", "m")`
  - 기본 `Entry` `memo` 필드 지원 (선택)
- **운동 통계 & AI 운동 복사**:
  - `benchmark` 기록은 `workout_count` 및 `active_days`에 반영하되, `strength` 세트 수·총 볼륨 통계는 왜곡하지 않는다.
  - 운동 통계 응답에 조회 기간 필터와 무관하게 해당 트래커의 **삭제되지 않은 전체 `benchmark` 기록**을 집계한 `benchmarks` 목록을 추가한다.
  - `(정규화된 exercise_name, unit)` 단위로 그룹화한다(앞뒤 공백 제거 + 소문자 정규화 키, 표시명은 가장 최근 기록의 표기 사용).
  - 각 항목은 `exercise_name`, `unit`, `best_value`, `best_date`, `latest_value`, `latest_date`, `previous_value`(또는 `delta: float | None`), `test_count`를 포함한다.
  - AI 운동 복사 마크다운에 `기록 측정` 내역을 포함한다.

### 3. `RoutineRule` 텍스트 필터 및 `daily_goal` 규칙
- **DB 스키마 확장**:
  - `routine_rules` 테이블에 nullable `target_unit` (`"sets" | "entries"`) 및 nullable `activated_date` (`YYYY-MM-DD`, 길이 10 문자열) 컬럼을 추가한다.
- **텍스트 필드 필터 지원**:
  - `source_activity_filters`(및 적용 가능한 `target_activity_filters`)에서 `select` 필드뿐 아니라 `ActivityTypeSpec`에 정의된 `text` 필드(예: `exercise_name`) 필터를 허용한다.
  - 서버 검증 시 공백이 아닌 문자열이며 해당 필드의 `max_length`를 넘지 않는지 검사한다.
  - 엔트리 매칭 시 앞뒤 공백을 제거한 뒤 대소문자 구분 없는 완전 일치(trimmed case-insensitive equality)로 판별한다.
- **`daily_goal` 규칙 불변식 (Invariants)**:
  - `intent = "recommended"` 고정
  - `source_activity_type_ids` 최소 1개 이상 필수, `target_activity_filters` 비어 있음
  - `target_count` 1~99 사이 정수 필수
  - `target_unit`은 `"sets"` 또는 `"entries"` 필수
  - `activated_date`는 선택(`null` 또는 `YYYY-MM-DD` 형식의 유효한 날짜)
  - `anchor`, `min_minutes`, `max_minutes`, `active_window_start`, `active_window_end`, `daily_start`, `daily_end`, `max_consecutive_days`, `rest_days`는 모두 `null`이어야 한다.
- **활성화 / 해제 및 동기화**:
  - `Owner` 또는 `Editor`만 `RoutineRule` PATCH를 통해 `activated_date`를 오늘 로컬 날짜(`YYYY-MM-DD`)로 설정(활성화)하거나 `null`로 설정(해제)할 수 있다.
  - 변경 시 `routine_rules_updated` SSE 이벤트를 발행해 PC·모바일 간 즉시 동기화한다.
- **평가 및 배지 상태 머신**:
  - `!is_enabled`이거나 `activated_date !== todayLocalDateKey`이면 비활성(대기) 상태로 평가한다.
  - `activated_date === todayLocalDateKey`인 경우, `started_at`의 로컬 날짜가 `todayLocalDateKey`와 일치하고 필터 조건에 맞는 비삭제 `Entry`를 집계한다.
    - `target_unit === "sets"`: 각 `Entry`의 `details.sets` 배열 길이를 합산한다(`sets`가 없거나 비어 있으면 1건당 1로 폴백).
    - `target_unit === "entries"`: 매칭되는 `Entry` 건수를 합산한다.
  - 상태 전이:
    - `currentCount < targetCount` → `active` (`권장` 배지, 남은 수량 `targetCount - currentCount` 안내)
    - `currentCount >= targetCount` → `completed` (`완료` 배지, 오늘 하루 완료 카드로 유지 표시)
  - 빠른 기록 버튼 배지 우선순위: `restricted > overdue > active > completed`.
  - 홈 `일과 가이드` UI:
    - `Owner` / `Editor`에게 대기 중(`activated_date !== todayLocalDateKey`)인 활성(`is_enabled`) `daily_goal` 규칙을 `+ {rule.name}` 원탭 활성화 칩으로 노출한다.
    - 활성화·완료 상태의 `daily_goal` 카드에는 `Owner` / `Editor`용 원탭 `오늘 해제` 동작을 제공한다.
    - `Viewer`에게는 활성화/해제 컨트롤을 노출하지 않고 진행률과 배지만 읽기 전용으로 표시한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항이 아닌 사용자·클라이언트 관점의 외부 관찰 동작(HTTP 상태·응답 스키마·SSE 이벤트·UI 렌더링 및 상호작용)을 검증한다.
- **핵심 테스트 심 (Pre-agreed Seams)**:
  1. **Backend HTTP API 통합 심 (FastAPI `TestClient` + 격리 SQLite + Alembic 마이그레이션)**:
     - Catches: 마이그레이션 시드/컬럼 누락, `benchmark` Entry 및 `daily_goal`/텍스트 필터 검증 오류, RBAC 권한 위반, 전체 누적 PR 통계 및 AI 복사 포맷 계산 오류, SSE 브로드캐스트 누락.
     - Misses: 브라우저 DOM 렌더링·레이아웃, 클라이언트 로컬 자정 경계 및 `document.title` 갱신.
  2. **Frontend `App` / `TrackerShell` 통합 심 (Vitest + Testing Library + `InMemoryTrackerTransport`)**:
     - Catches: 트래커/뷰 전환 시 `document.title` 동기화, `기록 측정` 모달·타임라인·프리셋·PR 카드 렌더링, `일일 목표` 규칙 설정 및 홈 원탭 활성화/해제·진행률·`완료` 배지 전환, `Viewer` 읽기 전용 제어.
     - Misses: 실제 FastAPI HTTP 직렬화·SQLite 영속성 및 실네트워크 SSE 재연결.
- *(위 심 목록은 사용자 승인을 완료한 `/ticket-runner`의 사전 합의된 심(Pre-agreed Seams)으로 사용된다.)*
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드: 기존 workout 활동·통계·AI 복사 API 테스트, routine rules CRUD·검증 테스트 스위트
  - 프론트엔드: 기존 App/TrackerShell 통합 테스트, WorkoutLogging/WorkoutStatsAndAiCopy 테스트, RoutineRulesSettings/RoutineRulesGuide 테스트 스위트

## Out of Scope (범위 제외 사항)

- 신체 지표(체중, 체지방률, 근육량 등) 전용 추이 차트 및 목표 관리
- `일일 목표` 규칙의 요일별·주기별 자동 스케줄링
- 총 반복 횟수(reps) 또는 총 볼륨(kg) 기반 목표 집계
- 낮을수록 좋은 기록(예: 달리기 시간)을 위한 최소값 기준 PR 정렬 토글

## Further Notes (기타 참고사항)

- **실전 운영 가이드 (GTG 기준)**:
  1. 2~4주 간격으로 컨디션이 좋은 날 실패 지점(또는 폼이 무너지기 직전)까지 테스트한 결과를 `기록 측정`으로 남긴다(예: `푸시업 · 30회`).
  2. 최근 PR의 50~60% 수준(예: 15~18회)을 `푸시업 GTG` `일일 목표` 규칙의 안내 메시지로 적어둔다.
  3. GTG를 진행할 날 홈 `일과 가이드`에서 `+ 푸시업 GTG`를 원탭으로 켜고, 틈날 때마다 `근력 운동`으로 1세트씩 기록한다. 필요 시 기존 `경과 시간` 규칙(종목명 필터 포함)과 조합해 세트 간 최소 휴식 시간도 함께 안내받을 수 있다.
- **타임존·로컬 날짜 주의사항**: `daily_goal`의 `activated_date`와 오늘 `Entry` 집계는 브라우저 로컬 타임존(`YYYY-MM-DD`)과 일치해야 하며, 백엔드/프론트엔드 테스트에서 자정 경계 및 타임존 변환을 명시적으로 검증한다.
