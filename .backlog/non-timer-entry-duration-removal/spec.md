# Spec: 비타이머 활동 유형 기록의 소요시간 제거 및 기존 데이터 보정

## Problem Statement (문제 정의)

`supports_timer = False`인 비타이머 활동 유형(Activity Type: 예. 기저귀, 이유식, 분유 등)의 기록(Entry)을 생성하면 백엔드는 진행 중 타이머(Active Timer, `ended_at IS NULL`)와 구분하기 위해 `ended_at = started_at`으로 저장한다. 이후 가족 구성원(Member)이 상세 화면에서 해당 기록의 `시작 시각(started_at)`을 과거로 수정해 저장하면, 화면에는 종료 시각 입력 필드가 숨겨져 있음에도 기존 `ended_at`이 클라이언트 드래프트(draft)에 남아 PATCH 요청으로 함께 전송된다. 백엔드가 비타이머 활동 유형에 대해 전달된 `ended_at`을 그대로 수용하면서 `ended_at != started_at` 상태로 저장되고, 그 결과 타임라인·상세 모달·AI 일과 복사에서 의도치 않은 구간 및 소요시간(예: `06:30 ~ 09:30 (3시간)`)이 노출된다. 반대로 `시작 시각`을 기존 `ended_at`보다 뒤로 수정하면 `ended_at < started_at` 검증 오류가 발생한다.

## Solution (해결 방안)

1. **백엔드 불변식 강제**: `supports_timer == False`인 모든 활동 유형(기본 제공 및 커스텀)의 기록 생성·수정 시 요청 페이로드의 `ended_at` 유무·값과 무관하게 항상 `ended_at = started_at`으로 정규화한다.
2. **1회성 Alembic 데이터 마이그레이션 (`0012`)**: 서버 기동 시 WAL 안전 백업을 수행한 뒤 자동으로 1회 실행되는 데이터 마이그레이션을 추가하여, 기존 DB에 남아 있는 비타이머 활동 유형의 잘못된 `ended_at` 값을 `started_at`으로 일괄 보정한다.
3. **프론트엔드 드래프트·직렬화 및 UI 정리**: 비타이머 활동 유형(`supportsTimer === false`)에서는 상세 모달 드래프트와 PATCH 페이로드에 `endedAt`을 보관·전송하지 않고 `소요 시간:` 표시를 숨기며, 타임라인에서도 방어적으로 단일 시각(`HH:mm`)만 렌더링한다. 타이머 활동 유형(수면, 모유수유 등)의 기존 동작은 그대로 유지한다.

## User Stories (사용자 스토리)

1. As a Member (가족 구성원), I want to edit the `started_at` of a non-timer Activity Type Entry to an earlier or later time without retaining a stale `ended_at` or triggering validation errors, so that point-in-time records never display bogus durations.
2. As a Member (가족 구성원), I want existing non-timer Entries in the timeline, detail modal, and AI daily copy to stop showing unintended time ranges and durations after deployment, so that historical records accurately reflect point-in-time care events.
3. As a Member (가족 구성원), I want timer-capable Activity Types (e.g., 수면, 모유수유, custom timer types) to keep full start/end editing, live duration display, and Active Timer transitions, so that timer-based tracking works unchanged.
4. As a System Admin (시스템 관리자), I want the existing database records to be corrected automatically once on server startup after a pre-migration WAL backup, so that no manual database intervention is required.

## Implementation Decisions (구현 결정사항)

- **백엔드 `EntryLedger` 불변식**:
  - `supports_timer == False`인 활동 유형(기본 제공·커스텀 모두)에 대해 `create_entry` 및 `update_entry`는 페이로드의 `ended_at`이 생략되었거나 `None`이거나 non-null 값이 전달되더라도 항상 `ended_at = started_at`으로 정규화한다.
  - 따라서 비타이머 기록의 `started_at`을 과거 또는 미래로 수정할 때 `ended_at < started_at` 오류가 발생하지 않으며 `ended_at == started_at` 불변식이 유지된다.
  - `supports_timer == True`인 활동 유형은 기존의 `started_at <= ended_at` 범위 검증과 `ended_at IS NULL` 기반 Active Timer 상태 전이 규칙을 그대로 유지한다.
