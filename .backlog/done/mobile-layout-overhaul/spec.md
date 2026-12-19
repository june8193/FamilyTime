# Spec: FamilyTime 모바일 레이아웃 개선 및 GitHub 모바일 스타일 UI 개편

## Problem Statement (문제 정의)

1. **서브탭 축소 및 텍스트·배지 겹침**: `앱 설정`과 `트래커 설정`의 서브탭 버튼이 동일 폭 분할(`flex-1`)과 전역 터치 타겟 규칙(`min-width: 44px`)의 충돌로 인해 좁은 모바일 화면에서 콘텐츠 폭보다 작게 축소된다. 이로 인해 활성 탭 박스 밖으로 라벨(`시스템 로그`, `기본 · 권한`)과 미확인 오류 배지(`9`)가 넘쳐 인접 탭과 겹치고, 가로 스크롤도 정상 동작하지 않는다.
2. **가족 화이트리스트 카드의 1글자 세로 줄바꿈 및 배지 겹침**: `가족 계정` 탭의 Member 카드에서 줄바꿈 허용 플렉스 컨테이너(`flex-wrap`) 내부의 좌측 텍스트 열(`min-w-0 flex-1`, 기준 폭 0)이 우측 배지 묶음(`활성`, `시스템 관리자`, `초기 관리자 (보호됨)`)에 밀려 수 픽셀 폭으로 찌그러진다. 그 결과 Member 이름과 배지가 겹치고, 이메일과 활성 세션 수가 한 글자씩 세로로 줄바꿈된다.
3. **다중 중첩 카드와 과밀한 폼으로 인한 모바일 가독성 저하**: 모바일(`360px~390px`)에서 바깥 여백, 외곽 뷰 카드, 내부 섹션 카드, 개별 항목 카드가 3~4중으로 겹쳐 가용 가로 폭을 크게 소모한다. 또한 `시스템 로그`의 상시 펼쳐진 보관 설정·4칸 필터 박스와 `가족 계정`의 상시 노출 추가 폼·4버튼 액션 바가 첫 화면을 점유해 핵심 목록이 화면 아래로 밀려나고, `기록` 화면에서는 상단 헤더의 Tracker 선택기와 본문 상단 타이틀 카드가 중복 표시된다.

## Solution (해결 방안)

1. **전역 CSS 레이어 격리 및 자연 폭 가로 스크롤 Pill 서브탭**: 전역 터치 타겟(`24px` 및 `pointer: coarse` `44px`) 규칙을 `@layer base`로 감싸 유틸리티 클래스가 덮어쓰이지 않게 한다. 서브탭은 `flex-1` 대신 자연 폭(`flex-none shrink-0 whitespace-nowrap`)의 가벼운 Pill 칩 스트립으로 전환하고, 좌우 페이드 힌트와 Forced-Colors 안전 선택 표시를 유지한다. `flex-wrap` + `min-w-0 flex-1` 충돌로 텍스트 열이 찌그러지는 섹션 헤더·배너도 반응형 스택 레이아웃으로 교정한다.
2. **모바일·태블릿(`< 1024px`) Edge-to-Edge 플랫 레이아웃 & 데스크톱(`>= 1024px`) 카드 유지**: 모바일·태블릿에서는 4개 주 뷰(`기록`, `요약·통계`, `트래커 설정`, `앱 설정`)의 바깥 여백과 외곽 카드 테두리를 걷어내고, GitHub 모바일 스타일의 얇은 구분선(Divider) 기반 플랫 섹션으로 전환한다. 단, `요약·통계`의 4칸 핵심 지표(KPI)는 내부 작은 타일로 유지하고, 데스크톱(`>= 1024px`)에서는 기존 좌측 사이드바와 외곽 카드 상자 틀을 그대로 유지한다.
3. **컨텍스트 기반 모바일 상·하단 크롬 개편**:
   - `앱 설정` 진입 시 모바일 상단 헤더에서 Tracker 선택기를 숨기고 `앱 설정` 타이틀과 Member 메뉴만 표시한다.
   - `트래커 설정` 진입 시 `트래커 설정` 타이틀과 컴팩트 Tracker 선택기 필을 함께 표시한다.
   - `기록` / `요약·통계`에서는 Tracker 선택기에 Subject·월령 부제를 통합하고(`기록`에서는 `+ 공지` / `읽기 전용` 포함), 모바일에서 중복되던 본문 상단 타이틀 카드를 숨긴다.
   - 모바일 하단 내비게이션 활성 탭 아이콘에 캡슐(Pill) 배경 인디케이터를 적용한다.
