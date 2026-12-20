# Spec: 활동 설정 통합·확장, 이전 기록 복사 및 타이머·타임라인 표시 개선

## Problem Statement (문제 정의)

1. **진행 중 타이머(`Active Timer`) 경과 시간 표시 불일치**: 현재 진행 중 타이머가 1시간 미만에서는 `MM:SS`(예: `18:17`)로, 1시간 이상에서는 `H시간 MM분 SS초`로 분기 표시되어 1시간 미만 경과 시간이 현재 시각과 혼동된다.
2. **타임라인에서 진행 중 상태 미구분**: 진행 중인 `Active Timer`가 타임라인 목록에 시작 시각(`HH:mm`)만 표시되어 일반 시점 기록과 구분되지 않는다.
3. **트래커 설정의 활동 관리 이원화 및 기본 활동 수정 불가**: 트래커 설정의 `활동 관리` 탭에서 기본(`built-in`) 활동 색상 설정과 커스텀(`custom`) 활동 유형 관리가 서로 다른 섹션으로 분리되어 있으며, 기본 활동은 색상 외에 이름·타이머 지원 여부·활성화(숨김/표시)·추가 입력 필드를 수정할 수 없다.
4. **반복 입력 활동의 매번 수동 입력 부담**: 스테로이드 연고(약 이름: `토피솔`)처럼 매번 동일한 세부 값과 메모를 기록하는 활동도 추가 시 매번 빈 상태로 생성되어 반복 수정이 필요하다.

## Solution (해결 방안)

1. **타이머 경과 시간 한국어 단위 통일**: 1시간 미만/이상 구분 없이 진행 중 타이머 경과 시간을 항상 한국어 단위(`0분 45초`, `18분 17초`, `1시간 05분 12초`)로 표시한다.
2. **타임라인 진행 중 배지 및 시간 범위 표시**: 진행 중인 타이머 항목의 시간 영역에 `HH:mm ~ 진행 중` 텍스트와 강조된 `진행 중` 배지를 표시한다(클릭 시 기존처럼 타이머 보정 시트 열림).
3. **활동 관리 통합(A안) 및 기본 활동 설정 확장**:
   - 기존 기본 활동 색상 설정과 커스텀 활동 유형 관리를 **하나의 통합 아코디언 목록(A안)**으로 통합하고, 상단에 `+ 새 활동 추가` 접이식 폼과 색상 추천/초기화 버튼을 배치한다.
   - 기본 활동에도 트래커별 이름, 타이머 지원 여부, 이전 기록 복사 여부, 대표/세부 색상, 활성화(숨김/표시), 추가 커스텀 필드를 수정할 수 있게 한다. 단, 통계·일과 규칙과 연결된 핵심 기본 필드는 `기본 필드 · 보호됨`(삭제 불가)으로 보호한다.
   - AI 복사 마크다운 생성 시에도 변경된 활동 이름과 기본 활동에 추가된 커스텀 필드 값이 함께 출력되도록 보완한다.
4. **추가 시 이전 기록 복사 설정**: 활동별로 `추가 시 이전 기록 복사` 옵션(기본 OFF)을 제공하고, ON인 활동은 새 `Entry` 생성 또는 `Active Timer` 시작 시 해당 `Tracker`의 가장 최근 비삭제 `Entry`에서 상세 필드(`details`)와 메모(`memo`)를 그대로 복사한다(시각은 현재 시각, 입력 모달이 열리는 활동은 모달에 미리 채움).

## User Stories (사용자 스토리)

1. As a Member, I want running Active Timers under 1 hour to display elapsed time in Korean units (e.g. `18분 17초`), so that I never confuse timer duration with clock time.
2. As a Member, I want running Active Timers in the timeline to show `HH:mm ~ 진행 중` with a highlighted `진행 중` badge, so that I can immediately distinguish ongoing activities from completed entries.
3. As an Owner or Editor, I want built-in and custom Activity Types managed in a single unified expandable list, so that I can configure all activities for my Tracker in one place.
4. As an Owner or Editor, I want to rename built-in Activity Types, toggle timer support, hide/show unused built-in activities, and attach extra custom fields per Tracker without affecting other Trackers, so that built-in activities adapt to our family's workflow.
5. As an Owner or Editor, I want core built-in fields to remain protected from deletion while extra custom fields can be added or removed freely, so that tracker statistics and routine rules stay reliable.
6. As a Member, I want AI copy output to reflect customized Activity Type names and additional custom fields on built-in activities, so that exported summaries include all recorded context.
7. As an Owner or Editor, I want to enable "copy previous entry on add" per Activity Type, so that repetitive activities (e.g. steroid ointment with medicine name `토피솔`) automatically reuse the latest entry's details and memo.
8. As a Viewer, I want read-only access to the updated timer/timeline display while remaining blocked from modifying Activity Type settings.

