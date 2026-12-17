# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/lang/ko/).

## [1.2.0] - 2026-12-18

### Added
- **데스크탑·모바일 UI 전면 개편 (Warm Paper 테마 · 단일 집중형 메뉴 분리)** ([상세 스펙](.backlog/done/ui-redesign-whitelist-timer/spec.md))
  - `기록` / `요약·통계`(`babycare` 전용) / `트래커 설정`(`Owner` 전용) / `가족 계정`(`System Admin` 전용) 4개 독립 뷰 및 `/admin` 자동 진입·권한 폴백 구현
  - 데스크탑 좌측 사이드바 + 단일 집중 컬럼 및 모바일 상단 트래커 전환 바텀시트·프로필 팝오버·하단 고정 탭 바 내비게이션 구현
  - `트래커 설정`을 독립 인라인 뷰로 전환하고 접근성 기반 3개 서브탭(`기본 · 권한` / `커스텀 활동` / `입력 프리셋`)으로 세그먼트화
  - 라이트·다크 전 영역 Warm Paper 시맨틱 컬러 토큰, `1.75px` 단색 라인 SVG 활동 아이콘 세트, 한국어 역할 레이블(`시스템 관리자`, `소유자`, `편집 가능`, `읽기 전용`) 적용

### Changed
- **`기록` 뷰 밀도 및 타임라인 레이아웃 개편**: 경과 요약 카드를 컴팩트 알약(Pill) 스트립 + 설정 아이콘 버튼으로 간소화하고, `빠른 기록`을 한 줄 가로 스크롤 `기록` 바로 개명하며 타임라인을 헤어라인 시간축 리스트로 정돈

### Fixed
- **모바일·Chromium 비활성 탭 오버레이 터치/클릭 차단 버그 수정**: 비활성 뷰가 `기록` 버튼 및 `Entry` 타임라인 위를 덮어 포인터·터치 이벤트를 가로채던 문제 해소

## [1.1.0] - 2026-12-17

### Added
- **빠른 입력 프리셋(인라인 칩 · 트래커 설정 일괄 관리)** ([상세 스펙](.backlog/done/quick-entry-presets/spec.md))
  - `entry_field_presets` 마이그레이션(`0006`) 및 프리셋 CRUD·정렬 순서 변경 API 추가
  - 기록 작성·상세·활성 타이머 시트에 Variant A 인라인 프리셋 칩 적용 및 트래커 설정 모달 내 일괄 관리 UI 추가
- **트래커 생성 시 초기 가족 역할 할당 및 공유 안내** ([상세 스펙](.backlog/done/tracker-initial-role-assignment/spec.md))
  - 트래커 생성 모달에서 가족 디렉토리 기반 초기 역할(`Owner`/`Editor`/`Viewer`) 지정 및 빈 트래커 화면 공유 안내 문구 추가
- **테마 토큰 · 네이티브 오버레이(Dialog / Popover / Drawer)** ([상세 스펙](.backlog/done/v1-05-theme-and-native-overlays/spec.md))
  - `color-scheme` 기반 시맨틱 토큰, 3상태(시스템/라이트/다크) 테마 토글 및 크로스탭 동기화 구현
  - 바텀시트·모달·중첩 확인창·모바일 드로어를 네이티브 `<dialog>`(`NativeDialog`, `BottomSheetDialog`)로 전환하고 Popover 기반 토스트 영역 도입
- **접근성 폼 · 상태 유지 탭 · 터치/키보드 친화 차트** ([상세 스펙](.backlog/done/v1-06-accessible-forms-tabs-and-charts/spec.md))
  - 네이티브 라디오 칩, `useId`, `field-sizing` 자동 확장 메모, IME 입력 가드, `:user-invalid`/`aria-invalid` 동기화 및 퀵바 스크롤 페이드 구현
  - 키보드 로빙 포커스·`hidden="until-found"` 상태 유지 탭 및 터치/키보드 접근성 통계 차트 개선