4. **온디맨드 접기(Disclosure) 및 액션 압축 (모바일·PC 공통)**:
   - `가족 계정`에서 `구성원 추가` 폼을 `+ 구성원 추가` 토글 버튼 뒤로 접고, Member 목록을 구분선 리스트로 정리하며, 각 Member의 관리 액션(`호칭 수정`, `비활성화/활성화`, `관리자 부여/해제`, `세션 회수`, `삭제`)을 행 우측 `⋯` 관리 메뉴로 수납한다.
   - `시스템 로그`에서 4칸 세로 필터 박스를 한 줄 가로 스크롤 필터 칩 바(`레벨`, `소스`, `날짜`, `검색` 토글, `보관 설정` 토글)로 압축하고, `로그 보관 설정`은 기본 접힘 상태로 두되 `is_fallback === true` 경로 폴백 경고 시에는 자동 펼침과 경고 배너를 즉시 노출한다.

## User Stories (사용자 스토리)

1. As a Member using a narrow mobile device, I want `앱 설정` and `트래커 설정` sub-tabs to keep their natural label width and scroll horizontally as Pill chips, so that tab labels and unread error badges never overlap or clip.
2. As a System Admin, I want the `가족 계정` Member list to display each Member's name, status/role badges, email, and active session count without vertical single-character wrapping, so that I can read Member details cleanly on any screen width.
3. As a System Admin, I want the `구성원 추가` form and per-Member management buttons (`호칭 수정`, `활성/비활성`, `관리자 부여/해제`, `세션 회수`, `삭제`) tucked behind `+ 구성원 추가` and `⋯` toggles on both mobile and desktop, so that the Member directory is scannable at a glance.
4. As a System Admin, I want `시스템 로그` filters compressed into a single-row horizontal chip bar and `로그 보관 설정` collapsed by default (while auto-expanding on `is_fallback` warnings), so that system log events appear immediately above the fold on mobile and desktop.
5. As a Member on mobile or tablet (`< 1024px`), I want the top header to reflect the active view context (hiding the Tracker switcher in `앱 설정`, integrating Tracker age and `+ 공지` in `기록`), and the bottom tab bar to highlight the active icon with a Pill capsule, so that navigation feels clear and uncluttered.
6. As a Member on mobile or tablet (`< 1024px`), I want `기록`, `요약·통계` (with compact KPI tiles), `트래커 설정`, and `앱 설정` to use Edge-to-Edge divider sections instead of multi-nested cards, while keeping the existing card frame on desktop (`>= 1024px`), so that narrow screens gain usable width without changing the desktop experience.

## Implementation Decisions (구현 결정사항)

- **CSS 캐스케이드 계층 계약**: 전역 터치 타겟 규칙(`:where(...)` `24px` 및 `@media (pointer: coarse)` `44px`)은 반드시 `@layer base` 내부에 배치하여 Tailwind v4 `@layer utilities` 클래스(`min-w-0`, `min-w-fit` 등)와 충돌하지 않도록 한다.
- **서브탭 상태 및 접근성 계약**: `AppSettingsView`와 `TrackerSettingsView`의 서브탭은 WAI-ARIA `tablist` / `tab` / `tabpanel` 역할, `aria-selected`, roving `tabIndex`, 좌우/Home/End 키보드 탐색, 가로 스크롤 페이드(`ft-subtab-scroller`)를 유지한다. 선택 표시는 색상 단독(WCAG 1.4.1)을 피하고 테두리·밑줄 등 형태 단서를 병행한다.
- **반응형 분기점 계약**: 모바일/태블릿 플랫 레이아웃과 데스크톱 카드 레이아웃의 전환 기준점은 기존 내비게이션 전환 기준인 `1024px`(`lg:`)으로 통일한다.
- **백워드 호환성 및 데이터 속성 계약**:
  - `AdminWhitelistPanel`의 Member 행(`data-testid="member-row-<id>"`)과 `⋯` 메뉴 내부 액션 버튼의 `data-action` 속성(`edit-name`, `toggle-active`, `toggle-admin`, `revoke-sessions`, `delete-member`)은 그대로 유지한다.
  - `AdminSystemLogsPanel`의 필터 컨트롤은 접근 가능한 이름(`로그 레벨`, `소스`, `날짜`, `키워드 검색`)을 유지하고, `AdminLogStorageSettings`는 접힌 상태에서도 마운트 시 설정을 조회하여 `is_fallback === true`인 경우 `[data-testid="log-fallback-warning"]`과 입력 폼을 자동 노출한다.
  - 모바일 헤더 트리거(`mobile-tracker-trigger`, `mobile-member-trigger`) 및 팝오버(`mobile-member-popover`)는 컨텍스트에 따라 `mobile-tracker-trigger`가 `앱 설정`에서만 생략되며, `기록`/`요약·통계`/`트래커 설정`에서는 기존 시트 전환 동작을 유지한다.
