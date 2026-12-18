# Spec: 트래커 공지 · 주의사항 (Tracker Notice)

## Problem Statement (문제 정의)

가족 구성원(`Member`)이 `Tracker`를 함께 사용할 때 "식사 간격은 4~5시간 유지", "식사양은 밥 100g, 반찬 100g", "식사 2시간 전부터 간식 금지"처럼 모두가 늘 기억해야 하는 수칙이 있습니다. 현재는 이런 내용을 앱 안에 고정해 둘 공간이 없어 메신저나 구두 전달에 의존해야 하며, 돌봄 교대 시 주의사항을 놓치기 쉽습니다.

## Solution (해결 방안)

`Tracker`마다 독립된 항목별 공지(`Notice`) 목록을 서버 DB에 저장해 SSE로 실시간 공유하고, 메인 기록 화면의 `Tracker` 헤더 바로 아래에 **안 A(상단 컴팩트 공지 박스 — 기본 펼침 + 접기/펼치기 토글)**로 상시 노출합니다. 공지는 제목/본문 분리 없이 단일 내용(`content`, 줄바꿈 지원)과 강조 구분(`안내` / `주의`)으로 간결하게 작성하며, `Owner`와 `Editor`는 기록 화면의 **관리 모달**과 `Tracker` 설정의 **`공지` 서브탭** 양쪽에서 공지를 추가·수정·삭제·순서 변경할 수 있습니다.

## User Stories (사용자 스토리)

