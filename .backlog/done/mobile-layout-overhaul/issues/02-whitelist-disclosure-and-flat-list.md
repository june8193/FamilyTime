# 02 — 가족 계정 세로 줄바꿈 해결 및 접기·더보기 메뉴 개편

**Spec:** [spec.md](../spec.md)

**What to build:** `가족 계정` 화이트리스트 관리 화면에서 Member 카드 좌측 텍스트 영역이 우측 배지에 밀려 1글자씩 세로 줄바꿈되고 이름이 배지와 겹치던 레이아웃 버그를 해결한다. 아울러 모바일과 PC 모두에서 `구성원 추가` 폼을 `+ 구성원 추가` 토글 버튼 뒤로 접고, Member 목록을 깔끔한 구분선 리스트로 정리하며, 각 Member 행의 관리 액션을 `⋯` 더보기 메뉴 내부로 수납한다.

**Blocked by:** 01-css-layer-and-subtab-pill-fix

**Status:** resolved

- [ ] `가족 계정` 상단 툴바에 총 인원 수와 `+ 구성원 추가` 토글 버튼(`aria-expanded`)이 배치되며, 기본 상태에서는 추가 폼이 접혀 있고 토글 클릭 시 입력 폼이 열리고 추가 완료 후 다시 정리된다.
- [ ] 각 Member 행(`data-testid="member-row-<id>"`)은 아바타 이니셜, 이름, 상태·관리자 배지, 전체 폭 이메일, 활성 세션 수를 겹침이나 1글자 세로 줄바꿈 없이 표시한다.
- [ ] Member별 관리 버튼(`edit-name`, `toggle-active`, `toggle-admin`, `revoke-sessions`, `delete-member` 및 `data-action` 속성 유지)은 각 행의 `⋯` 관리 메뉴 버튼(`aria-expanded`)을 열었을 때 접근·실행 가능하다.
- [ ] `호칭 수정` 클릭 시 인라인 호칭 편집 폼이 정상 동작하고, 초기 관리자(`is_initial_admin`) 보호 비활성화 규칙이 유지된다.
- [ ] 관련 프론트엔드 통합 테스트(`App`, `AppSettingsView`)와 프로덕션 빌드가 통과한다.
