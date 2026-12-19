# 04 — 모바일 상·하단 크롬 개편 및 설정 뷰 플랫화

**Spec:** [spec.md](../spec.md)

**What to build:** 모바일·태블릿(`< 1024px`)의 바깥 여백을 제거하고 화면 맥락별 상단 헤더(`앱 설정`은 Tracker 선택기 숨김, `트래커 설정`은 컨텍스트 타이틀+Tracker 선택기, `기록`/`요약·통계`는 월령·`+ 공지` 통합)와 하단 탭 활성 캡슐(Pill) 인디케이터를 적용한다. 또한 `앱 설정`과 `트래커 설정`의 외곽·내부 카드를 `< 1024px`에서 Edge-to-Edge 구분선 섹션으로 평탄화하면서, 데스크톱(`>= 1024px`)의 사이드바와 외곽 카드 틀은 그대로 유지한다.

**Blocked by:** 02-whitelist-disclosure-and-flat-list, 03-system-logs-filter-chips-and-collapsible-storage

**Status:** resolved

- [ ] `< 1024px` 레이아웃 래퍼에서 바깥 좌우·상하 패딩이 제거되고, `>= 1024px`에서는 기존 사이드바 그리드와 여백이 유지된다.
- [ ] 모바일 상단 헤더가 `앱 설정`에서는 `mobile-tracker-trigger`를 숨기고 `앱 설정` 타이틀을 표시하며, `트래커 설정`에서는 타이틀과 컴팩트 `mobile-tracker-trigger`를 함께 표시하고, `기록`/`요약·통계`에서는 Tracker·Subject·월령 및 `+ 공지`/`읽기 전용` 맥락을 표시한다.
- [ ] 모바일 하단 내비게이션 활성 탭 아이콘에 Pill 캡슐 배경 인디케이터가 표시되고, System Admin의 미확인 오류 배지가 `앱 설정` 아이콘에 함께 반영된다.
- [ ] `앱 설정`과 `트래커 설정` 및 내부 섹션들이 `< 1024px`에서 Edge-to-Edge 구분선 섹션으로 렌더링되며 `>= 1024px`에서는 기존 카드 프레임과 헤딩을 유지한다.
- [ ] 관련 프론트엔드 통합 테스트(`PrimaryNavigation`, `AppSettingsView`, `TrackerSettingsMobileLayout`, `TrackerShell`)와 프로덕션 빌드가 통과한다.
