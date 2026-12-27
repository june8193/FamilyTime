# 01 — BottomSheetDialog 고정 헤더 분리 및 EntryEditorSheet 상단 저장 적용

**Spec:** [spec.md](../spec.md)

**What to build:** 바텀시트 프레임의 고정 헤더와 독립 스크롤 본문을 분리(하단 `ft-safe-bottom` 84px 여백 제거)하고, 통합된 `EntryEditorSheet` 코어를 통해 `Entry` 상세 수정, 신규 기록, `Active Timer` 보정 3종 시트에 `[취소 | 제목 | 저장]` 상단 고정 액션 헤더(`form` 속성 연동), 최상단 `role="alert"` 오류 슬롯, 하단 `삭제`/보조 액션 분리를 일괄 적용한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 바텀시트가 고정 헤더(`shrink-0`)와 독립 스크롤 본문(`min-h-0 flex-1 overflow-y-auto`)으로 분리되며, 모달 내부 `ft-safe-bottom`이 제거된다.
- [ ] `Entry` 상세 수정(`[취소 | 제목 | 저장]`, `Viewer` 시 `[닫기 | 제목]`), 신규 기록(`[취소 | 제목 | 저장]`, `타이머 시작` 분리), `Active Timer` 보정(`[닫기 | 제목 | 종료]`, `진행 정보 저장`·`타이머 취소` 분리) 3종 모두 상단 고정 헤더에서 `form` 속성으로 정상 제출된다.
- [ ] 중복 `닫기`/`취소` 버튼이 제거되고, `삭제` 및 기록 이력은 본문 최하단에 분리 배치되며, 오류 배너(`role="alert"`)는 스크롤 본문 최상단에 노출된다.
- [ ] 사전 합의된 테스트 심(`Frontend Modal Sticky Header & BottomSheet Seam`) 및 전체 프론트엔드 타입체크·린트·테스트·빌드가 통과한다.
