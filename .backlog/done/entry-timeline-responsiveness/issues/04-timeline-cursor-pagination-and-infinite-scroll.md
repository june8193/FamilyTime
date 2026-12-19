# 04 — 타임라인 키셋 커서 페이지네이션 및 무한스크롤

**Spec:** [spec.md](../spec.md)

**What to build:** 백엔드 `Entry` 목록 API에 `(started_at, id)` 키셋 커서 페이지네이션(기본 50건, `items`/`next_cursor`/`has_more`)을 도입하고, 프론트엔드 타임라인에 하단 스크롤 자동 무한스크롤·오류 재시도 버튼·타인 SSE 수신 시 과거 페이지를 유지한 최신 1페이지 병합을 구현한다.

**Blocked by:** 03-modal-direct-patch-and-optimistic-delete

**Status:** resolved

- [ ] 백엔드 `GET /api/trackers/{tracker_id}/entries`가 `limit`(기본 50, 상한 100)과 `(started_at, id)` 키셋 커서 `cursor`를 지원하며 `{ items, next_cursor, has_more }` 구조로 응답한다.
- [ ] 페이지 경계 조회 도중 상단에 새 `Entry`가 추가되거나 삭제되어도 다음 페이지에 중복이나 누락 없이 안정적으로 이어진다.
- [ ] 프론트엔드 `TrackerLiveStore`가 `entriesNextCursor`, `entriesHasMore`, `loadingMoreEntries`, `loadMoreEntriesError` 상태와 `loadMoreEntries()` 액션을 제공하고 ID 중복 제거 병합을 수행한다.
- [ ] `EntryTimeline`이 하단 `IntersectionObserver` 센티널로 자동 추가 로드를 트리거하며, 로딩 상태 표시 및 실패 시 '다시 시도' 버튼을 제공한다.
- [ ] 다른 `Member` 기기의 SSE `tracker_updated` 경량 동기화 시 최신 1페이지를 불러와 이미 스크롤로 로드된 과거 페이지 항목을 유지한 채 최신 구간만 병합하고 정렬(`started_at DESC, id DESC`)을 유지한다.
- [ ] 백엔드 페이지네이션 API 테스트 및 프론트엔드 스토어·타임라인 무한스크롤/재시도/SSE 병합 테스트를 모두 통과한다.
