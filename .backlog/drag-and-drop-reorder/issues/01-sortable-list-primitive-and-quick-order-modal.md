# 01 — 공통 드래그 앤 드랍 정렬 프리미티브 및 기록 순서 변경 모달 적용

**Spec:** [spec.md](../spec.md)

**What to build:** 외부 의존성 없는 Pointer Events 기반 재사용 가능 정렬 프리미티브(`SortableList` / `useSortableList`)를 구축하고, `QuickOrderModal`에 적용하여 전용 드래그 핸들(`⋮⋮`) 드래그 및 키보드(`ArrowUp`/`ArrowDown`) 정렬·즉시 저장(`닫기` 버튼만 제공) 동작을 완성합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 외부 라이브러리 없이 Pointer Events(`pointerdown`, `pointermove`, `pointerup`, `pointercancel`, `setPointerCapture`) 기반의 공통 정렬 프리미티브(`SortableList` / `useSortableList`)를 구현한다.
- [ ] 각 항목 왼쪽의 전용 드래그 핸들(`⋮⋮`)에 `touch-action: none`과 포커스 가능한 `<button>` 및 `aria-label`을 적용하고, 핸들 외 영역 터치/클릭은 드래그를 시작하지 않도록 격리한다.
- [ ] 드래그 중인 항목은 포인터를 따라 부유하고 지나가는 자리의 다른 항목들은 실시간으로 밀려나며, 스크롤 가능한 목록 경계 근처에서 자동 스크롤이 동작하고 `prefers-reduced-motion: reduce` 활성 시 이동 트랜지션을 생략한다.
- [ ] `pointercancel`, `Escape` 키, 윈도우 포커스 이탈 시 드래그를 취소하고 원래 순서로 복원한다.
- [ ] 드래그 핸들 포커스 상태에서 `ArrowUp` / `ArrowDown` 키로 항목을 1칸 이동하고 포커스를 유지하며, `role="status"` 라이브 리전으로 이동 결과를 안내한다.
- [ ] `QuickOrderModal`에서 기존 `위로`/`아래로` 및 `저장`/`취소` 버튼을 제거하고, 드롭 또는 키보드 이동 완료 시 즉시 `onSave`를 호출(순서 변경이 없으면 생략)하며 하단에는 `닫기` 버튼만 제공한다.
- [ ] `QuickOrderModal` 및 `BabycareLogging` 관련 Vitest + RTL 테스트를 드래그/키보드 정렬 및 즉시 저장 동작 기준으로 업데이트하고 모두 통과시킨다.
