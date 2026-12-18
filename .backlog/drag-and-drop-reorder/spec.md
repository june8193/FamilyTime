# Spec: 드래그 앤 드랍 기반 순서 변경

## Problem Statement (문제 정의)

현재 `기록 순서 변경` 모달(`QuickOrderModal`), `Tracker` 공지 관리(`TrackerNoticesManager`), 빠른 입력 프리셋 관리(`TrackerPresetsSection`), 일과 규칙 관리(`TrackerRoutineRulesSection`) 4곳 모두 `위로`/`아래로`(`↑`/`↓`, `▲`/`▼`) 버튼으로 한 칸씩만 순서를 이동할 수 있습니다.
항목이 많거나 목록의 멀리 떨어진 위치로 이동할 때 반복 클릭이 필요해 조작이 답답하며, 모바일 화면에서는 항목마다 위/아래 버튼이 추가되어 레이아웃이 복잡해집니다.

## Solution (해결 방안)

1. **공통 Pointer Events 기반 드래그 앤 드랍 정렬 프리미티브 구축**: 외부 DnD 라이브러리 없이 표준 Pointer Events 기반의 재사용 가능한 공통 정렬 컴포넌트/훅(`SortableList` / `useSortableList`)을 구현해 4곳 모두에 일괄 적용합니다.
2. **전용 드래그 핸들(`⋮⋮`) 및 실시간 자리 이동 피드백**: 각 항목 왼쪽에 전용 드래그 핸들(`⋮⋮`)을 배치해 핸들에서 터치/클릭 즉시 드래그를 시작합니다(항목 본문 터치 시 목록 스크롤 및 인라인 수정/삭제/토글 버튼과 충돌 방지). 드래그 중인 항목은 손가락/커서를 따라 떠서 이동하고, 지나가는 자리의 다른 항목들은 실시간으로 밀려나 최종 위치를 즉시 보여줍니다.
3. **기존 버튼 제거 및 키보드·스크린리더 접근성 유지**: 4곳의 기존 `위로`/`아래로`(`↑`/`↓`, `▲`/`▼`) 버튼을 모두 제거하고, 드래그 핸들 포커스 시 키보드 `ArrowUp`/`ArrowDown` 이동과 `role="status"` 라이브 리전 안내를 지원합니다.
4. **즉시 저장 및 낙관적 업데이트(Optimistic UI)**:
   - `QuickOrderModal`은 드롭 또는 키보드 이동 시 즉시 저장하고 하단은 `닫기` 버튼만 제공합니다.
   - 서버 영속성이 있는 3곳(`TrackerNoticesManager`, `TrackerPresetsSection`, `TrackerRoutineRulesSection`)은 드롭 즉시 화면 순서를 먼저 반영하고 백그라운드로 API를 저장하며, 요청 실패 시 이전 순서로 롤백하고 에러를 표시합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want to drag `Activity Type` items by their grip handle in `QuickOrderModal` with live displacement feedback and immediate persistence on drop, so that I can quickly reorder quick-logging buttons without repeated button clicks or an extra save step.
2. As a `Tracker` `Owner` or `Editor`, I want to drag `Notice` items by their grip handle in `TrackerNoticesManager` with optimistic UI updates and rollback on failure, so that important care notices can be prioritized effortlessly without interfering with inline edit/delete controls.
3. As a `Tracker` `Owner` or `Editor`, I want to drag field presets within each `Activity Type` × field group in `TrackerPresetsSection` with optimistic UI updates and rollback on failure, so that frequently used presets appear first during logging.
4. As a `Tracker` `Owner` or `Editor`, I want to drag routine rules in `TrackerRoutineRulesSection` with optimistic UI updates and rollback on failure, so that routine guide priority can be rearranged smoothly without accidentally triggering ON/OFF switches or edit/delete buttons.
5. As a `Member` using a keyboard or screen reader, I want to focus any drag handle and press `ArrowUp` / `ArrowDown` to move the item with `role="status"` announcements, so that reordering remains fully accessible without visible up/down buttons.
6. As a `Member` on iOS Safari Standalone PWA or Android Chrome, I want touching the item body to scroll normally while touching the grip handle starts dragging immediately, so that touch scrolling and reordering never conflict.

