# Spec: 원탭 즉시 기록 및 타임라인 상세 모달 편집 (Direct Entry & Timeline Modal)

## Problem Statement (문제 정의)

현재 가족 구성원(`Member`)이 빠른 기록 바에서 `Activity Type` 버튼을 누르면 매번 신규 입력 모달(`EntryFormSheet`)이 먼저 열려, 세부 값을 입력할 필요가 없거나 일단 현재 시각으로 바로 남기고 싶은 상황에서도 모달 확인 및 `저장` 버튼을 한 번 더 눌러야 합니다. 특히 모바일 한 손 조작 환경에서 분유·기저귀·수면·모유 같은 빈번한 일상 `Entry`를 즉시 기록하거나 `Active Timer`를 바로 시작할 때 불필요한 단계가 발생합니다.

## Solution (해결 방안)

빠른 기록 바에서 `Activity Type`을 클릭하면 입력 모달을 띄우지 않고 즉시 `Entry`를 타임라인에 추가(비타이머 항목)하거나 `Active Timer`를 바로 시작(타이머 지원 항목)합니다. 세부 필드·시각·메모를 입력하거나 수정하고 싶을 때는 타임라인에 추가된 `Entry`를 클릭해 기존 상세 모달(진행 중 `Active Timer`인 경우 타이머 보정·종료 시트)에서 편집할 수 있도록 흐름을 일원화합니다. 또한 `memo` 및 커스텀 `Activity Type`의 필수 입력 제약을 완화하여 빈 상태로 즉시 기록한 뒤 필요한 값만 부분 수정할 수 있게 합니다.

## User Stories (사용자 스토리)

