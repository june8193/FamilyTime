# FamilyTime v1 기획·설계 맵

Label: `wayfinder:map`

## Destination

데스크톱·모바일 모두에서 가족 구성원(본인, 아내, 조부모님, 고모 등)이 함께 사용하는 라이프로그 웹앱 **FamilyTime**에 대해, v1 핵심인 **장현 육아**(Babytime 스타일 UI, 가족 간 실시간 진행 중 타이머 공유, AI 상담용 하루 일과 클립보드 복사, 수면·수유 패턴 통계)와 추후 개인 식단·운동 등 다중 테이블/카테고리 및 권한 분리 확장 구조, 그리고 맥북(`AssetManager` 공존) + Tailscale Funnel(`:8443`) + Google OAuth 화이트리스트 운영 아키텍처까지 미결 의사결정이 남지 않도록 확정하여 `/to-spec-tickets`로 즉시 구현 스펙(`spec.md`)과 개발 티켓으로 전환할 수 있는 상태를 완성한다.

## Notes

- **확정된 운영·접근 제어 아키텍처 (2026-12-16)**:
  - 맥북 동일 서버에서 `AssetManager`는 `tailscale serve` (`443`, 내부망 전용)로 유지하고, `FamilyTime`은 `tailscale funnel --https=8443`으로 외부 공개하여 포트 충돌 및 `AssetManager` 외부 노출을 차단한다.
  - 가족 구성원 사용 편의성을 위해 PAT 토큰 대신 **Google OAuth 로그인 + 가족 이메일 화이트리스트** 방식을 적용한다.
- **확정된 사용자 패턴 및 기능 경계**:
  - 본인·아내가 주 입력자이며, 명절·본가 방문 시 조부모님(할머니·할아버지)·고모도 동일하게 직접 기록 입력 및 타이머 조작을 수행한다.
  - 가족 간 **실시간 진행 중 타이머 공유**를 v1에 포함한다.
  - **하루 일과 복사 기능**은 외부 AI 앱(ChatGPT, Gemini 등)에 바로 붙여넣을 수 있는 **클립보드 텍스트 복사 전용**으로 확정한다.
  - 향후 개인 테이블(식단·운동 등) 확장 시 **테이블별 가족 접근/편집 권한 분리**가 가능한 구조로 설계한다.
  - Git 기준 브랜치는 `master`를 유지한다.
- **참조 스킬**: 모든 세션은 시작 시 `GLOSSARY.md`(존재 시)를 읽고 용어 정립·정제 시 `domain-modeling` 스킬을 활성화한다. 모듈 경계 설계 시 `codebase-design` 스킬을 참고하며, 아키텍처 트레이드오프가 큰 결정은 `docs/adr/`에 ADR 작성을 제안한다.

## Decisions so far

