# Spec: 모바일 UI 레이아웃 및 세로 글자 깨짐 전반 개선

## Problem Statement (문제 정의)

1. **한국어 세로 1글자 줄바꿈 및 모바일 터치 타겟(`44×44px`) 충돌**: 전역 스타일에 한국어 어절 유지 줄바꿈(`word-break: keep-all`)이 적용되어 있지 않고, 터치 기기(`@media (pointer: coarse)`)에서 모든 `input:not([type="hidden"])`에 `min-width: 44px; min-height: 44px`가 강제되어 체크박스·라디오 원시 입력 자체가 `44×44px`로 비대해집니다. 여기에 플렉스 행 내부 액션 버튼·배지의 축소 방지(`shrink-0`, `whitespace-nowrap`)가 누락되어 `제거`, `비활성화`, `권한 부여`, `타이머 지원`, `실행 취소` 등의 한글 라벨이 1글자 폭으로 눌리며 세로로 깨집니다. 또한 24시간 일과 블록 차트의 미세 포인트 버튼까지 44px 최소 크기가 강제되어 모바일에서 시간 비례 폭이 왜곡됩니다.
2. **설정 하위 탭 바의 모바일 넘침 및 스크롤 어포던스 부재**: `Tracker` 설정(최대 5개 하위 탭: `기본 · 권한`, `활동 관리`, `입력 프리셋`, `일과 규칙`, `공지`)과 앱 설정(최대 4개 하위 탭)이 `320px~390px` 좁은 폭에서 한 줄을 넘어 잘리지만, 양끝 스크롤 가능 힌트(페이드 마스크)와 탭 전환 시 자동 가시 영역 이동(`scrollIntoView`)이 없어 우측 탭 발견성과 탐색성이 떨어집니다.
3. **다중 버튼 관리 행 및 고정 2열 입력 폼의 모바일 압박**: `320px~430px` 뷰포트(특히 `큰 글씨 모드` 활성화 시)에서 일과 규칙(버튼 5개), 입력 프리셋(버튼 3개), 커스텀 `Activity Type`, `Tracker Role` 구성원, `System Admin` 화이트리스트 등 다중 버튼 행이 한 줄에서 텍스트와 경쟁하며 넘치거나 찌그러집니다. 또한 날짜·시각·프리셋 칩이 결합된 고정 2열 입력(`생년월일`, `이유식 메뉴/양`, `투약 약명/용량`, 시각 범위 등)이 좁은 화면에서 카드를 벗어나거나 내부 칩이 깨집니다.
4. **요약·통계 일별 추이 차트 및 모바일 크롬·토스트 여백 부족**: 요약·통계 대시보드의 일별 추이 행이 모바일에서도 우측 요약 텍스트에 넓은 고정 폭을 할당해 실제 막대 그래프 영역이 `20~60px` 수준으로 소실됩니다. 아울러 모바일 헤더의 긴 이름 말줄임 균형, 멤버 팝오버 뷰포트 경계 제한, 토스트 알림의 화면 좌우 여백 및 액션 버튼 줄바꿈 방지가 미비합니다.

## Solution (해결 방안)

