# Spec: v1-02 도메인 계층·권한 · 육아 기록 · 실시간 타이머 · 커스텀 활동 유형

## Problem Statement (문제 정의)

가족 구성원(본인, 아내, 조부모님, 고모)이 데스크톱과 모바일에서 `장현 육아` 트래커를 함께 사용하려면, 향후 식단·운동 등 다중 카테고리로 확장 가능한 `Subject > Tracker > Tracker Role` 권한 구조와 함께 조부모님도 한 손·1탭으로 쉽게 입력할 수 있는 UX가 필요합니다. 또한 가족 중 누군가 수면·모유수유 타이머를 시작하면 다른 가족 기기에도 실시간으로 공유되어야 하며, 동시 조작 충돌이나 장시간 미종료 타이머를 안전하게 보정할 수 있어야 합니다.

## Solution (해결 방안)

공통 `Entry` 테이블 + JSON `details` 하이브리드 스키마(ADR-0001) 위에 `Subject > Tracker` 2단 계층과 트래커별 역할(`Owner`/`Editor`/`Viewer`, 미부여=비공개)을 구현합니다. UI는 검증된 프로토타입 옵션 B(데스크톱 좌측 사이드바 + 2컬럼 분할 뷰, 모바일 한 손 조작)를 따르며, 사전 정의 9종 육아 `Activity Type`의 직전값 프리필 1탭 저장, `YYYY-MM-DD (요일)` 연속 스크롤 타임라인, Soft Delete(5초 실행 취소), SSE + 포그라운드 복귀 재동기화 기반 `Active Timer` 공유, 미종료 경고 보정, 커스텀 `Activity Type` 동적 생성까지 수직 슬라이스로 구축합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want to see only `Subject`s and `Tracker`s where I hold a `Tracker Role` (`Owner`, `Editor`, or `Viewer`), so that private `Tracker`s remain completely hidden from unassigned `Member`s.
2. As an `Owner`, I want to manage `Subject`s (including optional `birth_date`), `Tracker`s, and `Tracker Role` assignments (including co-`Owner`s), so that family permissions can be tailored per `Tracker`.
3. As an `Editor` (including grandparents), I want a responsive layout with single-row horizontal-scroll quick actions (customizable order), large-text mode, custom diaper SVG icon, and prefilled 1-tap bottom sheets, so that logging babycare takes minimal effort.
4. As an `Editor`, I want a continuous `YYYY-MM-DD (요일)` timeline showing each `Entry`'s author `display_name` badge, detail view `created_by`/`updated_by`, and Soft Delete with a confirmation modal and 5-second undo toast, so that mistakes are easily prevented and recovered.
5. As a `Member`, I want `Active Timer`s (max 1 per `Tracker` and `Activity Type`) synchronized in real time via SSE plus `visibilitychange`/`online` snapshot resync, with clear conflict toasts (`409`/`404`) and immediate SSE termination if my `Member` access is revoked, so that all family devices stay consistent.
6. As an `Editor`, I want overdue `Active Timer`s (수면 > 14h, 모유수유 > 2h, 커스텀 > 4h) highlighted without auto-stopping and opening an end-time correction sheet when `[종료]` is tapped, so that forgotten timers are corrected accurately.
7. As a `Member`, I want a top elapsed summary banner defaulting to 3 non-truncating cards (`마지막 식사` unified across 분유·모유수유·이유식, `마지막 수면`, `마지막 기저귀`) that I can customize with other `Activity Type`s, so that key intervals are visible at a glance.
8. As an `Owner`, I want to create and manage custom `Activity Type`s with 4 field types (`숫자(+단위)`, `텍스트`, `단일 선택(칩/드롭다운)`, `불리언(예/아니오)`) and a timer toggle, so that new care items can be tracked without DB migrations.

## Implementation Decisions (구현 결정사항)

