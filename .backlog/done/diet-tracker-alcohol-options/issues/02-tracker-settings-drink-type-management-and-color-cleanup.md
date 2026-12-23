# 02 — 트래커 설정 주종 관리·기본값 복원 및 음주 세부 색상 제거

**Spec:** [spec.md](../spec.md)

**What to build:** 트래커 설정(활동 관리 > 음주)에서도 트래커별 주종 목록을 추가·삭제하고 `기본 주종 복원`을 수행할 수 있게 하며, 음주 Activity Type의 주종별 세부 색상(`subtype_colors`)을 백엔드·프론트엔드에서 제거해 대표색 1개만 사용하도록 정리합니다.

**Blocked by:** 01-multi-select-drink-type-and-inline-management

**Status:** resolved

- [ ] 트래커 설정 > 활동 관리 > 음주 편집 UI에서 주종 추가·삭제 및 `기본 주종 복원`(오버라이드 초기화로 기본 5종 복원)이 동작한다.
- [ ] Viewer 권한에서는 주종 편집 및 복원 컨트롤이 비활성화되거나 노출되지 않는다.
- [ ] 음주 Activity Type의 `subtype_colors` 설정 API 및 추천 색상 프리셋에서 주종별 세부 색상을 제거하고, 음주 Entry 렌더링은 대표색 1개만 사용한다.
- [ ] 활동 관리 UI에서 음주 세부 색상 선택 영역이 노출되지 않는다.
- [ ] 백엔드 HTTP API 통합 테스트 및 프론트엔드 컴포넌트 통합 테스트가 모두 통과한다.