1. **전역 한국어 줄바꿈·터치 타겟 규칙 정립 및 초소형 컨트롤 보호**: 전역 본문에 `word-break: keep-all`과 `overflow-wrap: break-word`, 고정 상·하단 바 가림 방지용 `scroll-padding`을 적용합니다. 터치 타겟 최소 크기(`24px` 기본 / `pointer: coarse` `44px`)는 `:where(...)` 낮은 명시도로 선언하되 원시 `checkbox`·`radio` 입력은 제외하고 이를 감싸는 `<label>`에 위임하며, 24시간 일과 블록 세그먼트와 15색 스와치 원형(가상 요소 히트박스 확장)은 시각 크기 왜곡 없이 터치 사용성을 보장합니다.
2. **페이드 어포던스·자동 스크롤을 갖춘 1줄 하위 탭 바 통일 (프로토타입 옵션 A 확정)**: `Tracker` 설정 및 앱 설정의 하위 탭 바를 빠른 기록 바와 동일한 1줄 가로 스크롤 + 양끝 페이드 마스크(`@supports (animation-timeline: scroll())` 및 `@supports not` 4px 데드존 JS 폴백 공유) 방식으로 통일하고, 클릭·키보드(`ArrowLeft`/`ArrowRight`/`Home`/`End`)·초기 진입 시 활성 탭이 가시 영역으로 자동 스크롤되도록 합니다.
3. **`320px~430px` + `큰 글씨 모드` 대응 반응형 폼(1열 스택) 및 2단 관리 카드 배치 (프로토타입 추천안 확정)**: 날짜·시각·동적 필드·프리셋 칩이 결합된 2열 입력 폼은 모바일에서 1열로 스택(`sm` 이상 2열 복원)하고, 버튼이 많은 관리 목록 행은 모바일에서 상단 정보(전체 폭) + 하단 우측 액션 버튼 행의 2단 카드로 배치(`sm` 이상 1줄 복원)하며 모든 액션 버튼·배지·체크/라디오 라벨의 세로 글자 쪼개짐을 차단합니다.
4. **통계 일별 막대 차트 모바일 2줄 스택 및 네비게이션·시트·토스트 정돈 (프로토타입 추천안 확정)**: 일별 추이 막대 행을 단일 DOM 노드 기반의 모바일 2줄 스택(1줄: 날짜 + 요약 수치, 2줄: 전체 폭 막대 / `sm` 이상 기존 1줄 배치)으로 개선하고, 모바일 헤더·하단 탭바·바텀 시트·관리자 패널·토스트 알림 전반의 뷰포트 넘침과 세로 줄바꿈을 해소합니다.

## User Stories (사용자 스토리)

1. As a `Member` on a mobile touch device (`320px~430px`, including `큰 글씨 모드`), I want Korean button labels, badges, and form controls never to split into vertical 1-character columns and checkboxes/radios to maintain normal glyph sizes with comfortable `44px` label touch areas, so that every screen reads naturally and taps reliably.
2. As a `Member` viewing 24-hour routine blocks or picking an `Activity Type` color on mobile, I want timeline point blocks and 15-color swatches to keep their intended visual proportions without being stretched to `44px` blobs, so that charts remain accurate and palettes stay compact.
3. As a `Tracker` `Owner` or `Editor` (or `Member` in App Settings) on mobile, I want the settings sub-tab bar to stay on a single horizontal row with edge fade hints and automatic scrolling to the selected tab on tap or keyboard navigation, so that I can easily discover and switch across all 5 `Tracker` settings tabs and 4 App settings tabs.
4. As a `Tracker` `Owner` or `Editor` on mobile, I want multi-action management rows (`Tracker Role` members, custom `Activity Type`s, field presets, routine rules, and `Notice`s) and date/time/field inputs to stack cleanly into readable mobile cards and 1-column inputs, so that I can manage tracker configurations at `320px` without horizontal overflow or crushed buttons.
5. As a `Member` viewing the `요약·통계` screen on mobile, I want daily sleep, formula/meal, and diaper trend rows to display the date and summary figures on the top line and a full-width bar chart underneath (reverting to single-row alignment on wider screens), so that both breakdown numbers and bar proportions are clearly legible.
6. As a `Member` logging or editing an `Entry` or `Active Timer` in mobile bottom sheets, I want 2-column inputs with preset chips or `datetime-local` pickers (`이유식`, `투약`, 시작/종료 시각, 새 `Subject` 생년월일) to stack into 1 column on mobile and sheet footer buttons to wrap cleanly without vertical text, so that one-handed mobile logging is effortless.
7. As a `Member` or `System Admin` on mobile, I want the mobile top header, bottom tab bar, member popover, family whitelist inline nickname editor, system log paths/IDs, and toast banners to fit within `320px` viewports with proper edge spacing and unbroken action buttons, so that navigation, administration, and undo notifications never clip or break.

## Implementation Decisions (구현 결정사항)

