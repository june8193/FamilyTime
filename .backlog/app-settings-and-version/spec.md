# Spec: 앱 설정 통합 및 버전·릴리즈 정보 표시

## Problem Statement (문제 정의)

현재 FamilyTime 웹 앱에는 `Member`가 실행 중인 앱 버전(`vX.Y.Z`), 릴리즈 날짜, 변경 내역(`CHANGELOG`)을 앱 내부에서 확인할 수 있는 화면이 없습니다. 또한 개인 화면 설정(화면 테마 토글, 큰 글씨 모드)이 데스크탑 사이드바 하단, 모바일 상단 프로필 팝오버, `기록` 액션 바에 흩어져 있으며, `System Admin` 전용 `가족 계정 관리` 메뉴만 별도로 분리되어 있어 앱 전반의 설정 진입점이 일관되지 않습니다.

## Solution (해결 방안)

인터랙티브 UI 프로토타입(`/grill-me`)을 통해 확정한 **안 A(세그먼트 3서브탭)**, **개인 화면 설정 완전 이동**, **빌드 타임 자동 주입**, **사이드바·로그인 화면 부가 노출**을 적용하여 앱 설정과 버전 정보 체계를 통합합니다.

1. **전체 `Member` 대상 `앱 설정` 메뉴 신설**: 기존 `System Admin` 전용 `가족 계정` 주 메뉴를 모든 로그인 `Member`에게 노출되는 `앱 설정`으로 전환합니다.
2. **안 A · 세그먼트 서브탭 구조**: 기존 `트래커 설정`과 동일한 접근성 기반 세그먼트 탭 패턴을 적용하여 `화면 · 계정`, `가족 계정`(`System Admin` 전용), `앱 정보`로 구성합니다.
3. **개인 화면 설정 이동 및 로그아웃 유지**: 데스크탑 사이드바와 모바일 상단 프로필 팝오버의 테마 선택기 및 `기록` 액션 바의 `큰 글씨` 버튼을 제거하고 `앱 설정 > 화면 · 계정`으로 완전 이동합니다. `로그아웃`은 기존 위치(사이드바·모바일 프로필 팝오버)와 `앱 설정 > 화면 · 계정` 양쪽 모두에서 제공합니다.
4. **빌드 타임 메타데이터 자동 주입**: 프론트엔드 패키지 버전과 루트 `CHANGELOG.md`를 빌드 시 자동 파싱하여 번들에 주입함으로써, 기존 `release-familytime` 릴리즈 절차와 별도 API 호출·수동 메타 파일 없이 100% 자동 동기화합니다(내부 `.backlog/...` 링크는 사용자 노출 텍스트에서 제거).
5. **버전 부가 노출**: `앱 설정 > 앱 정보` 외에도 데스크탑 사이드바 `앱 설정` 옆에 `vX.Y.Z`를, 미로그인 화면 하단 푸터의 법적 링크 아래에 `vX.Y.Z · YYYY-MM-DD`를 작게 표시합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want an `앱 설정` menu available on both desktop and mobile so that I can manage my display preferences, view my account, and check app information from one predictable place.
2. As a `Member`, I want theme selection (`시스템`/`라이트`/`다크`) and large-text mode (`큰 글씨 모드`) consolidated into `앱 설정 > 화면 · 계정` (and removed from the sidebar, mobile profile popover, and logging bar) so that daily logging screens stay uncluttered.
3. As a `Member`, I want to view my logged-in profile and sign out from `앱 설정 > 화면 · 계정` as well as from the existing sidebar and mobile profile popover so that logging out stays convenient.
4. As a `System Admin`, I want family Google account whitelist management integrated as the `가족 계정` sub-tab inside `앱 설정`—and automatically selected when visiting `/admin`—so that system administration shares the same settings architecture without breaking existing `/admin` workflows.
5. As a non-admin `Member`, I want the `가족 계정` sub-tab hidden and `/admin` access to continue displaying the 403 permission notice so that role boundaries remain clear and safe.
6. As a `Member`, I want `앱 설정 > 앱 정보` to display the current app version, release date, an expandable `CHANGELOG` accordion (latest version expanded by default, with clean user-facing text stripped of internal backlog links), and direct links to `개인정보처리방침` (`/privacy`) and `서비스 약관` (`/terms`).
7. As a `Member` or prospective family visitor, I want to see the subtle app version in the desktop sidebar (`vX.Y.Z`) and the version + release date (`vX.Y.Z · YYYY-MM-DD`) in the login screen footer so that I can verify which release is deployed even before signing in.
8. As a maintainer running `release-familytime`, I want the app version, release date, and `CHANGELOG` entries injected automatically at build time from the existing version and changelog files so that releasing never requires editing extra metadata files.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 준수**: 스펙과 UI·코드 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)의 도메인 용어(`Member`, `System Admin`, `Tracker`, `Category`, `Tracker Role`, `Entry`, `Active Timer`)를 따릅니다.
- **프로토타입 확정 타입 및 뷰 상태 머신** (*출처: `/grill-me` 인터랙티브 UI 프로토타입 확정안*):
  ```ts
  type PrimaryView = 'log' | 'summary' | 'settings' | 'app-settings'
  type AppSettingsSubTab = 'general' | 'family' | 'about'

  interface ChangelogItem {
    category: 'Added' | 'Changed' | 'Fixed' | string
    text: string
  }

  interface ChangelogRelease {
    version: string
    releaseDate: string
    items: ChangelogItem[]
  }

  interface AppMetadata {
    version: string
    releaseDate: string | null
    changelog: ChangelogRelease[]
  }
  ```