- [Babytime UX 패턴 및 AssetManager 공존 제약 조사](./issues/01-babytime-ux-and-cohosting-research.md): Babytime의 시간 구간형(타이머)·시점형 이원화 기록, 경과시간 상단 배너, 24시간 일과표 패턴을 정리하고, 맥북 AssetManager(포트 8000/5173 고정, PM2·전용 GH Runner)와의 무충돌 공존을 위한 단일 포트(예: 8100) 서빙 및 `master` 기준 배포 분리 원칙을 확인.
- [다중 테이블·카테고리 도메인 계층 및 가족 권한 모델 결정](./issues/02-multi-tracker-domain-hierarchy-and-permissions.md): Subject(대상자) > Tracker(카테고리) 2단 계층, 공통 Entry 테이블 + JSON details(불변 사전 정의 유형 + UI 커스텀 활동 유형/필드 동적 생성) 하이브리드 모델, 트래커별 Owner/Editor/Viewer 권한 모델(화이트리스트만 System Admin)을 확정하고 GLOSSARY.md에 핵심 용어를 정립.
- [웹 기술 스택, 단일 포트 서빙 및 실시간 타이머 동기화 결정](./issues/03-web-tech-stack-and-realtime-sync-architecture.md): FastAPI + SQLite(WAL/Alembic) + React(Vite/Tailwind/경량 PWA) 스택, Tailscale Funnel(:8443) 뒤 단일 포트(운영 8100 / 개발 8101·5174) 서빙, 트래커·활동 유형별 최대 1개 진행 중 타이머 제약 및 SSE + 포그라운드 복귀 재동기화 방식을 확정하고 ADR-0002와 GLOSSARY.md에 반영.
- [Tailscale Funnel(:8443) Google OAuth 화이트리스트 및 세션 정책 결정](./issues/04-google-oauth-whitelist-and-session-policy.md): 서버 사이드 Authorization Code+PKCE 로그인 및 미승인 계정 단순 차단·로그, .env 초기 System Admin 부트스트랩 + 앱 내 관리자 UI DB 화이트리스트 동적 관리, 180일 슬라이딩 DB 서버 세션(HttpOnly 쿠키·즉시 회수), /auth/* Rate Limit·미인증 정보 비노출 및 로컬 전용 Dev 로그인 우회를 확정하고 ADR-0003에 기록.
- [육아(v1) 세부 기록 항목 스키마 및 데스크톱·모바일 UX 결정](./issues/05-babycare-v1-event-types-and-logging-ux.md): 사전 정의 9종 활동 유형(시간 구간형 수면·모유수유 2종, 시점형 분유·이유식·기저귀·투약·병원·목욕·메모 7종), 커스텀 필드 4종+타이머 토글, 분유·모유·이유식 통합 '마지막 식사' 배너, 프리필 바텀시트 1탭 저장 및 가족 호칭(display_name) 상시 표시를 확정하고, 반응형 레이아웃 최종 검증을 위한 프로토타입 티켓을 파생.
- [AI 문의용 하루 일과 클립보드 복사 포맷 및 육아 통계 지표 정의](./issues/06-daily-ai-copy-format-and-statistics-spec.md): 프리셋(오늘/24시간/3일/7일)+직접 기간 선택 기반 구조화 마크다운 AI 복사(Subject 생년월일·월령 및 기간 요약 헤더 포함, Active Timer·작성자·질문 템플릿 제외), 자정(00:00) 구간 분할 기준, 밤잠 자동 제안(19:00~05:00), 분유·모유·이유식 통합 식사 간격 및 v1 통계 5종(KPI·24시간 블록·수면·수유·기저귀 차트, 7/14/30일+이동)을 확정.
- [실시간 타이머 충돌·미종료 보정 UX 및 수정 이력 표시 정책 결정](./issues/07-timer-conflict-correction-and-audit-ux.md): 중복 타이머 시작·종료 시 토스트 안내+최신 상태 자동 동기화, 활동 유형별 미종료 경고 임계치(수면 14h/모유수유 2h/커스텀 4h, 자동 종료 없음) 및 경고 시 종료 시각 지정 바텀시트 자동 오픈, 타임라인 작성자 유지·상세 최종 수정자 표시·Soft Delete(확인 모달+5초 실행 취소, 부분 유니크 인덱스 `deleted_at IS NULL` 조건)를 확정.
- [SQLite 자동 백업·마이그레이션 및 master 기준 배포·릴리즈 운영 정책 결정](./issues/08-backup-migration-ci-cd-and-release-ops.md): 환경별 DB 분리(:memory:/개발/운영), 마이그레이션 직전+일간 정기 WAL 안전 백업(경로·시각·최대 보존 개수 설정 가능), 프로젝트 루트 `.env`+`master` push 시 풀스택 테스트 통과 후 `pm2 reload` 및 `/api/health` 점검, Tailscale Funnel `:8443` 초기 1회 영속+상태 점검, `AssetManager` 6단계 `release-familytime` 스킬(SemVer·CHANGELOG·태그 푸시) 이식을 확정.
- [데스크톱·모바일 육아 핵심 화면 인터랙티브 프로토타입 검증](./issues/09-babycare-ui-responsive-prototype.md): 데스크톱 좌측 트래커 사이드바+2컬럼 분할 뷰(옵션 B), 퀵액션 한 줄 가로 스크롤 및 큰 글씨 모드 토글, 상단 경과 요약 배너 기본 3종(마지막 식사·수면·기저귀)+사용자 커스텀 표시 항목 설정을 확정.

## Not yet specified

- (모든 결정 티켓 해결 완료 — 목표 지점에 도달함)

## Out of scope

- **사진·동영상 등 미디어 파일 첨부 및 스토리지 관리**: v1은 텍스트·수치·시간 기반 일과 기록 및 통계에 집중.
- **푸시 알림 및 리마인더**: 마지막 수유 후 N시간 경과 알림 등은 v1 범위에서 제외.
- **오프라인 기록 입력 및 복구 시 충돌 동기화**: Tailscale Funnel(`:8443`) 상시 접속 웹앱 환경을 전제로 제외.
- **앱 내 LLM API 직접 연동**: 클립보드 텍스트 복사 후 외부 AI 앱에 붙여넣는 워크플로우로 확정하여 제외.
- **식단·운동 등 육아 외 카테고리의 v1 전용 화면 구현**: DB·도메인 계층과 테이블별 권한 모델에서 확장 구조만 확보하고 실제 전용 입력/통계 UI는 후속 버전으로 분리.