1. As an `Owner` or `Editor`, I want to create, edit, delete, and reorder (`↑`/`↓`) notice items with `content` (single text supporting line breaks) and `level` (`안내` / `주의`), so that family `Member`s share clear, up-to-date care guidelines per `Tracker`.
2. As an `Owner`, `Editor`, or `Viewer`, I want to see the compact notice box directly below the `Tracker` header on the main log view (expanded by default, with all items' full content and `[주의]`/`[안내]` badges immediately visible without per-item taps), so that important cautions are never overlooked.
3. As a `Member`, I want to collapse or expand the notice box with my preference saved per device (`localStorage`), showing a 1-line summary (`첫 공지 ... 외 N건`) when collapsed, so that I can reclaim vertical space on mobile when needed.
4. As an `Owner`, `Editor`, or `Viewer`, I want the notice box to stay hidden when a `Tracker` has 0 notices, while `Owner` and `Editor` see a `+ 공지` button in the `Tracker` header, so that empty trackers remain uncluttered.
5. As an `Owner` or `Editor`, I want to manage notices from either the log-view management modal (`관리` / `+ 공지`) or the `Tracker` settings `공지` sub-tab using the same management experience, so that I can update rules quickly from wherever I am.
6. As a `Member`, I want changes made by another family `Member` to sync in real time via SSE (`notices_updated`), and if a notice is added or modified while my box is collapsed, I want the box to expand automatically so I do not miss new updates.
7. As a `Viewer` or `Editor`, I want `Tracker Role` boundaries strictly enforced—`Viewer` sees notices read-only without management UI (`403` on write APIs), `Owner` and `Editor` can manage notices, and unassigned `Member`s receive `404` on all notice endpoints.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수하며(`Member`, `Subject`, `Category`, `Tracker`, `Tracker Role`, `Entry`, `Active Timer`), **`Notice (트래커 공지)`** 용어를 용어집에 추가합니다.
  - 단일 포트 FastAPI + SQLite(WAL, Alembic) + SSE 실시간 동기화 아키텍처([ADR-0002](../../docs/adr/0002-single-port-fastapi-sse-sync.md))를 따릅니다.
- **데이터 모델 (`tracker_notices` 테이블)**:
  - 컬럼: `id`, `tracker_id` (`trackers.id` FK, CASCADE, indexed), `content` (Text/String, 공백 제거 후 비어 있지 않아야 하며 최대 300자, 줄바꿈 유지), `level` (`'normal' | 'warn'`, default `'normal'`), `display_order` (Int, default `0`), `created_by` / `updated_by` (`members.id` FK, SET NULL, nullable), `created_at` / `updated_at` (timezone-aware UTC).
  - `Tracker`당 최대 20건 제한 (초과 시 `422` 반환).
- **API 계약 및 `Tracker Role` RBAC (`/api/trackers/{tracker_id}/notices`)**:
  - `GET /api/trackers/{tracker_id}/notices`: `Owner` / `Editor` / `Viewer` 허용, 미할당 `Member`는 `404`. `(display_order, id)` 순으로 반환.
  - `POST /api/trackers/{tracker_id}/notices`: `Owner` / `Editor` 허용 (`Viewer` `403`). `display_order`는 기존 최대값 + 1.
  - `PATCH /api/trackers/{tracker_id}/notices/{notice_id}`: `Owner` / `Editor` 허용 (`Viewer` `403`). `content`, `level` 부분 수정 지원.
  - `DELETE /api/trackers/{tracker_id}/notices/{notice_id}`: `Owner` / `Editor` 허용 (`Viewer` `403`).
  - `PUT /api/trackers/{tracker_id}/notices/reorder`: `Owner` / `Editor` 허용 (`Viewer` `403`). `{ notice_ids }`가 해당 `Tracker`의 전체 공지 ID 집합과 일치하는지 검증 후 `display_order`를 `0..N-1`로 일괄 갱신.
  - 모든 쓰기(`POST`/`PATCH`/`DELETE`/`PUT reorder`) 성공 시 해당 `Tracker`의 SSE 브로커로 `notices_updated` 이벤트(`{ tracker_id, reason, notice_id? }`)를 브로드캐스트합니다 (`reason`: `'created' | 'updated' | 'deleted' | 'reordered'`).
- **클라이언트 타입 및 접힘/자동 펼침 상태 (출처: 인터랙티브 프로토타입 `notice-board-prototypes.html`, `notice-detail-prototypes.html`)**:
  ```ts
  type NoticeLevel = 'normal' | 'warn'
  interface TrackerNoticeItem {
    id: number
    tracker_id: number
    content: string
    level: NoticeLevel
    display_order: number
    created_at: string
    updated_at: string
  }
  ```
  - 트래커별 `localStorage`에 접힘 여부와 접을 당시의 공지 상태 시그니처(예: 공지 `(id, updated_at)` 목록 또는 최신 `updated_at` 집합)를 저장합니다.
  - SSE `notices_updated` 또는 포그라운드 재동기화(`visibilitychange` / `online`)로 최신 목록을 받아왔을 때, 접힘 당시 시그니처 대비 **새 공지가 추가되었거나 기존 공지 내용이 수정된 경우** 접힘 상태를 자동으로 해제(펼침)하고 저장된 접힘 플래그를 정리합니다.
- **UI 결정 (안 A + 방식 2 확정)**:
  - **메인 기록 화면**: `Tracker` 헤더 바로 아래(경과 요약 배너 위)에 상단 컴팩트 공지 박스를 배치합니다. 기본값은 펼침 상태이며, 모든 항목의 `[주의]`(경고 배지) / `[안내]`(보조 배지)와 줄바꿈이 유지된 `content`를 즉시 표시합니다. 박스 헤더 클릭으로 접기/펼치기 가능하며, 접힌 상태에서는 첫 공지 1줄 요약(`... 외 N건`)만 표시합니다.
  - **0건 상태**: 공지가 없으면 공지 박스를 렌더링하지 않으며, `Owner` / `Editor`에게만 `Tracker` 헤더 우측에 `+ 공지` 버튼을 표시합니다.
  - **공통 관리 UI & 이중 진입점**: 공지 추가·수정·삭제·`↑`/`↓` 순서 변경·강조(`안내`/`주의`) 선택 UI를 재사용 가능한 컴포넌트로 구현해, (1) 기록 화면의 **관리 모달**(공지 박스 `관리` 또는 헤더 `+ 공지`)과 (2) `Tracker` 설정의 **`공지` 서브탭**(`Owner`: `기본·권한`, `커스텀 활동`, `입력 프리셋`, `일과 규칙`, `공지` / `Editor`: `입력 프리셋`, `일과 규칙`, `공지`) 양쪽에서 동일하게 제공합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 `Tracker Role` RBAC, 서버 스키마 검증, SSE 브로드캐스트, 안 A 공지 박스 렌더링·접기/펼치기·자동 펼침, 관리 모달 및 설정 서브탭의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API & SSE boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches `Tracker Role` RBAC(`Owner`/`Editor` 쓰기 vs `Viewer` `403` vs 미할당 `404`), 공지 스키마 검증(공백·300자 상한·`level`·20건 제한), CRUD/`reorder` 영속성, 쓰기 시 SSE `notices_updated` 브로드캐스트 / Misses 클라이언트 `localStorage` 접기·자동 펼침 상태 전이 및 모바일 좁은 화면 레이아웃·줄바꿈 가독성.
  - `Frontend App/Tracker Page boundary (Vitest + React Testing Library with mocked HTTP & EventSource)`: Catches 메인 화면 안 A 공지 박스 렌더링(`[주의]`/`[안내]` 배지, 줄바꿈, 접기/펼치기 및 `localStorage` 유지, 0건 시 숨김 + 헤더 `+ 공지`), 관리 모달·`Tracker` 설정 `공지` 탭의 역할별 노출 및 CRUD/순서변경, SSE `notices_updated` 수신 시 실시간 반영 및 접힘 자동 해제 / Misses 실제 SQLite Alembic 마이그레이션 제약 오류 및 실기기 터치·스크롤 감각.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드의 역할별 SQLite/TestClient + SSE 테스트 패턴과 프론트엔드의 `App` / `TrackerShell` 레벨 Vitest + RTL HTTP 목 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 공지 임시 숨김 (활성/비활성 토글)
- 공지 만료일(유효기간) 설정 및 자동 숨김
- UI 상의 마지막 수정자 · 수정 시각 표시
- 트래커를 초월한 가족 전체(전역) 공지
- OS / 브라우저 백그라운드 웹 푸시 알림

## Further Notes (기타 참고사항)

- 공지 `content`의 줄바꿈은 HTML 파싱 없이 일반 텍스트 렌더링(`whitespace-pre-line` 등)으로 처리해 XSS 위험을 방지합니다.
- `largeTextMode` 및 iOS Safari Standalone PWA / Android Chrome 모바일 뷰포트(`GEMINI.md` 브라우저 지원 정책)에서 버튼과 텍스트가 넘치지 않도록 반응형 레이아웃을 유지합니다.