## Implementation Decisions (구현 결정사항)

### 1. 타이머 경과 시간 및 타임라인 진행 중 표시
- 진행 중 타이머 경과 시간 포맷터는 항상 한국어 단위를 사용한다:
  - 1시간 미만: `${minutes}분 ${pad2(seconds)}초` (예: `0분 45초`, `18분 17초`)
  - 1시간 이상: `${hours}시간 ${pad2(minutes)}분 ${pad2(seconds)}초` (예: `1시간 05분 12초`)
- 타임라인에서 `ended_at === null`이고 해당 `Activity Type`이 타이머를 지원하는 `Entry`는 시간 텍스트를 `${formatTimeHHmm(started_at)} ~ 진행 중`으로 렌더링하고, 강조된 `진행 중` 배지(시각적 펄스 점 포함)를 함께 표시한다. 클릭 동작은 기존과 동일하게 타이머 보정 시트를 연다.

### 2. 트래커별 기본 활동 오버라이드 및 통합 수정 계약 (ADR-0001 준수)
- 전역 기본 `Activity Type` 행(`tracker_id IS NULL`)은 불변성을 유지한다. 대신 `Tracker` 단위로 기본 활동 설정을 덮어쓰는 `TrackerActivityOverride` 엔티티(`(tracker_id, activity_type_id)` 유니크 제약)를 추가해 선택적 `name`, `supports_timer`, `is_active`, `copy_previous_entry`, `extra_field_schema`(JSON)를 저장한다.
- 커스텀 `Activity Type`에는 `copy_previous_entry` 불리언 컬럼(기본값 `false`)을 추가한다.
- **통합 수정 API 계약**: `PATCH /api/trackers/{tracker_id}/activity-types/{activity_type_id}`는 기본 활동(오버라이드 생성/갱신)과 커스텀 활동(직접 갱신) 모두를 처리한다(`Owner`/`Editor` 허용, `Viewer` `403`).
- 프로토타입(A안)에서 확정된 통합 활동 설정 페이로드 형태:
  ```json
  {
    "name": "수면",
    "supports_timer": true,
    "is_active": true,
    "copy_previous_entry": false,
    "color": "indigo",
    "subtype_colors": { "낮잠": "sky", "밤잠": "indigo" },
    "field_schema": [
      { "key": "sleep_place", "label": "수면 장소", "type": "select", "required": false, "options": ["아기침대", "안아서", "유모차"], "display_mode": "chip" }
    ]
  }
  ```
  *(출처: 승인된 Option A UI 프로토타입)*
- **핵심 기본 필드 보호 및 불변식**:
  - 기본 활동의 `field_schema` 오버라이드는 추가 커스텀 필드만 저장하며, 핵심 기본 필드 키(예: `sleep_type`, `side`, `amount_ml`, `diaper_type`, `bath_type`, `sets` 등)와 중복되는 키는 `422`로 거부한다.
  - 유효 `ActivityTypeSpec`은 핵심 기본 필드 + `extra_field_schema`를 병합해 구성하며, `Entry` 검증, `EntryFieldPreset` 검증, 입력 폼, 타임라인 요약, AI 복사에 공통으로 적용한다.
  - **안전 가드**: 해당 `Activity Type`에 실행 중인 `Active Timer`가 있는 상태에서 `supports_timer`를 `false`로 변경하려 하면 `409 Conflict`를 반환한다. `is_active: false`로 비활성화하면 퀵 액션과 신규 기록 생성에서 제외되지만 기존 타임라인 기록과 통계·일과 규칙 히스토리는 보존된다.