1. As an `Editor` or `Owner`, I want tapping a non-timer `Activity Type` in the quick action bar to immediately create an `Entry` at the current time on the timeline without opening a form modal, so that one-handed logging takes a single tap.
2. As an `Editor` or `Owner`, I want tapping a timer-supported `Activity Type` (`supports_timer: true`) in the quick action bar to immediately start an `Active Timer` when none is running, so that sleep, breastfeeding, and custom timed activities begin tracking in one tap.
3. As an `Editor` or `Owner`, I want tapping a timer-supported `Activity Type` that already has a running `Active Timer` to open that timer's correction/stop sheet directly, so that I can adjust or stop it without hitting a conflict error.
4. As an `Editor` or `Owner`, I want immediate creation to apply natural automatic defaults (`sleep`: time-of-day `낮잠`/`밤잠`, `breastfeeding`: opposite of last side `좌`/`우`, `diaper`: `소변`) while leaving `formula` (`amount_ml`) and all other activity details empty, so that stats are never polluted by guessed quantities.
5. As an `Editor` or `Owner`, I want `memo` and custom `Activity Type`s with `required` fields to allow empty creation and empty updates (while still validating types/options when values are provided), so that I can log immediately and later adjust only timestamps or partial fields in the detail modal without being blocked.
6. As an `Editor` or `Owner`, I want the quick action bar to prevent duplicate submissions while a request is in flight without showing noisy success toasts, and only show an alert toast on failure, so that rapid logging feels instant and clean.
7. As an `Editor` or `Owner`, I want tapping a recorded `Entry` in the timeline to open the detail modal for editing fields/timestamps/memo (and tapping an ongoing `Active Timer` row in the timeline to open the `Active Timer` sheet consistently with the timer banner), so that post-hoc detail entry is unified and predictable.
8. As a `Viewer`, I want quick action buttons to remain disabled and detail/timer modals to stay read-only, so that `Tracker Role` boundaries are preserved.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `Subject`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`).
  - 기존 하이브리드 `Entry` + JSON `details` 스키마([ADR-0001](../../docs/adr/0001-hybrid-entry-json-schema.md)) 및 단일 포트 SSE 실시간 동기화([ADR-0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md))를 그대로 유지합니다.
- **빠른 기록 바 클릭 동작 계약**:
  - **비타이머 활동 (`supports_timer: false`)**: `POST /api/trackers/{tracker_id}/entries`를 호출해 `started_at = now` (ISO UTC), `ended_at = null`(백엔드가 `started_at`으로 정규화), `memo = null`, 기본 정책에 따른 `details`로 `Entry`를 즉시 생성합니다.
  - **타이머 지원 활동 (`supports_timer: true`)**:
    - 현재 클라이언트 상태에 해당 `activity_type_id`의 진행 중 `Active Timer`가 이미 존재하면 즉시 해당 타이머의 보정·종료 시트를 엽니다.
    - 진행 중 타이머가 없으면 `POST /api/trackers/{tracker_id}/timers/start`를 호출해 `started_at = now`, `memo = null`, 기본 정책에 따른 `details`로 `Active Timer`를 즉시 시작합니다.
    - 동시 요청 경합으로 `409 Conflict`가 반환되면 `Tracker` 데이터를 새로고침하고 경고 토스트를 표시합니다.
- **즉시 생성 시 기본값(Prefill) 정책**:
  - `sleep` (수면): `{ sleep_type: "밤잠" | "낮잠" }` (로컬 시각 `19:00~05:00`이면 `밤잠`, 그 외 `낮잠`).
  - `breastfeeding` (모유): `{ side: "좌" | "우" }` (`prefill.breastfeeding_last_side`의 반대편, 직전 기록이 없으면 `좌`).
  - `diaper` (기저귀): `{ diaper_type: "소변" }`.
  - `formula` (분유) 및 나머지 사전 정의 유형(`baby_food`, `medication`, `hospital`, `bath`, `memo`)과 커스텀 `Activity Type`: `details = {}`, `memo = null` (직전 분유량 등 추정 수치 자동 채움 없음).
- **필수 입력 제약 완화 (생성 `POST` · 수정 `PATCH` 공통)**:
  - 백엔드: `memo` `Activity Type`의 빈 메모 `422` 거부를 제거하고, 커스텀 `Activity Type`의 `field_schema` 내 `required` 필드 누락 시 `422` 거부를 제거합니다. 단, 값이 실제로 전달된 경우의 타입·유한 숫자·선택지(`options`)·허용되지 않은 키(`unknown_keys`) 검증은 그대로 유지합니다.
  - 프론트엔드: 상세 모달 입력 폼에서 `memo` 텍스트 영역 및 커스텀 필드의 HTML `required` 속성을 제거하여, `Member`가 상세 모달에서 시작 시각 등 일부 필드만 먼저 수정해 저장해도 브라우저 유효성 검사에 막히지 않도록 합니다.
- **UX 피드백, 중복 요청 방지 및 코드 정리**:
  - 즉시 추가/타이머 시작 성공 시 별도 성공 토스트를 띄우지 않고 타임라인·진행 중 타이머 배너에 즉시 반영합니다.
  - 요청이 진행 중일 때는 빠른 기록 바의 중복 클릭을 차단(버튼 비활성 또는 가드)해 연타로 인한 중복 `Entry` 생성을 방지하며, 네트워크/서버 오류 시에만 경고 토스트를 노출합니다.
  - 타임라인에서 진행 중 `Active Timer`(`ended_at === null`이고 `supports_timer === true`) 행을 클릭하면 상세 모달 대신 타이머 보정·종료 시트를 열어 상단 타이머 배너와 일관된 UX를 제공합니다. 완료된 `Entry` 행을 클릭하면 기존 상세 모달을 엽니다.
  - 모든 생성 경로가 즉시 기록으로 전환됨에 따라 더 이상 사용되지 않는 신규 입력 시트(`EntryFormSheet`)를 제거합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항이 아니라 HTTP API 유효성/RBAC 계약과 UI 원탭 즉시 생성·타이머 시작·재클릭 보정 시트·타임라인 상세 모달 편집·중복 방지 및 오류 피드백의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches `POST`/`PATCH` 시 빈 `memo` 및 커스텀 `required` 필드 허용, 잘못된 타입·범위·알 수 없는 키 `422` 유지, `Active Timer` 시작 및 `409 Conflict` 불변식, `Tracker Role` RBAC(`Viewer` `403`, 미할당 `404`) / Misses 프론트엔드 연타 방지 및 모달 라우팅 동작.
  - `Frontend App/Tracker Page boundary (Vitest + React Testing Library with mocked HTTP)`: Catches 비타이머 활동 원탭 즉시 생성 및 기본값(`diaper`=`소변`, `formula`/`memo`/커스텀=`{}`), 타이머 활동 원탭 즉시 시작(`sleep`/`breastfeeding` 기본값) 및 재클릭 시 `Active Timer` 시트 오픈, 타임라인 행 클릭 시 완료 `Entry`는 상세 모달·진행 중 타이머는 보정 시트 오픈, 상세 모달 부분 수정 시 HTML `required` 미차단, 요청 중 연타 방지, 성공 시 무토스트·실패 시 경고 토스트, `Viewer` 비활성화 / Misses 실제 SQLite 제약 오류 및 모바일 실기기 터치 간격.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드의 역할별 SQLite/TestClient `Entry`·커스텀 `Activity Type` 테스트 패턴과 프론트엔드의 `App` 레벨 Vitest + RTL HTTP 목 테스트 패턴을 그대로 따릅니다.

## Out of Scope (범위 제외 사항)

- 즉시 추가 후 "실행 취소" 또는 "상세 입력" 바로가기 버튼이 포함된 성공 토스트 UI
- 빠른 기록 바에서 진행 중 `Active Timer` 재클릭 시 확인 없이 즉시 종료하는 토글 방식
- 백엔드 스키마에서 `sleep_type`, `side`, `diaper_type`의 enum 기본값 제약 제거
- 트래커 설정의 커스텀 `Activity Type` 편집기에서 `필수(required)` 체크박스 UI 자체를 제거하는 작업

## Further Notes (기타 참고사항)

- 기존 통계 엔진은 `formula`의 `amount_ml`이 비어 있을 때 `0`으로 안전하게 처리하므로, 빈 상태로 즉시 추가된 분유 `Entry`가 상세 입력 전까지 일일 총량을 왜곡하지 않습니다.