- **1회성 Alembic 데이터 마이그레이션 (`0012`)**:
  - `0011_tracker_activity_color_overrides`를 선행 리비전(`down_revision`)으로 하는 `0012` 마이그레이션을 추가한다.
  - `activity_types`와 조인하여 `supports_timer = 0`이고 `ended_at IS NULL OR ended_at != started_at`인 모든 `entries` 행(소프트 삭제된 기록 포함)을 `ended_at = started_at`으로 업데이트한다. `supports_timer = 1`인 기록은 변경하지 않는다.
  - 데이터 정규화 마이그레이션이므로 `downgrade()`는 no-op으로 두며, 롤백이 필요할 경우 기동 시 자동 생성되는 `familytime_pre_migration` WAL 백업 파일을 사용한다.
  - 서버 기동 시 `run_startup_migrations_with_backup`을 통해 `alembic_version` 기준으로 1회만 자동 실행되며 이후 재시작 시에는 건너뛴다.
- **프론트엔드 드래프트·직렬화 및 UI**:
  - `hydrateEntryDraft` 및 `serializeEntryDraftPayload`는 `supportsTimer === false`인 경우 `endedAt`을 빈 문자열로 유지하고 PATCH/POST 요청에 `ended_at: null`을 전달한다.
  - `EntryFieldsSection`은 `supportsTimer === false`일 때 종료 시각 입력란뿐 아니라 `소요 시간:` 표시도 렌더링하지 않는다.
  - `EntryTimeline`은 해당 기록의 활동 유형이 `supports_timer === false`인 경우 `ended_at !== started_at`이더라도 방어적으로 단일 시각(`HH:mm`)만 표시한다.
  - 프론트엔드 인메모리 테스트 트랜스포트(`inMemoryTrackerTransport`)도 백엔드와 동일하게 비타이머 활동 유형의 생성·수정 시 `ended_at = started_at` 정규화를 미러링한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부가 아니라 HTTP API·DB 마이그레이션 결과 및 UI 컴포넌트 외부 관찰 동작을 검증한다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `백엔드 Entries HTTP API & Alembic 기동 마이그레이션 (POST/PATCH /api/trackers/{id}/entries, run_startup_migrations_with_backup)`: Catches 비타이머 활동 유형의 기록 생성·수정(과거/미래 시각 변경 포함) 시 `ended_at != started_at` 잔존 또는 422 오류, 마이그레이션 후 비타이머 기록의 소요시간 잔존, 타이머 활동 기록(수면·모유수유) 손상 회귀 / Misses 프론트엔드 상세 모달·타임라인 렌더링 및 클라이언트 PATCH 페이로드 직렬화 동작.
  - `프론트엔드 기록 상세·타임라인 UI (EntryDetailModal, EntryTimeline, activityCatalog draft/직렬화)`: Catches 비타이머 활동 상세 모달에서 시작 시각 변경 시 숨겨진 `endedAt`이 PATCH에 포함되거나 `소요 시간:`이 표시되는 버그, 타임라인에 비타이머 구간·소요시간이 노출되는 버그, 타이머 활동의 종료 시각·소요시간 표시 회귀 / Misses 실제 SQLite DB 마이그레이션 및 백엔드 SQL 정규화 동작.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드 Entries API 통합 테스트 및 기동 마이그레이션·WAL 백업 테스트
  - 프론트엔드 `EntryDetailModal`, `EntryFieldsSection`, `EntryTimeline`, `activityCatalog` 단위·컴포넌트 테스트

## Out of Scope (범위 제외 사항)

- 커스텀 활동 유형의 `supports_timer` 설정을 사후에 변경할 때 기존에 저장된 기록들을 소급 변환하는 기능
- 진행 중 타이머(Active Timer)의 시작·종료·취소 흐름 변경

## Further Notes (기타 참고사항)

- [ADR-0001](../../docs/adr/0001-hybrid-entry-json-schema.md)의 단일 `entries` 테이블 구조를 유지하며, `ended_at IS NULL AND deleted_at IS NULL` 부분 유니크 인덱스는 계속 Active Timer 전용으로 예약된다.
- AI 일과 복사 및 통계 집계는 `ended_at == started_at`인 기록에 대해 소요시간을 출력하지 않으므로, 백엔드 정규화와 데이터 마이그레이션이 적용되면 후속 출력도 자동으로 정리된다.
