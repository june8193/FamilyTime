# Spec: 활동 기록·타임라인 즉시 반응 및 커서 페이지네이션

## Problem Statement (문제 정의)

`Member`가 기록 바에서 활동을 누르거나 `Active Timer`를 시작·종료·수정·삭제할 때, 낙관적 반영 없이 서버 응답을 기다린 뒤 `Tracker`의 8개 API를 전부 재조회하고, 본인 탭으로 돌아오는 SSE `tracker_updated` 이벤트로 4개 API가 중복 호출되어 체감 딜레이가 발생한다. 또한 `Entry` 목록 API가 제한 없이 전체 이력을 내려주므로 `Entry`가 누적될수록 응답 크기와 렌더링 비용이 계속 증가한다.

## Solution (해결 방안)

- 기록 바의 즉시 `Entry` 생성·`Active Timer` 시작, 타이머 배너 종료, `Entry` 삭제·복구에 **0ms 낙관적 즉시 반영**을 적용하고 연속 클릭을 허용한다(같은 `Activity Type`의 타이머 중복 시작만 방지하고, 동기화 중인 임시 항목은 상세 클릭만 잠깐 보호).
- 상세 수정 모달·타이머 보정 시트의 저장은 **서버 1회 응답 확인 후 즉시 닫고 응답값으로 타임라인을 직접 패치**해 입력값 손실을 막으면서 8개 API 재조회를 제거한다.
- 탭별 `X-Client-Id` 헤더와 SSE `origin_client_id`로 **본인 탭의 SSE 에코를 무시(추가 조회 0회)**하고, 다른 `Member` 기기 변경 시에만 최신 1페이지 `Entry`·`Active Timer`·프리필을 경량 동기화한다.
- `Entry` 목록을 `(started_at, id)` **키셋 커서 기반 페이지네이션(기본 50건) + 스크롤 하단 자동 무한스크롤**(오류 시 재시도 버튼 제공)로 전환한다.

## User Stories (사용자 스토리)

1. As a `Member`, I want clicking a non-timer `Activity Type` in the quick action bar to show the `Entry` in the timeline immediately without locking other buttons, so that I can log consecutive activities with zero perceived delay.
2. As a `Member`, I want clicking a timer-capable `Activity Type` in the quick action bar to display the `Active Timer` immediately in the timer banner and timeline while preventing duplicate starts of that same `Activity Type`, so that timers feel instant and safe from double-taps.
3. As a `Member`, I want pending optimistic items to block premature detail editing and automatically roll back with an alert toast if the server request or a `409` conflict fails, so that temporary state never corrupts saved data.
4. As a `Member`, I want stopping an `Active Timer` from the banner, deleting an `Entry`, or undoing a deletion to reflect immediately in the UI and roll back on failure, so that common corrections feel instantaneous.
5. As a `Member`, I want saving edits in the `Entry` detail modal or `Active Timer` correction sheet to close after a single server response and update the timeline directly without reloading unrelated `Tracker` data—while keeping the modal open with an inline error on validation or conflict failure—so that my form inputs are never lost.
6. As a `Member`, I want my own edits not to trigger redundant SSE re-fetches in the same tab, while changes from another `Member`'s device still sync within a second via lightweight fetching, so that multi-device collaboration stays fast without wasting network or DB work.
7. As a `Member`, I want the timeline to load the latest 50 `Entry` items quickly and automatically load older `Entry` items as I scroll down (with a retry button on error), so that performance stays consistent as history grows.

## Implementation Decisions (구현 결정사항)

- **SSE 발신자 구분 및 경량 동기화**
  - 모든 `Entry` 및 `Active Timer` 변경 요청(`POST`, `PATCH`, `DELETE`, `restore`, `start`, `stop`)에 탭별 고유 `X-Client-Id` 헤더를 첨부한다.
  - 백엔드는 SSE `tracker_updated` 이벤트 페이로드에 `origin_client_id`(헤더 미전달 시 `null`)를 포함해 브로드캐스트한다.
  - 프론트엔드 라이브 스토어는 `origin_client_id === clientId`인 에코 이벤트를 무시해 본인 탭에서 추가 `GET` 요청을 발생시키지 않는다.
  - 다른 기기에서 발생한 `tracker_updated` 수신 시 8개 전체 조회 대신 `Entry` 최신 1페이지·`Active Timer`·프리필 3개만 짧은 디바운스/in-flight 병합으로 경량 갱신한다.
  - ADR-0002 준수: 모바일 절전 복귀 등을 위해 `visibilitychange` / `online` 이벤트 발생 시 최신 스냅샷 재동기화는 유지한다.

