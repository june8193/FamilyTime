# Spec: 데스크탑·모바일 UI 전면 개편 (Warm Paper 테마 · 단일 집중형 메뉴 분리)

## Problem Statement (문제 정의)

현재 FamilyTime 웹 앱은 데스크탑 3컬럼 및 모바일 단일 컬럼 화면에 트래커 헤더, 보기 전환 탭, `Active Timer` 배너, `빠른 기록` 바, `Entry` 타임라인, `System Admin` 전용 가족 화이트리스트 관리, 경과 요약 배너, 오늘 요약 카드까지 최대 7~8개 카드가 한 화면에 동시에 노출되어 가시성이 크게 떨어집니다. 특히 `System Admin` 권한이 있는 `Member`는 매일 확인하는 타임라인 바로 아래에 시스템 관리 기능인 가족 화이트리스트 패널이 상시 노출되어 불편하고, 반대로 모바일에서는 자주 확인하는 경과 요약과 오늘 요약이 타임라인과 화이트리스트 맨 아래로 밀려 있습니다.

또한 모바일(및 Chromium 계열 브라우저)에서 탭 패널 두 개를 동일 CSS Grid 셀에 겹쳐 두고 비활성 패널에 `hidden="until-found"`(`content-visibility: hidden`)만 부여해, 투명한 비활성 패널 박스가 `기록` 버튼과 `Entry` 타임라인 위를 덮어 터치·클릭 이벤트를 가로채는 치명적인 조작 불능 버그가 존재합니다. 시각적으로도 시맨틱 CSS 변수와 하드코딩된 밝은 배경/회색 유틸리티 클래스가 혼재해 다크모드가 반쪽만 동작하며, 다중 중첩 카드("박스 속 박스"), 이모지 아이콘 혼용, 영문 개발자 용어 배지(`Subject > Tracker`, `System Admin`, `Owner`, `Editor`, `Viewer`), 실제 시트 입력 방식과 어긋나는 `빠른 기록` 명칭이 겹쳐 전형적인 AI 생성 템플릿 인상을 줍니다.

## Solution (해결 방안)

인터랙티브 UI 프로토타입 검토(`/grill-me`)를 통해 확정한 **구조 A(단일 집중형 메뉴 분리)**, **Warm Paper 테마**, **모바일 동선 3**, **경과 요약 배치 1**, **트래커 설정 구성 1**을 적용하여 데스크탑과 모바일 UI를 전면 개편합니다.

1. **단일 집중형 뷰 분리(구조 A) 및 화이트리스트 독립 메뉴화**: 한 화면에 모든 카드를 쌓는 대신 `기록`(`log`), `요약·통계`(`summary`, `babycare` `Category` 전용), `트래커 설정`(`settings`, `Owner` 전용), `가족 계정`(`whitelist`, `System Admin` 전용) 4개 독립 뷰로 분리하고, 비활성 뷰가 포인터·터치 이벤트를 가로채지 않도록 근본 수정합니다.
2. **역할이 명확한 반응형 내비게이션(데스크탑 좌측 사이드바 · 모바일 동선 3)**: 데스크탑은 좌측 사이드바 + 중앙 단일 집중 컬럼(`max-w-3xl`)으로 정돈하고, 모바일은 좌상단 `Tracker` 전환 바텀시트 + 우상단 프로필(화면 테마·로그아웃) 팝오버 + 하단 고정 탭 바로 한 손 조작성을 높입니다.
3. **`기록` 뷰 밀도 최적화**: 최상단에 무거운 카드 대신 **컴팩트 경과 요약 알약(Pill) 스트립 + 설정 아이콘 버튼(배치 1)**을 두고, `빠른 기록`은 **`기록`**으로 개명하여 세로 공간을 아끼는 **한 줄 가로 스크롤 바**로 유지하며, 타임라인은 중첩 박스를 걷어낸 헤어라인 시간축 리스트로 정돈합니다.
4. **`트래커 설정` 인라인 세그먼트화(구성 1)**: 비좁은 팝업 모달이던 `Tracker` 설정을 독립 뷰로 전환하고 상단 3개 서브 세그먼트(`기본 · 권한` / `커스텀 활동` / `입력 프리셋`)로 분리합니다.
5. **Warm Paper 테마 & 단색 라인 SVG 아이콘 통일**: 라이트·다크 전 영역을 따뜻한 페이퍼·테라코타·세이지 그린 시맨틱 토큰으로 100% 통일하고, 이모지 활동 아이콘을 `1.75px` 단색 라인 SVG 세트로 교체하며, 영문 개발자 배지를 자연스러운 한국어로 정리합니다.

