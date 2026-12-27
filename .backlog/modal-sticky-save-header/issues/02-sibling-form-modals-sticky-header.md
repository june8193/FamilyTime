# 02 — 형제 폼 모달(`WorkoutRoutineModal`·`RoutineRuleModal`) 상단 고정 저장 헤더 통일

**Spec:** [spec.md](../spec.md)

**What to build:** 입력 목록이 긴 `WorkoutRoutineModal`과 `RoutineRuleModal`에도 01의 고정 헤더 슬롯을 적용해 `[취소 | 제목 | 저장]` 상단 고정 액션 헤더(`form` 속성 연동)와 최상단 오류 배너를 통일하고 하단 중복 버튼을 제거한다.

**Blocked by:** 01-bottom-sheet-sticky-header-and-entry-editor-sheet

**Status:** ready-for-agent

- [ ] `WorkoutRoutineModal`과 `RoutineRuleModal`이 상단 고정 `[취소 | 제목 | 저장]` 헤더를 사용하며, 하단 중복 `취소`/`저장` 버튼이 제거된다.
- [ ] 상단 `저장` 버튼이 `form` 속성으로 네이티브 검증 및 제출과 정상 연동되고, 오류 배너(`role="alert"`)가 본문 최상단에 표시된다.
- [ ] `NoticeManagementModal` 등 자체 폼이 없는 바텀시트도 고정 헤더 분리와 하단 여백 정정으로 깨짐 없이 동작한다.
- [ ] 프론트엔드 타입체크, 린트, 전체 테스트, 빌드가 통과한다.