- **IANA 타임존 DST · `Temporal` / `Intl` · 렌더링 성능 최적화** ([상세 스펙](.backlog/done/v1-07-timezone-temporal-and-perf/spec.md))
  - 통계/AI 복사 API의 IANA `time_zone` DST 대응 및 프론트엔드 `Temporal.PlainDate`, `Intl` 포맷팅, ES2023 비파괴 배열 메서드 적용
  - 비활성 탭에서 백그라운드 타이머 인터벌 일시 정지 및 오프스크린 타임라인 그룹 `content-visibility` 지연 렌더링 적용
- **기록 편집 시 종료 시각 삭제로 진행 중 타이머 전환**: 완료된 타이머 활동 기록에서 종료 시각을 비워 진행 중 타이머로 복귀 및 충돌(`409`) 안내 지원
- **법적 고지 페이지 및 프로젝트 문서**: 개인정보처리방침(`/privacy`), 서비스 약관(`/terms`) 페이지 및 서버 실행 가이드(`README.md`) 추가

### Changed
- **분유·이유식·투약·병원 필수 입력 완화**: 수유량(`amount_ml`), 메뉴(`menu`), 약명(`medicine_name`), 용량(`dosage`), 병원명(`hospital_name`), 진료 내용(`diagnosis`)을 선택 입력으로 변경하고 부분 입력 요약 표시 및 프리필 조회 로직 개선

### Fixed
- **CI 배포 워크플로우 수정**: GitHub Actions 배포 워크플로우의 `working-directory`, `pnpm` 플래그 및 `release-age` 환경변수 전달 수정

## [1.0.0] - 2026-12-17

### Added
- **기반 스택 · Google OAuth 인증 · 가족 화이트리스트** ([상세 스펙](.backlog/done/v1-01-foundation-auth/spec.md))
  - FastAPI + SQLite(WAL, Alembic) 및 React/Vite/Tailwind/PWA 단일 포트(`8100`) 통합 서빙 구축
  - 서버 사이드 Google OAuth 2.0 PKCE 인증, 180일 DB 슬라이딩 세션, IP Rate Limit, 로컬 전용 개발 바이패스 구현
  - 초기 `System Admin` 부트스트랩, 가족 화이트리스트 관리 API·UI 및 즉각적인 세션 회수(0초 지연) 구현
- **도메인 계층·권한 · 육아 기록 · 실시간 타이머 · 커스텀 활동 유형** ([상세 스펙](.backlog/done/v1-02-babycare-logging-timers/spec.md))
  - `Subject > Tracker > Tracker Role`(`Owner`/`Editor`/`Viewer`) RBAC 스키마·API 및 옵션 B 반응형 셸 구축
  - 사전 정의 9종 육아 `Activity Type` 기록, 직전값 프리필 1탭 바텀시트, 연속 타임라인, Soft Delete(5초 실행 취소) 구현
  - SSE 실시간 동기화 기반 `Active Timer`, 충돌 처리(`409`/`404`), 미종료 경고 보정, 상단 경과 시간 요약 배너 구현
  - 커스텀 `Activity Type` 동적 필드 스키마(`field_schema`) 검증 및 관리 UI 구현
- **육아 통계 5종 · AI 상담용 하루 일과 클립보드 복사** ([상세 스펙](.backlog/done/v1-03-stats-and-ai-copy/spec.md))
  - 자정(`00:00`) 기준 구간 분할, 밤잠 입면·기상 시각 평균, 통합 식사 간격 공유 집계 엔진 구현
  - v1 통계 5종 차트 대시보드 및 데스크톱 우측 보조 컬럼 요약 미리보기 구현
  - `Subject` 월령 및 기간 요약이 포함된 구조화 마크다운 AI 클립보드 복사 API·모달 UI 구현
- **SQLite 자동 백업·마이그레이션 보호 · 배포/릴리즈 운영** ([상세 스펙](.backlog/done/v1-04-backup-and-deploy-ops/spec.md))
  - 환경별 DB 경로 분리, 미적용 Alembic 마이그레이션 사전 WAL `.backup()` 가드, 설정 가능한 일간 정기 백업 스케줄러 구현
  - PM2 `ecosystem.config.js`, `master` push 기반 GitHub Actions 테스트 게이트 배포 워크플로우, `.env.example`, `release-familytime` 스킬 추가