- **브라우저 지원 정책 준수**: `GEMINI.md`의 Baseline Widely Available / Progressive Enhancement 원칙에 따라, 신규 CSS 기능(스크롤 페이드 등)의 기존 `@supports` 폴백 구조를 훼손하지 않는다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부 클래스 나열보다 사용자·관리자 관점의 외부 관찰 동작(탭 전환, 접기/펼치기, 폴백 경고 자동 노출, 필터링, 역할 기반 뷰 제한, 모바일 헤더·하단 탭 상태)을 우선 검증한다.
- **핵심 테스트 심 (Pre-agreed Seams)**:
  - **전역 스타일시트 계약 테스트**: Catches `@layer base` 터치 타겟 레이어 격리, 한국어 줄바꿈(`keep-all`), 가로 스크롤 페이드/스크롤바 숨김 CSS 규칙 회귀 / Misses 실제 브라우저의 픽셀 단위 계산 폭·터치 영역 실측.
  - **앱 셸·뷰 통합 테스트 (App / TrackerShell / AppSettingsView / TrackerSettingsView)**: Catches 4개 주 뷰 전환, 컨텍스트별 모바일 상단 헤더·하단 탭 캡슐 표시, 서브탭 키보드/클릭 전환 및 비축소 계약, `가족 계정`·`시스템 로그` 접기/펼치기 및 폴백 경고 자동 노출, API 연동 흐름 / Misses 360px/375px 실기기 렌더링에서의 픽셀 클리핑 및 시각적 밸런스.
  - **프로덕션 빌드 검증 (TypeScript + Vite)**: Catches 타입 불일치, Tailwind v4 CSS 레이어/구문 오류, 번들링 실패 / Misses 런타임 DOM 동작 및 시각적 레이아웃 결함.
- **참고할 기존 테스트 패턴**: 기존 `globalStylesContract.test.ts`, `AppSettingsView.test.tsx`, `TrackerSettingsSubTabs.test.tsx`, `TrackerSettingsMobileLayout.test.tsx`, `AdminLogStorageSettings.test.tsx`, `SystemLogsViewer.test.tsx`, `PrimaryNavigation.test.tsx`, `App.test.tsx` 패턴을 따른다.

## Out of Scope (범위 제외 사항)

- 백엔드 FastAPI 엔드포인트, SQLite 스키마, SSE 동기화 프로토콜 변경
- 데스크톱(`>= 1024px`) 좌측 사이드바 및 외곽 카드 프레임 제거
- 새로운 Activity Type, Entry 필드, 통계 차트 종류, Notice 기능 추가

## Further Notes (기타 참고사항)

- 본 스펙의 모바일 레이아웃 방향성과 인터랙션 구조는 대화 중 제작한 비교 프로토타입([mobile-layout-prototype.html](file:///C:/Users/june8/.gemini/antigravity/brain/bcb5487a-a9ea-4f73-9e81-af9c819556ee/mobile-layout-prototype.html))의 1안(버그 수정 + Pill 서브탭)과 2안(GitHub 모바일 스타일 플랫 리스트·크롬·접기 UI) 통합안을 기준으로 확정되었다.