- **낙관적 업데이트 및 응답값 직접 패치**
  - 낙관적 임시 항목은 음수 임시 ID로 생성하고 `pendingEntryIds` 집합으로 추적하며, 시작 요청 진행 중인 타이머 `Activity Type`은 `pendingTimerActivityTypeIds` 집합으로 추적한다.
  - `createDirectEntry`, `startDirectTimer`, `stopTimer`, `deleteEntry`, `undoDelete`는 낙관적 상태 전이를 즉시 반영한 뒤 서버 응답 `Entry`로 교체·확정한다. 실패 시 이전 스냅샷으로 원복하고 알림 토스트를 표시하며, `409` 충돌 시 경량 동기화로 서버 상태를 복구한다.
  - `updateEntry`, `updateTimer`, `stopTimerWithCorrection`, `cancelTimer`는 모달·시트의 직접 `fetch`를 스토어 액션으로 일원화해 서버 1회 응답 후 응답값으로 `entries`와 `activeTimers`를 직접 패치한다(8개 API 전체 재조회 제거).
  - 수유(`breastfeeding`)·분유(`formula`) 변경 시 응답의 `details`를 반영해 로컬 프리필 힌트를 즉시 갱신한다.
  - 기록 바는 전체 잠금을 제거해 연속 클릭을 허용하되, `pendingTimerActivityTypeIds`에 포함된 타이머 버튼만 일시 비활성화한다.
  - 동기화 중(`pendingEntryIds`)인 임시 항목은 상세 모달 열기 및 배너 종료 버튼만 일시 보호하고 은은한 동기화 중 상태를 표시한다.

- **키셋 커서 페이지네이션 및 무한스크롤**
  - `GET /api/trackers/{tracker_id}/entries`에 `limit`(기본 50, 상한 100)과 불투명 커서 `cursor`(내부적으로 `(started_at, id)` 기준) 쿼리 파라미터를 추가한다.
  - 응답 형식은 `{ items: EntryResponse[], next_cursor: string | null, has_more: boolean }`으로 정의하며, `limit + 1`건 조회로 `has_more`를 정확히 판별한다.
  - 타임라인 하단에 `IntersectionObserver` 센티널을 배치해 스크롤 도달 시 자동으로 `loadMoreEntries`를 호출하고, ID 중복 제거 병합을 수행하며, 실패 시 '다시 시도' 버튼을 제공한다.
  - 타인 SSE 경량 동기화 시 최신 1페이지(50건)를 조회하되, 이미 스크롤로 로드된 과거 페이지 항목을 유지한 채 최신 구간을 병합하고 중복 제거 및 `started_at DESC, id DESC` 정렬을 유지한다.
  - 상단 경과 배너 및 일과 가이드는 별도 서버 요약 API 없이 현재 로드된 `entries` 범위 안에서 계산을 유지한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항이 아닌 `Member` 관점의 외부 관찰 동작(낙관적 반영 속도, 롤백, 인라인 에러 보존, 중복 조회 억제, 커서 페이지 경계 정합성)을 검증한다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - **백엔드 HTTP + SSE API 심 (`FastAPI TestClient` — `Entry`·`Active Timer`·SSE 엔드포인트)**:
    - *Catches*: 키셋 커서 페이지네이션 경계 오류(중복·누락·`has_more`), `X-Client-Id` → SSE `origin_client_id` 전달 누락, `Tracker Role` 권한 및 409/422 검증 회귀.
    - *Misses*: 실제 브라우저 `EventSource` 재연결 타이밍과 프론트엔드 UI 렌더링·스크롤 동작.
  - **프론트엔드 라이브 스토어 심 (`TrackerLiveStore` + `TrackerTransport` 인메모리/HTTP 어댑터)**:
    - *Catches*: 낙관적 삽입·서버 응답 교체·실패 롤백·409 충돌 복구, 자기 SSE 에코 무시 vs 타인 SSE 경량 병합, 커서 페이지네이션 중복 제거 및 에러 복구, 불필요한 8개 API 재조회 회귀.
    - *Misses*: DOM 클릭 비활성화, 모달 닫힘 타이밍, `IntersectionObserver` 스크롤 트리거.
  - **프론트엔드 트래커 UI 심 (`TrackerShell` + 주입된 `TrackerTransport`, 타임라인/기록 바/모달 컴포넌트 테스트)**:
    - *Catches*: 기록 바 연속 클릭, 임시 항목 클릭 보호, 수정 모달 1회 응답 닫힘 및 인라인 에러 유지, 삭제 낙관적 닫기·되돌리기 토스트, 무한스크롤 자동 로드 및 재시도 버튼 등 `Member` 관점 E2E 동작.
    - *Misses*: 실브라우저 환경의 실제 네트워크 지연 및 스크롤 물리 체감.
- **참고할 기존 테스트 패턴(Prior art)**: 기존 백엔드 `Entry`·`Active Timer`·SSE API 테스트 스위트, 프론트엔드 `TrackerLiveStore` 단위 테스트 및 `TrackerShell`·기록 바·타임라인·모달 통합 테스트 패턴.

## Out of Scope (범위 제외 사항)

- 오프라인 큐(Service Worker 기반 오프라인 쓰기) 및 로컬 IndexedDB 캐시
- 상단 경과 배너 및 일과 가이드용 별도 서버 활동별 최신 기록 요약 API
- SSE 페이로드에 `Entry` 전체 객체를 실어 보내는 완전 무조회 푸시 방식

## Further Notes (기타 참고사항)

- ADR-0002(단일 포트 FastAPI + SQLite WAL + SSE 실시간 동기화) 및 프로젝트 브라우저 지원 정책(`IntersectionObserver`는 Baseline Widely Available이므로 별도 폴리필 없이 직접 사용)을 준수한다.