- **도메인 어휘 및 브라우저 폴백 원칙**:
  - 모든 UI와 테스트 명칭은 프로젝트 도메인 용어집(`Member`, `System Admin`, `Subject`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`, `Notice`)을 준수합니다.
  - 브라우저 지원 정책에 따라 스크롤 기반 CSS 페이드 마스크(`animation-timeline: scroll()`)는 `@supports` / `@supports not` 점진적 향상과 경량 스크롤·리사이즈 폴백을 함께 제공하고, `scrollIntoView` 호출 시 기능 존재 여부(`typeof el.scrollIntoView === 'function'`)와 `prefers-reduced-motion` 설정을 존중합니다.
- **전역 타이포그래피, 스크롤 패딩 및 터치 타겟 계약**:
  - 문서 루트에 상단 고정 모바일 헤더 및 하단 고정 탭바(Safe Area 포함) 높이에 대응하는 `scroll-padding-top` / `scroll-padding-bottom`을 부여해 포커스된 입력 요소가 고정 바 뒤에 가려지지 않게 합니다.
  - 본문 기본 줄바꿈을 `word-break: keep-all` 및 `overflow-wrap: break-word`로 설정해 한글 단어 중간 음절 분리를 막으면서 긴 이메일·경로·식별자는 컨테이너 안에서 안전하게 줄바꿈합니다.
  - 컨트롤 최소 터치 크기(`24px`, `pointer: coarse` 시 `44px`)는 명시도 `0`인 `:where(...)` 선택자로 선언하여 개별 마이크로 컨트롤의 명시적 크기 재정의가 가능하게 하고, 원시 `input[type="checkbox"]`·`input[type="radio"]`는 직접 크기 지정 대상에서 제외한 뒤 `label:has(input[type="checkbox"], input[type="radio"])`가 터치 영역을 담당하도록 합니다.
  - 24시간 일과 블록 스트립 내 시간 비례 세그먼트 버튼은 최소 크기 강제에서 제외(`min-h-0 min-w-0`)하여 15분 단위 시점 블록이 모바일에서 부풀어 오르지 않게 하며, 색상 스와치 라벨은 시각적 원형 크기를 유지한 채 가상 요소(`::after`)로 터치 히트 영역만 확장합니다.
- **1줄 가로 스크롤 하위 탭 바 및 공유 페이드 훅 (프로토타입 `subtabs-prototype.html` 옵션 A 확정)**:
  - 빠른 기록 바의 가로 스크롤 페이드 폴백 로직(4px 데드존 기준 `more-start` / `more-end` 클래스 토글 + `ResizeObserver` / `resize` 감지)을 재사용 가능한 공유 훅으로 추출하여 빠른 기록 바, `Tracker` 설정 하위 탭 바, 앱 설정 하위 탭 바에 공통 적용합니다.
  - 설정 카드 외부 패딩을 모바일에서 한 단계 컴팩트하게 조정해 내부 가용 폭을 넓히고, 하위 탭 리스트는 스크롤바를 숨긴 1줄 가로 스크롤(`flex-nowrap`, `overflow-x-auto`, `scroll-snap-type: inline proximity`)과 탭 항목 축소 방지(`flex-1 shrink-0 whitespace-nowrap`)를 유지합니다.
  - 하위 탭이 클릭, 키보드 방향키(`ArrowLeft`/`ArrowRight`/`Home`/`End`), 또는 초기 진입 파라미터로 활성화될 때 선택된 탭이 가로 스크롤 컨테이너 가시 영역으로 자동 이동하도록 합니다. 기존 `role="tablist"`, `role="tab"`, `aria-selected`, 로빙 `tabIndex` 접근성 계약과 역할별 탭 노출 규칙(`Owner` 5개, `Editor` 4개 등)은 그대로 유지합니다.
- **설정·모달 반응형 입력 그리드 및 2단 관리 카드 배치 (프로토타입 `mobile-ui-overview-prototype.html` 추천안 확정)**:
  - 모바일(`sm` 미만)에서 폭 압박이 큰 2열 입력 그리드(`Tracker` 설정 및 새 `Subject`/`Tracker` 생성 모달의 `대상자 이름` + `생년월일`, 커스텀 `Activity Type` 동적 필드의 `이름` + `타입`, 일과 규칙 모달의 `시작/종료 시각`, AI 일과 복사 모달의 직접 선택 `시작일/종료일`, 기록 상세·타이머 보정 시트의 `이유식 메뉴/양` 및 `투약 약명/용량`)를 `1열(모바일) → 2열(sm 이상)` 반응형 그리드로 전환하고 날짜·시각 입력에 `min-w-0 max-w-full`을 부여합니다.
  - 액션 컨트롤이 여러 개 붙는 관리 목록 행(`Tracker Role` 구성원 행, 커스텀 `Activity Type` 목록 행, 일과 규칙 5버튼 행)은 모바일에서 상단에 제목·배지·요약 정보를 전체 폭으로 배치하고 하단 우측에 액션 버튼 그룹을 배치하는 2단 레이아웃(`sm` 이상에서는 좌우 1줄 배치)으로 구성합니다. 입력 프리셋 항목과 `Notice` 관리 행, `System Admin` 화이트리스트/시스템 로그 행 역시 텍스트 영역(`min-w-0 flex-1`, 긴 이메일·로그 경로·`request_id`는 `break-all`)과 액션 버튼 그룹(`shrink-0`, 버튼 `whitespace-nowrap`)을 분리해 세로 글자 깨짐과 가로 오버플로우를 방지합니다.
  - 기존의 모든 버튼 접근성 이름(`aria-label` 및 텍스트), `role="switch"`, `data-testid` 식별자는 변경하지 않습니다.
- **요약·통계 일별 추이 행의 단일 DOM 모바일 2줄 스택 (프로토타입 `mobile-ui-overview-prototype.html` 추천안 확정)**:
  - 일별 수면·분유/식사·기저귀 추이 행은 스크린 리더 중복 읽기와 텍스트 쿼리 왜곡을 막기 위해 날짜와 요약 수치를 DOM에 단 한 번만 렌더링하면서, 모바일(`sm` 미만)에서는 1줄에 `[날짜 — 요약 수치]` 양끝 정렬, 2줄에 가로 전체 폭(`w-full`) 누적 막대를 배치하고, `sm` 이상에서는 `sm:contents`와 플렉스 순서를 이용해 기존의 `[고정폭 날짜] [가변 막대] [우측 고정폭 요약 수치]` 1줄 레이아웃으로 복원합니다.
  - `오늘 요약` 3열 KPI와 통계 대시보드 4열 KPI 및 화면 테마 3분할 토글·Dev 로그인 역할 그리드는 `320px` 극소 폭(및 큰 글씨 모드)에서 넘치지 않도록 `360px` 브레이크포인트를 활용한 단계적 열 전환을 적용하고, 통계 기간 이동 바(`< 시작일 ~ 종료일 >`)의 날짜 범위가 두 줄로 꺾이지 않게 보호합니다.
- **모바일 네비게이션 크롬, 바텀 시트 및 토스트 정돈**:
  - 상단 모바일 헤더에서 좌측 `Tracker` 전환 트리거와 우측 `Member` 메뉴 트리거 모두 말줄임(`min-w-0` / 최대 폭 제한 + `truncate`)을 적용해 긴 호칭이 `Tracker` 이름을 밀어내지 않도록 하고, 모바일 멤버 팝오버에 `max-w-[calc(100vw-2rem)]`을 부여합니다. 모바일 하단 탭바는 버튼 좌우 패딩을 모바일에 맞게 조여 `320px` + `큰 글씨 모드`에서도 4개 탭(`기록`, `요약·통계`, `트래커 설정`, `앱 설정`) 라벨이 여유 있게 수용되도록 합니다(접근성 버튼 이름은 불변 유지).
  - 기록 상세·`Active Timer` 보정 바텀 시트의 모유수유 추천 방향 배지 헤더와 시트 하단 다중 액션 바에 안전한 줄바꿈(`flex-wrap`) 및 버튼 `shrink-0 whitespace-nowrap`을 적용하고, 인라인 프리셋 빠른 저장 칩에 최대 폭 말줄임을 부여합니다.
  - 상단 레이어(`popover="manual"`) 토스트 영역에 뷰포트 좌우 여백을 추가하고 메시지 영역(`min-w-0 flex-1 break-words`)과 `실행 취소`·`닫기` 버튼(`shrink-0 whitespace-nowrap`)을 분리해 긴 알림 문구에서도 버튼이 세로로 깨지지 않게 합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 스타일 구현체에 과도하게 결합하기보다 전역 스타일시트 핵심 불변 계약, 스크롤 어포던스 상태 전이 및 포커스/스크롤 동작, 반응형 레이아웃 컨테이너 계약, 그리고 모든 기존 CRUD·네비게이션·통계·모달 사용자 시나리오의 회귀 없음을 공개 컴포넌트 경계에서 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Global Stylesheet & Micro-Control DOM Contract boundary (Vitest + stylesheet contract & RTL)`: Catches 본문 한국어 어절 유지(`word-break: keep-all`)·긴 문자열 줄바꿈(`overflow-wrap: break-word`), `pointer: coarse` 44px 규칙의 원시 `checkbox`/`radio` 제외 및 `<label>` 위임, 24시간 일과 블록 세그먼트(`min-h-0 min-w-0`)와 색상 스와치 원형의 터치 타겟 크기 왜곡 방지 / Misses 실제 모바일 브라우저 엔진의 서브픽셀 레이아웃 계산.
  - `Horizontal Scrollable Sub-Tab Component boundary (Vitest + RTL with scrollport/scrollIntoView stubs)`: Catches `Tracker` 설정(5개 탭)·앱 설정(최대 4개 탭)·빠른 기록 바의 공유 가로 스크롤 페이드 폴백 클래스(`more-start`/`more-end`) 토글, 클릭·키보드(`ArrowLeft`/`ArrowRight`/`Home`/`End`) 전환 시 활성 탭 `scrollIntoView` 호출 및 미지원 환경 안전 가드, 역할별 탭 노출 불변성 / Misses 네이티브 CSS `animation-timeline: scroll()` 마스크의 실제 GPU 페인팅.
  - `Tracker & App Settings Management Views integration boundary (Vitest + RTL with mocked HTTP)`: Catches 설정 폼 날짜·시각·동적 필드의 모바일 1열 스택(`sm` 2열), 다중 버튼 관리 행(`Tracker Role` 구성원·커스텀 `Activity Type`·입력 프리셋·일과 규칙·`Notice`·`System Admin` 화이트리스트/로그)의 모바일 2단 배치 및 액션 버튼 `whitespace-nowrap` 보호, 인라인 호칭 편집 입력 `min-w-0` 확장 및 기존 설정 CRUD·순서 이동 동작 보존 / Misses 실제 백엔드 DB 영속성.
  - `Mobile Navigation, Record/Timer Bottom Sheets, Stats Bar Rows & Toast Region integration boundary (Vitest + RTL with mocked HTTP)`: Catches 모바일 헤더 말줄임·멤버 팝오버 뷰포트 폭 제한, 바텀 시트 2열 입력(이유식·투약·시각)의 모바일 1열 전환 및 하단 버튼 줄바꿈 보호, 통계 일별 추이 막대 행의 중복 없는 단일 DOM 기반 모바일 2줄 스택(`sm` 1줄), 토스트 알림 좌우 여백 및 `실행 취소`/`닫기` 버튼 줄바꿈 방지 / Misses 실기기 iOS Safari 네이티브 날짜·시간 피커 팝업 렌더링.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 기존 빠른 기록 바 가로 스크롤 페이드 테스트, `Tracker` 설정 하위 탭·역할별 노출 및 키보드 탐색 테스트, 일과 규칙·커스텀 활동·프리셋·공지 관리 통합 테스트, 통계 대시보드 5종 차트 및 주 네비게이션 Vitest + React Testing Library 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 백엔드 API, 데이터베이스 스키마, 인증·권한(RBAC) 로직 변경
- 데스크톱(`lg` 이상) 좌측 사이드바 중심의 전체 정보 구조(IA) 변경
- 설정 하위 탭을 모바일 드롭다운(`<select>`)이나 다중 행 그리드로 바꾸는 대안(프로토타입 검토에서 옵션 A로 확정되어 제외)
- 관리 목록의 순서 이동·편집·삭제 버튼을 별도 팝오버(`⋯` 더보기 메뉴)로 숨기는 대안(2단 카드 배치로 확정되어 제외)

## Further Notes (기타 참고사항)

- 본 스펙의 하위 탭 스크롤 UX, 터치 타겟 위임, 관리 행 2단 배치, 통계 막대 2줄 스택 결정은 대화 중 검토한 인터랙티브 프로토타입(`subtabs-prototype.html`, `mobile-ui-overview-prototype.html`)과 **Modern Web Guidance**(`tabs`, `form-factor-adaptation`, `single-line-overflow`) 권장 패턴을 기반으로 확정되었습니다.
