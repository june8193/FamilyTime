# 01 — 전역 한국어 줄바꿈·터치 타겟 정비 및 페이드 가로 스크롤 하위 탭 바 도입

**Spec:** [spec.md](../spec.md)

**What to build:** 한글 어절 중간 세로 쪼개짐과 모바일(`pointer: coarse`) 체크박스·라디오·24시간 블록 44px 비대화 버그를 전역 스타일과 마이크로 컨트롤에서 해결하고, 빠른 기록 바의 가로 스크롤 페이드 어포던스 로직을 공유 훅으로 추출하여 `Tracker` 설정(5개 탭) 및 앱 설정(최대 4개 탭) 하위 탭 바에 1줄 페이드 가로 스크롤과 선택 탭 자동 가시 영역 스크롤(`scrollIntoView`)을 적용합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 전역 스타일시트에 고정 상·하단 모바일 바 높이를 고려한 `scroll-padding-top` / `scroll-padding-bottom`과 본문 `word-break: keep-all`, `overflow-wrap: break-word`를 적용해 한글 단어가 1글자씩 세로로 쪼개지지 않도록 한다.
- [ ] 기본(`24px`) 및 모바일 터치(`@media (pointer: coarse)` `44px`) 최소 타겟 규칙을 `:where(...)` 선택자로 선언하되 원시 `input[type="checkbox"]`·`input[type="radio"]`를 직접 크기 지정에서 제외하고 `label:has(input[type="checkbox"], input[type="radio"])`가 터치 영역을 담당하도록 변경한다.
- [ ] 24시간 일과 블록 스트립의 시간 비례 세그먼트 버튼이 터치 환경에서도 `44px`로 부풀지 않도록 최소 크기 강제에서 제외(`min-h-0 min-w-0`)하고, 15색 스와치 선택기의 초기화 알약 라벨(`whitespace-nowrap`) 및 원형 스와치(시각 크기 유지 + 가상 요소 터치 영역 확장)가 왜곡 없이 렌더링된다.
- [ ] 가로 스크롤 컨테이너의 양끝 페이드 마스크 CSS(`@supports (animation-timeline: scroll())` 및 `@supports not` 폴백)와 4px 데드존 기반 `more-start` / `more-end` 상태 토글 훅을 공유화하여 빠른 기록 바, `Tracker` 설정 하위 탭 바, 앱 설정 하위 탭 바에 일관되게 적용하고 하위 탭 바의 기본 스크롤바를 숨긴다.
- [ ] `Tracker` 설정과 앱 설정에서 하위 탭을 클릭하거나 키보드(`ArrowLeft`, `ArrowRight`, `Home`, `End`)로 이동하거나 초기 탭으로 진입할 때 활성 탭이 가로 스크롤 가시 영역으로 자동 이동하며(`prefers-reduced-motion` 존중 및 `scrollIntoView` 미지원 테스트 환경 안전 가드 포함), 기존 `Owner`/`Editor`/`Viewer` 및 `System Admin` 탭 노출·접근성 계약이 모두 유지된다.
- [ ] 전역 스타일·마이크로 컨트롤 계약 테스트와 하위 탭 가로 스크롤·페이드·자동 스크롤 컴포넌트 테스트가 통과한다.
