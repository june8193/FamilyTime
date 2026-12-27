# 02 — 순서 변경 드롭 마커·요소 스코프 뷰 트랜지션·키보드 보강

**Spec:** [spec.md](../spec.md)

**What to build:** `SortableList`와 `useSortableList`에서 문서 전체 뷰 트랜지션 폴백을 제거하고 요소 스코프 전환 전용(클리핑·모션 축소·rejection 안전 처리 포함)으로 정리하며, 포인터 드래그 중 드롭 마커 표시 후 `pointerup`에서 1회 커밋, `lostpointercapture` 취소 복구, 키보드 이동 후 `scrollIntoView` 및 디바운스 포커스 복원을 적용한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `'startViewTransition' in Element.prototype` 지원 및 모션 비축소 시에만 리스트 요소 범위 `startViewTransition`을 실행하고, 미지원 시 문서 전체 폴백 없이 즉시 업데이트하며 `.ready.catch(() => {})`로 rejection을 방어한다.
- [ ] 스크롤 리스트 클리핑(`view-transition-group: contain` 및 `::view-transition-group-children` 클리핑)과 `prefers-reduced-motion: reduce` 내 `animation: none !important`가 스타일 계약에 반영된다.
- [ ] 포인터 드래그 중에는 형제 항목 실시간 재배열 대신 드롭 위치 마커를 표시하고 `pointerup` 시점에 1회만 순서를 커밋하며, `lostpointercapture` 발생 시 안전하게 드래그를 취소·복구한다.
- [ ] 키보드(`ArrowUp`/`ArrowDown`) 이동 시 `scrollIntoView({ block: 'nearest', inline: 'nearest' })`로 가시 영역을 유지하고, `role="status"` 안내가 끊기지 않도록 약 500ms 디바운스 후 이동된 핸들로 포커스를 복원한다(언마운트/재입력 시 타이머 정리).
- [ ] 사전 합의된 테스트 심(`SortableList Pointer & Keyboard Seam`) 및 전체 프론트엔드 타입체크·린트·테스트(`--maxWorkers=4`)·빌드가 통과한다.
