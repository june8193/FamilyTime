# 01 — 전역 CSS 레이어 격리 및 서브탭 Pill 전환

**Spec:** [spec.md](../spec.md)

**What to build:** 전역 터치 타겟 규칙(`min-width: 44px` 등)을 `@layer base`로 격리하여 유틸리티 클래스와의 캐스케이드 충돌을 제거하고, `앱 설정` 및 `트래커 설정` 서브탭을 자연 폭(`flex-none shrink-0 whitespace-nowrap`)의 가로 스크롤 Pill 칩으로 전환해 좁은 화면에서 탭 박스가 축소되거나 라벨·배지가 겹치는 버그를 해결한다. 또한 `flex-wrap` + `min-w-0 flex-1` 조합으로 텍스트 열이 찌그러지는 섹션 헤더·배너를 반응형 스택 구조로 교정한다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] 전역 스타일시트의 24px 및 `pointer: coarse` 44px `:where(...)` 터치 타겟 규칙이 `@layer base` 내부로 이동되고, 전역 스타일시트 계약 테스트가 이를 검증한다.
- [ ] `앱 설정`과 `트래커 설정` 서브탭 버튼에서 `flex-1`이 제거되고 `flex-none shrink-0 whitespace-nowrap`이 적용되어, 모든 탭과 미확인 오류 배지가 자연 폭을 유지한 채 가로 스크롤된다.
- [ ] 선택된 서브탭 Pill은 색상 단독 표시를 피하고 테두리·밑줄 등 형태 단서를 병행하며, 기존 WAI-ARIA `tablist`/`tab`/`tabpanel` 및 키보드 내비게이션(좌우/Home/End)이 정상 동작한다.
- [ ] 기본 Activity 색상 설정 헤더, 일과 규칙 헤더, 업데이트 배너의 `flex-wrap` + `min-w-0 flex-1` 충돌이 제거되어 좁은 화면에서도 텍스트 열이 세로로 찌그러지지 않는다.
- [ ] 관련 프론트엔드 테스트(`globalStylesContract`, `AppSettingsView`, `TrackerSettingsSubTabs`)와 프로덕션 빌드가 통과한다.