## Implementation Decisions (구현 결정사항)

- **도메인 어휘 및 브라우저 지원 정책**:
  - 도메인 용어는 `GLOSSARY.md`를 준수합니다 (`Member`, `Tracker`, `Activity Type`, `Notice`, `Tracker Role`, `Entry`).
  - `GEMINI.md` 정책에 따라 iOS Safari Standalone PWA, Android Chrome, 주요 데스크톱 브라우저를 지원합니다. HTML5 Drag & Drop API는 iOS Safari 터치 환경에서 동작하지 않으므로 배제하고, 표준 Pointer Events(`pointerdown`, `pointermove`, `pointerup`, `pointercancel`, `setPointerCapture`)를 사용합니다.
- **공통 정렬 프리미티브 계약 (`SortableList` / `useSortableList`)**:
  - 외부 DnD 의존성 없이 제네릭 아이템 목록(`items`, `getItemKey`, `getItemLabel`, `onReorder(nextItems, movedItem, toIndex)`, `disabled`)을 받아 세로 목록 드래그 앤 드랍과 키보드 정렬을 캡슐화합니다.
  - **전용 드래그 핸들(`⋮⋮`)**: `touch-action: none`, `select-none`, `cursor-grab` / `active:cursor-grabbing`을 적용합니다. 핸들 외 영역(텍스트, 스위치, 수정/삭제 버튼 등)은 드래그를 시작하지 않습니다.
  - **시각 피드백 및 실시간 자리 이동**: 드래그 시작 시 원본 항목의 높이를 기준으로 드래그 중인 항목이 포인터 Y 오프셋을 따라 부유(그림자·강조 테두리·`z-index` 상승)하고, 포인터가 다른 항목의 중심선을 지날 때마다 실시간으로 자리(순서)가 밀려납니다. `prefers-reduced-motion: reduce` 활성 시 이동 트랜지션을 비활성화합니다.
  - **스크롤 컨테이너 자동 스크롤**: 드래그 포인터가 스크롤 가능한 부모 목록(예: `QuickOrderModal` 내부 목록)의 상·하단 경계 근처에 머물 때 부드럽게 자동 스크롤합니다.
  - **드래그 취소 및 정리**: `pointercancel`, `Escape` 키, 윈도우 포커스 이탈 시 드래그를 취소하고 원래 순서로 복원하며 포인터 캡처를 해제합니다.
  - **키보드 접근성 및 라이브 리전**: 핸들은 포커스 가능한 `<button>`으로 제공하고 적절한 `aria-label`(예: `<항목명> 순서 변경, 위아래 화살표 키로 이동`)을 부여합니다. `ArrowUp` / `ArrowDown` 키 입력 시 1칸 이동 후 포커스를 유지하고 `role="status"` 영역에 이동 결과(예: `<항목명> 항목을 N번째로 이동했습니다.`)를 안내합니다.