### 3. AI 복사 연동
- 육아·운동 전용 AI 복사 포매터가 전역 하드코딩 이름 대신 `Entry`의 유효 `Activity Type` 이름(`entry.name`)을 사용하고, 핵심 필드 출력 외에 추가 커스텀 필드 값이 존재하면 함께 출력하도록 보완한다. 메모(`entry.memo`)는 기존과 동일하게 유지한다.

### 4. 추가 시 이전 기록 복사 (`copy_previous_entry`)
- `copy_previous_entry`가 `true`인 `Activity Type`으로 직접 기록 생성, 직접 타이머 시작, 또는 빠른 기록 모달을 열 때 같은 `Tracker` 내 해당 `activity_type_id`의 가장 최근 비삭제 `Entry`에서 `details`와 `memo`를 복사한다(시작/종료 시각은 현재 시각 사용).
- 최근 기록 조회는 현재 타임라인 페이지네이션 범위 밖의 오래된 기록도 포함하도록 서버 API(또는 프리필/최근 기록 조회 엔드포인트)에서 제공한다.
- 복사할 `details`는 현재 유효한 `ActivityTypeSpec` 기준으로 필터링/정규화하여, 필드 스키마가 변경·삭제된 이후에도 검증 오류 없이 유효 필드만 안전하게 채운다. 이전 기록이 없으면 기존 기본값으로 동작한다.
- `copy_previous_entry`가 `true`일 때는 이전 기록 복사가 기본 자동 추천(`sleep_type`, 모유 `좌`/`우` 교대)보다 우선하며, `false`(기본값)일 때는 기존 동작을 그대로 유지한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부가 아닌 사용자·API 호출자 관점의 외부 관찰 동작을 검증한다(TDD Red-Green-Refactor 준수).
- **사전 합의된 테스트 심(Pre-agreed Seams)**:
  1. **Backend HTTP API Seam (FastAPI TestClient + 격리된 SQLite DB)**: Catches Alembic 마이그레이션, `Owner`/`Editor`/`Viewer` 권한 제어, `Tracker` 간 오버라이드 격리, 핵심 필드 키 충돌(`422`), `Active Timer` 진행 중 `supports_timer` 해제 차단(`409`), 병합 스키마 기반 `Entry`/프리셋 검증, 최근 기록 복사 조회 및 스키마 필터링, AI 복사 마크다운 출력 회귀 / Misses 클라이언트 UI 렌더링, CSS 스타일, 실시간 1초 타이머 틱.
  2. **Frontend Integration Seam (Vitest + React Testing Library + mock `TrackerTransport`)**: Catches 타이머 한국어 단위 포맷, 타임라인 `진행 중` 배지 및 시트 열기, 통합 `활동 관리`(A안) 아코디언 편집·저장, 기본 활동 추가 필드의 입력 폼/타임라인 요약 렌더링, `copy_previous_entry` 기반 직접 기록/타이머/모달 프리필 흐름 / Misses 실제 SQLite 마이그레이션 및 브라우저 CSS 레이아웃 세부.
- **참고할 기존 테스트 패턴**: 백엔드 API 테스트(`test_activity_type_colors`, `test_custom_activity_types`, `test_ai_copy_api`, `test_active_timers_and_sse`) 및 프론트엔드 통합 테스트(`ActiveTimersAndBanner`, `EntryTimeline`, `ActivityManagement`, `TrackerSettingsStoreIntegration`).

## Out of Scope (범위 제외 사항)

- 기본 활동의 핵심 필드(키, 타입, 기본 선택지) 자체를 수정하거나 삭제하는 기능
- 활동 비활성화 또는 추가 필드 삭제 시 과거 `Entry` 데이터 일괄 삭제/마이그레이션
- 필드 편집기 내 필드 순서 드래그 앤 드롭 재정렬

## Further Notes (기타 참고사항)

- `Tracker` A에서 기본 활동 이름·필드·활성화 상태를 수정하더라도 `Tracker` B에는 영향을 주지 않아야 한다.
- 브라우저 지원 및 폴백 정책(`GEMINI.md`)과 접근성(키보드 탐색, `aria-label`, `tabular-nums`) 기준을 준수한다.