- **상태 전이 및 노출 불변식(Invariants)**:
  - `앱 설정` (`'app-settings'`)은 모든 인증된 `Member`에게 항상 노출됩니다(접근 가능한 `Tracker`가 0개인 경우 포함).
  - `AppSettingsSubTab` 노출 목록: 일반 `Member`는 `['general', 'about']`, `System Admin`은 `['general', 'family', 'about']`.
  - `/admin` 초기 진입 규칙: `is_system_admin === true`이면 초기 `PrimaryView`를 `'app-settings'`로, 초기 `AppSettingsSubTab`을 `'family'`로 설정합니다. `is_system_admin === false`이면 기존과 동일하게 403 접근 권한 안내를 표시하고 `'family'` 서브탭을 노출하지 않습니다.
  - `Tracker`를 전환할 때 `'app-settings'` 뷰는 유지하거나 일관된 내비게이션 규칙을 따르며, 권한이 없거나 존재하지 않는 서브탭 상태는 `'general'`로 폴백합니다.
  - `큰 글씨 모드`는 기존 `localStorage` 키(`familytime:large-text`)와 본문 스케일링 속성(`data-large-text`)을 그대로 유지합니다.
  - 테마 설정은 기존 `useThemePreference` 훅(`시스템`/`라이트`/`다크` 3상태 및 크로스탭 동기화)을 그대로 재사용합니다.
- **빌드 타임 메타데이터 공급 계약**:
  - 순수 Keep a Changelog 파서 함수와 Vite 가상 모듈 플러그인을 통해 프론트엔드 패키지 버전과 루트 `CHANGELOG.md`를 빌드 타임에 읽어 `AppMetadata`를 공급합니다.
  - `releaseDate`는 현재 버전에 일치하는 릴리즈 섹션의 날짜를 우선 사용하고, 일치 항목이 없으면 최상단 릴리즈 날짜 또는 `null`로 폴백합니다.
  - `### Added`, `### Changed`, `### Fixed` 섹션의 불릿 항목을 추출할 때 `([상세 스펙](.backlog/...))` 등 `.backlog/` 내부 경로를 가리키는 마크다운 링크는 제거하여 사용자에게 깔끔한 문구만 표시합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 사용자 관점의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심(Pre-agreed Seams)**:
  1. **`App` 통합 렌더링 심 (`App` + `globalThis.fetch` 목킹, Vitest + React Testing Library)**
     - Catches: 권한별(`Member` / `System Admin`) `앱 설정` 메뉴 및 서브탭 노출, `/admin` 진입 시 `가족 계정` 탭 자동 선택 및 비관리자 403 폴백, 테마·큰 글씨·로그아웃 상호작용, 기존 위치(사이드바·모바일 프로필 팝오버·기록 바)의 중복 컨트롤 제거 회귀, `CHANGELOG` 아코디언·법적 링크·로그인 화면 버전 표시.
     - Misses: 실제 브라우저 CSS 미디어 쿼리(`lg:`) 시각 레이아웃과 프로덕션 Vite 빌드의 실제 파일 I/O 실패.
  2. **메타데이터·CHANGELOG 파서 순수 함수 심 (파서 단위 테스트 + `pnpm build` 스모크 검증)**
     - Catches: Keep a Changelog 헤더(`## [X.Y.Z] - YYYY-MM-DD`) 파싱, `Added`/`Changed`/`Fixed` 분류, 내부 `.backlog/...` 마크다운 링크 정리, 누락 날짜 폴백, 실제 리포지토리 버전·체인지로그 가상 모듈 빌드 통합 오류.
     - Misses: UI 컴포넌트의 탭 전환·아코디언 접근성 상태(심 1에서 검증).
- **참고할 기존 테스트 패턴(Prior art)**: 기존 주 메뉴 내비게이션 통합 테스트, 트래커 설정 서브탭 접근성 테스트, 법적 고지 페이지 라우팅 테스트.

## Out of Scope (범위 제외 사항)

- 백엔드 런타임 버전 API(`/api/app-info`) 신설 및 프론트엔드·백엔드 버전 불일치 경고
- PWA 서비스 워커 업데이트 감지 배너 및 강제 새로고침 유도
- 개인정보처리방침(`/privacy`)·서비스 약관(`/terms`) 본문 내용 수정

## Further Notes (기타 참고사항)

- **브라우저 지원**: `GEMINI.md` 정책에 따라 iOS Safari Standalone PWA, Android Chrome, 주요 데스크톱 브라우저에서 동작해야 하며, 법적 링크는 기존 `LegalPage` 복귀 흐름과 호환되도록 표준 `<a href="/privacy">`, `<a href="/terms">` 링크를 사용합니다.
- **접근성**: `앱 설정` 서브탭에는 `role="tablist"`, `role="tab"`, `aria-selected` 및 키보드 로빙 포커스(`ArrowLeft`/`ArrowRight`/`Home`/`End`)를, `큰 글씨 모드`에는 `role="switch"`와 `aria-checked`를, `CHANGELOG` 아코디언 헤더에는 `aria-expanded`를 적용합니다.