- **참조 아키텍처 및 용어**:
  - 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 엄격히 준수합니다 (`Subject`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`, `Member`).
  - 스키마 모델은 [`0001-hybrid-entry-json-schema.md`](../../docs/adr/0001-hybrid-entry-json-schema.md), 실시간 동기화는 [`0002-single-port-fastapi-sse-sync.md`](../../docs/adr/0002-single-port-fastapi-sse-sync.md), 레이아웃/UX는 [UI 프로토타입](../../.backlog/done/family-time-v1-plan/assets/09-babycare-ui-prototype.html) 옵션 B를 기준으로 합니다.
- **도메인 계층 및 RBAC**:
  - `subjects` (`name`, optional `birth_date`), `trackers` (`subject_id`, `category`, `name`), `tracker_memberships` (`tracker_id`, `member_id`, `role`: `Owner`/`Editor`/`Viewer`).
  - 권한이 없는 `Tracker`는 목록에서 제외되며 직접 접근 시 존재 여부를 노출하지 않고 차단(`403`/`404`)합니다. 접근 가능한 `Tracker`가 1개 이상인 `Subject`만 노출합니다.
  - `Viewer`는 조회만 가능하고 쓰기(`Entry` 생성/수정/삭제, 타이머 조작)는 `403`으로 거부됩니다. `Editor`는 모든 `Entry` 조회·추가·수정·삭제 및 타이머 조작이 가능하며, `Owner`는 추가로 `Tracker` 설정, 멤버 권한 관리, 커스텀 `Activity Type` 관리를 수행합니다(공동 `Owner` 지원).
- **사전 정의 9종 육아 `Activity Type` (`built-in`) 및 `Entry` 검증**:
  - 시간 구간형(`Active Timer` 지원, 2종): `수면`(낮잠/밤잠 구분, 시작 시각 `19:00~05:00`이면 밤잠 자동 제안 + 수동 1탭 전환), `모유수유`(좌/우 방향 + 직전 방향 기준 반대편 안내).
  - 시점형(7종): `분유`(수유량 `ml`, 직전 입력값 프리필), `이유식`(메뉴, 선택 양 `g`), `기저귀`(구분: `소변`/`대변`/`혼합`, 전용 기저귀 SVG 아이콘 사용 — 옷핀/클립 이모티콘 금지), `투약`(약명, 용량, 선택 체온 `℃`), `병원`(병원명, 진료 내용, 선택 체온 `℃`), `목욕`, `메모`(자유 텍스트).
  - 공통 컬럼: `id`, `tracker_id`, `activity_type_id`, `started_at`, `ended_at`, `memo`, `created_by`, `updated_by`, `deleted_at`, `deleted_by`, `created_at`, `updated_at` + 가변 속성 `details` JSON.
- **실시간 `Active Timer`, 충돌 처리, 미종료 경고 및 Soft Delete**:
  - DB 부분 유니크 인덱스: `(tracker_id, activity_type_id) WHERE ended_at IS NULL AND deleted_at IS NULL`로 Soft Delete로 취소된 타이머가 새 타이머 시작을 막지 않도록 보장합니다.
  - 중복 시작(`409 Conflict`) 응답에는 진행 중인 `Active Timer` 정보(`entry_id`, `started_at`, 시작자 `display_name`)를 포함하며, 클라이언트는 `"이미 {display_name}님이 {활동명} 타이머를 진행 중입니다"` 토스트를 띄우고 즉시 최신 상태로 동기화합니다.
  - 중복 종료/이미 취소된 타이머(`409`/`404`) 시 `"이미 종료된 기록입니다"` 또는 `"이미 취소된 타이머입니다"` 토스트 표시 후 최신 스냅샷으로 동기화합니다.
  - 미종료 경고 임계치(자동 강제 종료 없음): `수면` 14시간, `모유수유` 2시간, `커스텀 타이머` 4시간 초과 시 배너를 경고 스타일(`"종료를 잊으셨나요?"`)로 표시하고, `[종료]` 탭 시 즉시 종료 대신 종료 시각 지정 바텀시트를 오픈합니다.
  - SSE 스트림은 `Member` 비활성화/세션 회수 시 즉시 연결을 종료합니다.
  - Soft Delete 시 확인 모달을 띄우고, 삭제 직후 5초간 `[실행 취소]` 토스트로 복구를 지원합니다.
- **UI 레이아웃 및 헤더·배너 세부 규칙**:
  - 데스크톱: 좌측 `Subject > Tracker` 사이드바(권한 배지 포함) + 중앙 컬럼(`Active Timer` 배너, 퀵액션, 타임라인) + 우측 보조 컬럼(상단 경과 요약 배너 + 향후 통계/AI 복사 슬롯).
  - 최상단 헤더에는 트래커명과 `Subject` 기본 정보(월령 등)만 표시하며, `"가족 N명 실시간 동기화(SSE)"` 같은 불필요한 동기화·인원 문구는 제거합니다.
  - 타임라인은 좌우 날짜 페이지네이션 없이 `YYYY-MM-DD (요일)` 명확한 헤더로 연속 스크롤되도록 구성하며 `"오늘/어제/내일"` 상대 표현을 사용하지 않습니다.
  - 상단 경과 요약 배너 기본 3종(`마지막 식사`, `마지막 수면`, `마지막 기저귀`) 카드는 항목명이 말줄임(`...`)으로 잘리지 않도록 충분한 최소 너비를 보장하며, 사용자가 표시할 `Activity Type`을 커스텀 선택·해제할 수 있습니다.
- **커스텀 `Activity Type` (`custom`)**:
  - `field_schema`에 `숫자(+단위)`, `텍스트`, `단일 선택(칩/드롭다운)`, `불리언(예/아니오)` 4종 필드 타입과 `타이머 지원 여부` 토글을 저장하고, 서버가 `entries.details` 저장 시 동적으로 검증합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: RBAC 격리, JSON 스키마 검증, 부분 유니크 인덱스 기반 동시성 충돌, Soft Delete/복구, SSE 푸시·즉시 차단 및 사용자 입력/보정 UI 흐름을 외부 관찰 동작 기준으로 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP + SSE API boundary (TestClient/AsyncClient + ':memory:' SQLite with Alembic migrations)`: Catches RBAC isolation, built-in & custom `details` JSON validation, partial unique index (`deleted_at IS NULL`) concurrency/conflict responses, soft-delete/restore, SSE event broadcast, and SSE disconnect on member deactivation / Misses real network disconnects and CSS layout.
  - `Frontend App/Tracker Page boundary (Vitest + React Testing Library with mocked HTTP & EventSource)`: Catches 1-tap prefill save, quick-action reorder, large-text toggle, continuous `YYYY-MM-DD (요일)` timeline rendering, confirm modal + 5s undo restore, timer conflict toast, overdue correction bottom sheet, customizable elapsed banner, and custom `Activity Type` dynamic form / Misses visual pixel spacing and iOS Safari scrolling quirks.
- **참고 패턴**: `v1-01-foundation-auth`에서 구축한 `:memory:` SQLite Alembic 픽스처 및 Vitest + RTL 테스트 패턴을 그대로 확장합니다.

## Out of Scope (범위 제외 사항)

- 육아 통계 차트 5종 및 AI 상담용 클립보드 복사 (`v1-03-stats-and-ai-copy`에서 구현)
- 사진·동영상 등 미디어 파일 첨부, 푸시 알림/리마인더, 오프라인 입력/동기화
- 버전별 Audit Log 테이블 및 변경 이력 열람 UI
- 식단·운동 등 육아 외 카테고리의 전용 입력/통계 화면

## Further Notes (기타 참고사항)

- **선행 Feature**: `v1-01-foundation-auth` 완료 후 실행해야 합니다.
- 우측 보조 컬럼에는 `v1-03-stats-and-ai-copy`에서 오늘 요약 KPI·24시간 일과 블록 미리보기·AI 복사가 결합될 수 있도록 레이아웃 슬롯을 확보합니다.