- **4개 소비처별 적용 규칙**:
  - `QuickOrderModal`: 기존 `위로`/`아래로` 버튼 및 `저장`/`취소` 버튼을 제거합니다. 드롭 또는 키보드 이동 완료 시 즉시 `onSave(nextOrderedCodes)`를 호출하며(순서 변경이 없는 단순 클릭/취소는 호출 생략), 하단은 `닫기` 버튼만 제공합니다.
  - `TrackerNoticesManager`: 기존 `↑`/`↓` 버튼을 제거합니다. 드롭/키보드 이동 시 낙관적 업데이트로 목록을 즉시 반영하고 `PUT /api/trackers/{tracker_id}/notices/reorder`를 호출합니다. 실패 시 이전 순서로 롤백하고 에러를 표시합니다. 인라인 편집 중(`editingId !== null`)이거나 요청 진행 중(`busy`)일 때는 드래그/키보드 이동을 비활성화합니다.
  - `TrackerPresetsSection`: 기존 `▲`/`▼` 버튼을 제거합니다. 각 `(activity_type_id, field_key)` 목록마다 독립된 정렬 인스턴스로 격리하여 다른 필드나 `Activity Type`으로 이동하지 않도록 합니다. 드롭/키보드 이동 시 낙관적 업데이트 후 `PUT /api/trackers/{tracker_id}/presets/reorder`를 호출하며, 실패 시 해당 필드 목록만 롤백하고 에러를 표시합니다. 해당 필드가 `busy`일 때는 드래그를 비활성화합니다.
  - `TrackerRoutineRulesSection`: 기존 `↑`/`↓` 버튼을 제거합니다. 드롭/키보드 이동 시 낙관적 업데이트 후 `PUT /api/trackers/{tracker_id}/routine-rules/reorder`를 호출하며, 실패 시 이전 순서로 롤백하고 에러를 표시합니다. 요청 진행 중(`busy`)일 때는 드래그를 비활성화합니다.
- **백엔드 변경 없음**: 기존 3개 `PUT .../reorder` 엔드포인트가 모두 전체 ID 배열을 수용하므로 백엔드 스키마·라우터 수정은 불필요합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 드래그 좌표 상태가 아니라 포인터/키보드 입력에 따른 최종 순서, 즉시 저장/낙관적 업데이트·롤백, API 요청 payload, 접근성 안내 등 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `SortableList & QuickOrderModal Component boundary (Vitest + RTL)`: Catches Pointer Events(`pointerdown`/`pointermove`/`pointerup`/`pointercancel`) 드래그 재정렬, 핸들 외 영역 터치 비간섭, `Escape` 취소, 키보드 `ArrowUp`/`ArrowDown` 이동 및 경계 클램핑, `role="status"` 안내, `prefers-reduced-motion` 존중, `QuickOrderModal` 즉시 저장 및 `닫기` 전용 UI(`위로`/`아래로`/`저장`/`취소` 제거) / Misses 실제 모바일 기기(iOS Safari PWA·Android Chrome)의 터치 스크롤 관성 및 실제 픽셀 렌더링·자동 스크롤 체감.
  - `TrackerNoticesManager / TrackerPresetsSection / TrackerRoutineRulesSection Integration boundary (Vitest + RTL with mocked HTTP)`: Catches 3개 화면의 기존 `↑`/`↓`(`▲`/`▼`) 버튼 제거, 드래그·키보드 이동 시 낙관적 UI 즉시 반영 및 `PUT .../reorder` payload(`notice_ids`, `preset_ids`, `rule_ids`), API 실패 시 이전 순서 롤백 및 에러 표시, `busy`/편집 중 드래그 잠금, 프리셋 필드 목록 간 격리, 인라인 버튼(수정/삭제/ON-OFF 토글) 비간섭 / Misses 백엔드 DB 영속성 및 SSE 실시간 동기화(기존 백엔드 reorder API 테스트로 커버).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - `QuickOrderModal`, `BabycareLogging`, `TrackerNoticeManagement`, `TrackerSettingsPresets`, `RoutineRulesSettings` Vitest + RTL 통합 테스트 패턴.

## Out of Scope (범위 제외 사항)

- `QuickActionBar`(가로 스크롤 바)에서의 직접 인라인 드래그 앤 드랍
- 서로 다른 `Activity Type` 또는 입력 필드 그룹 간(cross-list) 프리셋 드래그 이동
- 백엔드 API 또는 DB 스키마 변경
- `Activity Type` 순서의 서버 동기화(`QuickOrderModal`은 기존처럼 기기별 로컬 저장 유지)

## Further Notes (기타 참고사항)

- 기존 테스트 중 `위로`/`아래로`(`↑`/`↓`, `▲`/`▼`) 버튼이나 `QuickOrderModal`의 `저장` 버튼을 클릭하는 테스트들은 각 티켓 범위 내에서 드래그/키보드 핸들 상호작용 기준으로 함께 업데이트해야 합니다.