## User Stories (사용자 스토리)

1. As a `Member` on mobile or desktop, I want tapping activity buttons and `Entry` rows in the `기록` view to always open the corresponding creation or detail sheet reliably—even while an `Active Timer` is running—so that logging and editing never freeze or get blocked by invisible tab overlays.
2. As a `Member`, I want the workspace separated into focused views (`기록`, `요약·통계`, `트래커 설정`, `가족 계정`), so that each screen serves one clear purpose without 7–8 competing cards stacked together.
3. As a `System Admin`, I want family Google account whitelist management moved out from underneath the daily `Entry` timeline into its own dedicated `가족 계정` menu view (and auto-selected when visiting `/admin`), so that routine family tracking stays clean while system administration remains one tap away.
4. As a `Member` on mobile, I want a top-left `Subject · Tracker ▾` button that opens a `Tracker` switcher bottom sheet, a top-right profile button (`호칭 ▾`) that opens a theme & logout popover, and a bottom tab bar for view switching, so that I can navigate comfortably one-handed without a heavy full-screen drawer.
5. As a `Member` on desktop, I want a clean left sidebar containing the `Tracker` switcher, primary `Tracker` views, and a separated bottom system/account area (`가족 계정 관리`, theme selector, logout) paired with a centered single-column main workspace, so that visual scanning stays effortless on wide screens.
6. As a `Member`, I want a compact elapsed-time pill strip (`마지막 식사`, `수면`, `기저귀` 등) with a trailing settings icon button right at the top of the `기록` view, so that I can check elapsed intervals before logging and customize visible items in place without a bulky card.
7. As an `Owner` or `Editor`, I want the activity action bar renamed from `빠른 기록` to `기록` (without noisy count suffixes) and kept as a single horizontal scrollable row with `큰 글씨` and `순서 변경` controls, so that the `Entry` timeline stays visible high above the fold.
8. As a `Member`, I want the `Entry` timeline rendered as a clean date-grouped hairline list rather than nested bordered boxes, so that daily history reads like a calm journal rather than a cluttered dashboard.
9. As an `Owner`, I want `트래커 설정` rendered as an inline view divided into three sub-segments (`기본 · 권한`, `커스텀 활동`, `입력 프리셋`) instead of a cramped scrolling modal, so that managing `Subject`/`Tracker` info, `Tracker Role` assignments, custom `Activity Type`s, and presets stays organized.
10. As a `Member`, I want a cohesive **Warm Paper** light/dark theme, unified monochrome line SVG icons for all built-in and custom `Activity Type`s, and natural Korean role labels instead of English developer badges, so that the app feels crafted, warm, and legible day or night.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 한국어 UI 레이블 매핑**:
  - 코드·스펙 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md) 도메인 용어(`Member`, `System Admin`, `Subject`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`)를 준수합니다.
  - 사용자 노출 크롬에서는 영문 개발자 표기를 제거하고 자연스러운 한국어로 매핑합니다:
    - `Subject > Tracker` → `아이 · 트래커` (또는 `대상자 · 트래커`, 생성 모달 및 설정 라벨에서 `대상자 이름` / `트래커 이름` 명확화)
    - `System Admin` 배지 → `시스템 관리자`
    - `Tracker Role` 표시 배지 및 선택지: `Owner` → `소유자`, `Editor` → `편집 가능`, `Viewer` → `읽기 전용` (API 페이로드 값 `'Owner' | 'Editor' | 'Viewer'`는 기존 백엔드 계약 그대로 유지)
- **단일 집중형 뷰 상태 머신 및 권한·경로 규칙 (프로토타입 구조 A · 구성 1 확정)**:
  - *출처: `/grill-me` 인터랙티브 UI 프로토타입 확정안*
  ```ts
  type PrimaryView = 'log' | 'summary' | 'settings' | 'whitelist'
  type TrackerSettingsSubTab = 'basic' | 'custom' | 'presets'
  ```
  - 노출 조건 불변식(Invariants):
    - `log` (`기록`): 활성 `Tracker`가 있을 때 모든 `Tracker Role`에 항상 노출 (기본 활성 뷰). `Tracker`가 하나도 없을 때는 빈 상태 생성 안내를 표시하되 `System Admin`은 `whitelist` 뷰로 전환 가능해야 합니다.
    - `summary` (`요약·통계`): 활성 `Tracker`의 `Category`가 `'babycare'`일 때만 메뉴에 노출. 기존 우측 보조 컬럼에 있던 `오늘 요약`(총 수면, 분유·식사, 기저귀, `AI 일과 복사` 트리거, 24시간 일과 블록 미리보기)을 상단에, 기간별(7/14/30일) 추이 `통계` 대시보드를 하단에 통합합니다.
    - `settings` (`트래커 설정`): 활성 `Tracker`의 내 `Tracker Role`이 `'Owner'`일 때만 메뉴에 노출. 기존 헤더의 `트래커 설정` 모달 트리거 버튼과 팝업 모달 래퍼를 제거하고 인라인 뷰로 대체하며, 상단 3개 서브 세그먼트(`기본 · 권한`[`basic`] / `커스텀 활동`[`custom`] / `입력 프리셋`[`presets`])로 한 번에 한 영역만 표시합니다.
    - `whitelist` (`가족 계정` / 데스크탑 `가족 계정 관리`): 로그인한 `Member`가 `is_system_admin === true`일 때만 메뉴에 노출.
  - 자동 폴백 및 `/admin` 경로 규칙:
    - 초기 진입 경로가 `/admin`으로 시작할 때: `is_system_admin`이면 초기 `PrimaryView`를 `'whitelist'`로 활성화하고, `is_system_admin`이 아니면 기존과 동일하게 403 접근 권한 안내를 표시하며 화이트리스트 패널을 숨깁니다.
    - `Tracker`를 전환했을 때 현재 선택된 `PrimaryView`가 새 `Tracker`에서 허용되지 않는 경우(예: `'Owner'` 트래커의 `'settings'` 뷰에 있다가 `'Editor'`/`'Viewer'` 트래커로 전환, 또는 `'babycare'` `'summary'` 뷰에 있다가 일반 `Category` 트래커로 전환) 즉시 `'log'` 뷰로 자동 복귀합니다.
- **포인터·터치 가로채기 방지 불변식 (모바일 클릭 먹통 버그 해결)**:
  - 동일 CSS Grid 셀에 복수 탭 패널을 겹쳐 배치할 때 비활성 패널(`hidden` 또는 `hidden="until-found"`)의 빈 레이아웃 박스가 활성 패널 위에 쌓여 터치·클릭을 가로채는 일이 없도록, 주 메뉴 전환(`PrimaryView`)은 활성 뷰만 단일 렌더링하거나, `hidden="until-found"`를 유지하는 탭 영역에는 반드시 비활성 패널에 `pointer-events: none` 및 초기 HTML `hidden` 속성을 동기 부여합니다.
- **반응형 내비게이션 계약 (데스크탑 사이드바 · 모바일 동선 3 확정)**:
  - **데스크탑 (`>= 1024px`, `lg`)**: 2컬럼 그리드(`좌측 고정폭 사이드바 + 중앙 단일 메인 영역 max-w-3xl`, 기존 우측 3번째 보조 컬럼 제거). 좌측 사이드바 상단에는 앱 타이틀·현재 `Member` 호칭·`Subject · Tracker` 선택 리스트 및 `+ 새 트래커 만들기` 버튼·주 메뉴(`기록`, `요약·통계`, `트래커 설정`)를 두고, 하단 구분선 아래에 `시스템 관리 > 가족 계정 관리`(`System Admin` 전용), 3단 `화면 테마` 토글(`시스템`/`라이트`/`다크`), `로그아웃` 버튼을 배치합니다.
  - **모바일 (`< 1024px`, 동선 3)**:
    - 기존 좌측 슬라이드 드로어를 제거합니다.
    - 상단 고정 헤더 좌측: 현재 `Subject · Tracker ▾` 버튼 → 클릭 시 `Tracker` 목록 선택 및 `+ 새 트래커 만들기`를 담은 바텀시트(`<dialog>`) 오픈.
    - 상단 고정 헤더 우측: 현재 `Member` `호칭 ▾` 버튼 → 클릭 시 `Member` 이름·이메일, 3단 `화면 테마` 세그먼트, `로그아웃` 버튼을 담은 경량 팝오버/메뉴 오픈 (외부 클릭 및 `Escape` 닫힘 지원).
    - 하단 고정 탭 바: `env(safe-area-inset-bottom)` 패딩을 반영한 하단 내비게이션 바에 허용된 `PrimaryView` 항목들(2~4개)을 아이콘 + 한국어 라벨로 균등 배치하고, 본문 하단에 탭 바 높이만큼 여유 패딩을 확보해 타임라인 마지막 항목이나 토스트가 가려지지 않게 합니다.
- **`기록`(`log`) 뷰 세부 구성 (경과 요약 배치 1 · 한 줄 `기록` 바 · 헤어라인 타임라인)**:
  - 상단 `Tracker` 요약 헤더: 불필요한 중복 버튼을 걷어내고 `Tracker` 이름, `Subject` 이름·생후 개월수, `'Viewer'`일 때의 `읽기 전용` 배지만 간결하게 표시합니다 (`AI 일과 복사`는 `요약·통계` 뷰의 `오늘 요약` 카드로 일원화).
  - **경과 요약 스트립 (배치 1)**: 무거운 외곽 카드 박스를 제거하고 선택된 경과 항목들을 `rounded-full` 알약(Pill) 칩(`라벨` + 강조 `경과값/진행 중`) 스트립으로 렌더링하며, 스트립 끝에 아이콘 버튼(`aria-label="경과 요약 항목 설정"`)을 두어 표시 항목 편집 다이얼로그/시트를 엽니다 (`Tracker`별 `localStorage` 키 호환 유지).
  - **`Active Timer` 배너**: Warm Paper 세이지 그린(`--ft-timer-*`) 토큰(초과 시 앰버 경고 토큰)을 사용해 라이트·다크 모드 모두 눈부심 없이 높은 가독성을 유지하며, 본문 클릭 시 보정 시트·`종료` 버튼 클릭 시 즉시 종료(초과 시 보정 시트) 기존 계약을 그대로 유지합니다.
  - **한 줄 `기록` 바**: 섹션 제목을 `빠른 기록 (N종)`에서 **`기록`**으로 변경하고(관련 빈 상태 안내 문구 및 순서 변경 모달 제목도 `기록 순서 변경` 등으로 일관화), 데스크탑·모바일 모두 `flex-nowrap overflow-x-auto` 한 줄 가로 스크롤 스트립 + 우측 `큰 글씨` 토글·`순서 변경` 버튼 구성을 유지합니다.
  - **헤어라인 `Entry` 타임라인**: 섹션 제목에서 `(N건)` 카운터를 제거해 `타임라인`으로 단순화하고, 개별 `Entry`마다 두꺼운 테두리 박스를 두르는 대신 날짜 스티키 헤더와 `1px` 헤어라인 구분선(`divide-y`) 중심의 플랫 행 레이아웃으로 정돈합니다.
- **Warm Paper 시맨틱 컬러 토큰 및 단색 라인 SVG 아이콘 (프로토타입 확정)**:
  - *출처: `/grill-me` 인터랙티브 UI 프로토타입 Warm Paper 팔레트 확정안*
  - 시맨틱 토큰 팔레트 (라이트 / 다크):
    - `--ft-bg-canvas`: `#FAF8F5` / `#171615` (따뜻한 한지·린넨 캔버스)
    - `--ft-bg-surface`: `#FFFFFF` / `#211F1D` (주 카드·시트·모달 서피스)
    - `--ft-bg-subtle`: `#F4F0EA` / `#2A2724` (보조 필드·칩 배경)
    - `--ft-bg-muted` (hover/active): `#ECE6DD` / `#35312D`
    - `--ft-border`: `#E5DFD5` / `#36322E`, `--ft-border-strong`: `#D3C9BA` / `#4B453F`
    - `--ft-text-primary`: `#1F1E1C` / `#F5F2ED`, `--ft-text-secondary`: `#5C5852` / `#C4BEB5`, `--ft-text-muted`: `#7A756E` / `#968F86` (WCAG AA 대비 충족)
    - `--ft-accent`: `#C25E3E` / `#E07A58` (테라코타 포인트), `--ft-accent-soft`: `#F9ECE7` / `#3B241D`, `--ft-accent-text`: `#9E4327` / `#F3B39D`
    - `--ft-timer-bg`: `#EDF5F1` / `#1B2C26`, `--ft-timer-border`: `#BDD8CC` / `#2F5246`, `--ft-timer-text`: `#1E5244` / `#B8DFD1`, `--ft-timer-btn`: `#2E6F5E` / `#4A9680` (세이지 그린 타이머)
    - `--ft-danger-bg`: `#FBECEA` / `#3B1F1C`, `--ft-danger-border`: `#F2B8B2` / `#6E2924`, `--ft-danger-text`: `#B9382C` / `#F07B70`
  - 모든 카드, 입력 폼, 바텀시트, 모달 다이얼로그, 라디오 칩, 통계 차트 컨테이너, 화이트리스트 패널에서 하드코딩된 `bg-white`, `stone-*`, `slate-*`, `blue-*` 클래스를 제거하고 `--ft-*` 시맨틱 토큰으로 일원화해 다크모드 전환 시 흰 박스가 남는 현상을 완전히 없앱니다. 숫자와 시간 표시에는 `font-variant-numeric: tabular-nums`를 기본 적용합니다.
  - **활동 아이콘 단색 라인 SVG 통일**: `sleep`(초승달), `breastfeeding`(하트), `formula`(젖병), `baby_food`(볼·스푼), `diaper`(기저귀), `medication`(캡슐), `hospital`(체온계), `bath`(욕조), `memo`(펜슬) 기본 9종과 커스텀 `Activity Type` 폴백 아이콘 모두 `stroke="currentColor"`, `stroke-width="1.75"` 기반의 일관된 인라인 SVG로 렌더링합니다 (백엔드 DB 스키마 변경 없음).

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 스타일 클래스명이 아니라 사용자 관점의 외부 관찰 동작(권한·카테고리별 뷰 노출 및 전환, 모바일 트래커 시트·프로필 팝오버 조작, `Active Timer` 동작 중 `기록` 및 타임라인 클릭 시트 오픈, 경과 요약 항목 편집, `트래커 설정` 3개 서브 세그먼트 CRUD, `/admin` 라우팅 및 403 보호, 테마 전환)을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend SPA Application Shell boundary (Vitest + React Testing Library rendering root App with mocked HTTP & EventSource)`: Catches `Tracker Role`·`Category`·`System Admin` 권한별 뷰 분리 및 전환(`기록`/`요약·통계`/`트래커 설정`/`가족 계정`), 비활성 뷰 포인터 비활성화 및 `Active Timer` 실행 중 `기록`·타임라인 클릭 동작, 모바일 상단 트래커 바텀시트·프로필 팝오버(동선 3), 경과 요약 알약 스트립 및 항목 편집(배치 1), `기록` 명칭·한 줄 스트립, `트래커 설정` 3개 서브 세그먼트(구성 1) 전환 및 설정·권한·커스텀 활동·프리셋 CRUD, `/admin` 자동 진입 및 비관리자 403 차단 / Misses 실제 브라우저 CSS 엔진의 2D 좌표 히트 테스팅(`elementFromPoint`)과 모바일 실기기 Safe Area 여백·스크롤 마스크의 시각적 렌더링.
  - `Frontend Static Verification Pipeline (TypeScript tsc -b --noEmit, oxlint, Vite production build)`: Catches 모달 제거 및 뷰 컴포넌트 리팩터링 중 발생하는 타입 불일치, 미사용 심볼·접근성 린트 위반, 프로덕션 CSS/JS 번들 오류 / Misses 런타임 상태 전이 버그.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 프론트엔드의 루트 `<App />` 렌더링 + `globalThis.fetch` 목킹 기반 통합 테스트 패턴을 그대로 따르며, 레이아웃 구조 변경(우측 보조 컬럼 제거, 화이트리스트 전용 뷰 이동, `빠른 기록` → `기록` 명칭 변경, `트래커 설정` 모달 → 인라인 뷰 전환, 한국어 역할 레이블 적용)에 맞춰 기존 통합 테스트 어설션을 각 슬라이스에서 함께 갱신합니다.

## Out of Scope (범위 제외 사항)

- 백엔드 DB 스키마 마이그레이션 및 REST/SSE API 엔드포인트 변경
- 커스텀 `Activity Type` 생성 시 사용자 지정 아이콘 선택기 추가 (기본 단색 라인 아이콘 자동 적용)
- 활동 버튼 클릭 시 입력 시트를 거치지 않는 1탭 즉시 자동 저장 기능
- `babycare` 외 기타 `Category` 트래커를 위한 신규 통계 대시보드 기획·구현

## Further Notes (기타 참고사항)

- `GEMINI.md`의 브라우저 지원 및 폴백 정책을 준수합니다:
  - CSS `light-dark()` 지원 환경과 미지원 환경을 모두 커버하는 `@supports` / `@supports not` 토큰 폴백을 Warm Paper 팔레트에도 동일하게 유지하고, `<meta name="theme-color">` 초기 스크립트 색상도 Warm Paper 라이트(`#FAF8F5`)·다크(`#171615`) 캔버스 색상과 일치시킵니다.
  - 모바일 하단 고정 탭 바와 토스트 영역이 겹치지 않도록 하단 토스트 오프셋을 모바일 탭 바 높이 + `env(safe-area-inset-bottom)` 위로 조정합니다.
  - `@media (pointer: coarse)` 환경의 최소 `44x44px` 터치 타겟 규칙을 모든 신규 탭·헤더·알약 설정 버튼에 동일하게 유지합니다.
