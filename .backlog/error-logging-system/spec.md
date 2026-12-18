# Spec: 오류 대응 로깅 시스템 구축

## Problem Statement (문제 정의)

현재 FamilyTime 운영 환경은 PM2 표준 출력/오류 로그 외에 구조화된 애플리케이션 로깅, 요청 단위 예외 추적, 모바일 PWA 클라이언트 크래시 수집 체계가 없습니다. 가족 `Member`가 iOS Safari Standalone PWA나 Android Chrome에서 오류를 겪더라도 개발자 도구를 열기 어렵고, 서버 측 백업·마이그레이션·API 예외와 연결해 원인을 파악할 수 없어 `System Admin`의 장애 대응이 지연됩니다.

## Solution (해결 방안)

백엔드·프론트엔드(PWA)·운영 이벤트(SQLite 백업, Alembic 마이그레이션, 서버 기동/종료)를 단일 구조화 JSONL 로그 파일로 통합 수집하고, `System Admin`이 앱 설정 화면에서 직접 오류를 조회·확인하며 보관 경로(구글 드라이브 로컬 동기화 폴더 포함)와 보관 일수를 런타임에 관리할 수 있는 경량 로깅 시스템을 구축합니다.

1. **통합 수집 및 요청 추적**: 모든 HTTP 요청에 `X-Request-ID`를 부여·전파해 백엔드 예외와 프론트엔드 오류를 하나로 연결하고, 백엔드·프론트엔드·운영 이벤트를 동일한 JSONL 스키마로 기록합니다.
2. **오류·이상 징후 중심 노이즈 관리**: 5xx/예외(`ERROR`), 4xx/느린 요청/폴백(`WARNING`), 핵심 운영 이벤트(`INFO`)만 기록하고 정상 2xx 요청·정적 자산·헬스체크(`/api/health`)는 제외합니다.
3. **엄격한 개인정보(PII) 보호**: 쿠키, `Authorization` 헤더, OAuth 토큰/시크릿, 일상 기록(`Entry`)이 담긴 요청 본문, 이메일 주소를 원천 제외하고 사용자는 `member_id`(정수)로만 식별합니다.
4. **일별 로테이션 및 런타임 설정**: `app.log.YYYY-MM-DD` 패턴으로 자정 로테이션하며, `System Admin`이 `앱 설정 > 시스템 로그`에서 절대 경로 자유 입력과 최대 보관 일수를 재시작 없이 변경할 수 있습니다. 쓰기 실패 시 기본 로컬 경로로 자동 폴백해 앱 동작을 보호합니다.
5. **Admin 뷰어 & PWA 오류 UX**: `앱 설정` 세그먼트 탭에 `System Admin` 전용 `시스템 로그` 서브탭과 미확인 오류 배지를 추가하고, 프론트엔드는 `ErrorBoundary` 복구 화면 및 오프라인 `localStorage` 큐(최대 20건) 자동 재전송을 제공합니다.

## User Stories (사용자 스토리)

1. As a `System Admin`, I want backend 5xx errors, unhandled exceptions, 4xx anomalies, slow requests, and operational events (startup/shutdown, migrations, daily SQLite backups) recorded in daily-rotated structured JSONL files, so that I can diagnose server issues reliably without database overhead.
2. As a `System Admin`, I want every request to carry a `X-Request-ID` across backend logs and frontend error reports, so that I can correlate a `Member`'s UI failure with the exact server-side error trace.
3. As a `Member` or `System Admin`, I want cookies, OAuth tokens, request bodies (`Entry` contents), and email addresses strictly excluded from logs (identifying actors solely by `member_id`), so that family privacy and credentials remain protected even in synced log folders.
4. As a `System Admin`, I want frontend PWA crashes (`ErrorBoundary`), unhandled JS/Promise errors, and unexpected API/network failures reported automatically to the server, so that mobile device issues are visible without remote debugging.
5. As a `Member`, I want a friendly recovery screen with a reload action and short error ID when a fatal UI crash occurs, and offline errors queued locally (up to 20 items) until connectivity returns, so that temporary network loss does not lose diagnostic context.
6. As a `System Admin`, I want a `시스템 로그` sub-tab inside `앱 설정` with an unread error badge and a "모두 확인" action, so that I can notice new errors inside the app without external webhook infrastructure.
7. As a `System Admin`, I want to filter logs by level, source (`backend`/`frontend`/`ops`), date, and keyword, expand stack traces, and jump to correlated `request_id` entries inside the `시스템 로그` viewer, so that I can triage errors quickly from any browser.
8. As a `System Admin`, I want to configure the log directory (including arbitrary absolute paths such as a local Google Drive sync folder) and maximum retention days from `앱 설정 > 시스템 로그` without restarting the server, with automatic fallback to the default local log directory if the target path becomes unavailable, so that logs are safely backed up off-host without risking app stability.
9. As a non-admin `Member`, I want the `시스템 로그` sub-tab hidden and all admin log/settings endpoints rejected with 403, so that system diagnostics remain restricted to `System Admin`.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 준수**: 스펙·UI·코드 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)의 도메인 용어(`Member`, `System Admin`, `Entry`, `Tracker` 등)를 따르며, 일상 활동 기록(`Entry`)과 시스템 오류 로그(`시스템 로그`)를 명확히 구분합니다.
- **표준 JSONL 로그 이벤트 스키마** (*합의된 인터페이스 계약*):
  ```ts
  type LogLevel = 'INFO' | 'WARNING' | 'ERROR'
  type LogSource = 'backend' | 'frontend' | 'ops'

  interface LogEvent {
    ts: string              // ISO-8601 UTC timestamp
    level: LogLevel
    source: LogSource
    message: string
    request_id?: string | null
    error_id?: string | null
    member_id?: number | null
    path?: string | null
    method?: string | null
    status_code?: number | null
    duration_ms?: number | null
    error_type?: string | null
    traceback?: string | null
    client_meta?: {
      url?: string
      app_version?: string
      platform?: string
      is_standalone_pwa?: boolean
      online?: boolean
    } | null
  }
  ```
- **포맷 및 노이즈 관리 불변식**:
  - 운영(`production`) 파일 출력은 1줄 = 1 JSON 객체(JSONL) 포맷을 사용하고, 로컬 개발(`development`) 콘솔 출력은 사람이 읽기 쉬운 텍스트 포맷을 사용합니다.
  - 기록 대상: `ERROR`(5xx 응답, 미처리 예외, 백업/마이그레이션 실패, 프론트엔드 렌더링 크래시·전역 예외·5xx/네트워크 오류), `WARNING`(4xx 응답, 느린 요청 임계치 초과, 대상 로그 경로 쓰기 폴백), `INFO`(서버 기동/종료, 마이그레이션/일일 백업 완료, 로그 보관 설정 변경).
  - 제외 대상: 정상 2xx API 응답, 정적 자산 서빙, `/api/health` 헬스체크.
- **엄격한 PII 및 보안 불변식**:
  - HTTP 요청 본문, 쿠키, `Authorization` 헤더, OAuth 토큰/시크릿, 이메일 주소는 로그에 기록하지 않으며, 에러 메시지나 스택트레이스에 민감 패턴이 포함된 경우 스크러빙합니다.
  - 인증된 행위자는 `member_id`(정수)로만 기록합니다.
- **일별 로테이션, 런타임 설정 및 폴백 불변식**:
  - 활성 로그 파일은 `app.log`, 일별 로테이션 파일은 `app.log.YYYY-MM-DD` 형식을 사용합니다.
  - 보관 기간 초과 정리(prune)는 오직 `app.log.YYYY-MM-DD` 정규식 패턴에 일치하는 파일만 대상으로 제한하며, 같은 디렉토리의 다른 파일(예: PM2 로그나 Google Drive 동기화 폴더 내 인접 파일)은 절대 건드리지 않습니다.
  - 런타임 설정(`log_dir`, `retention_days`, `last_acknowledged_at` 등)은 DB 장애 시에도 기동 직후 읽을 수 있도록 로컬 JSON 설정 파일에 영속화하며, `.env` 설정(`LOG_DIR`, `LOG_RETENTION_DAYS`)은 초기 기본값으로 사용합니다.
  - `System Admin`이 절대 경로를 자유 입력해 변경할 때는 디렉토리 생성 및 실제 쓰기 테스트를 선행한 뒤 서버 재시작 없이 파일 핸들러를 원자적으로 교체합니다. 쓰기 실패나 드라이브 미마운트 발생 시 기본 로컬 경로(`data/logs`)로 자동 폴백하고 폴백 상태와 `WARNING` 이벤트를 기록합니다.
- **클라이언트 오류 수집 계약 (`POST /api/client-errors`)**:
  - 페이로드 크기 상한, IP 기반 레이트 리밋, 클라이언트 측 동일 오류 중복 전송 throttle을 적용합니다.
  - 오프라인 상태이거나 전송에 실패한 오류는 `localStorage`에 최대 20건(FIFO) 보관했다가 `online` 이벤트 또는 앱 재진입 시 자동 플러시합니다.
- **Admin UI 통합 (`AppSettingsSubTab`)**:
  ```ts
  type AppSettingsSubTab = 'general' | 'family' | 'logs' | 'about'
  ```
  - `System Admin`에게만 `'logs'`(`시스템 로그`) 서브탭과 미확인 오류 배지를 노출하며, 비관리자 `Member`에게는 숨기고 백엔드 Admin 로그 API 접근 시 403을 반환합니다.
  - 미확인 오류 배지는 마지막 확인 시각(`ack`) 이후 발생한 `ERROR` 건수를 집계하며, "모두 확인" 실행 시 기준 시각을 갱신해 배지를 초기화합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 사용자·운영자 관점의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심(Pre-agreed Seams)**:
  1. **백엔드 HTTP·로그 파이프라인 통합 심 (`FastAPI TestClient` + `tmp_path` 격리 로그/설정 디렉토리, `pytest`)**: Catches `X-Request-ID` 부여·전파, 5xx/예외/4xx/느린 요청 로깅 및 정상 2xx·정적 파일·`/api/health` 노이즈 제외, 민감정보(쿠키·토큰·본문·이메일) 제외 및 `member_id` 기록, `POST /api/client-errors` 검증·레이트 리밋·페이로드 상한, `System Admin` 전용 로그 조회/필터/요약/확인(`ack`)/설정 변경 API 권한 경계(비관리자 403) 및 재시작 없는 경로 전환 / Misses 실제 자정 시계 경과에 따른 멀티데이 롤오버, 실제 Google Drive 동기화 클라이언트의 OS 파일 락 경합, 브라우저 렌더링·PWA 오프라인 큐 동작.
  2. **로깅 매니저·운영 이벤트 격리 심 (로깅 매니저 공개 API + 백업/마이그레이션 진입점 + `tmp_path`, `pytest`)**: Catches 일별 로테이션(`app.log.YYYY-MM-DD`) 및 최대 보관 개수 초과 시 오직 `app.log.YYYY-MM-DD` 패턴 파일만 삭제(인접 파일 보존), 경로 쓰기 불가 시 기본 `data/logs/` 자동 폴백 및 경고 기록, `logging_config.json` 영속화·부팅 복원, 백업·마이그레이션 `INFO`/`ERROR` 이벤트 기록 / Misses HTTP 미들웨어·인증 경계(심 1 검증) 및 프론트엔드 UI(심 3 검증).
  3. **프론트엔드 `App` 통합 렌더링 심 (`App` + `globalThis.fetch` 목킹 + `localStorage` 격리, Vitest + React Testing Library)**: Catches `ErrorBoundary` 복구 화면(새로고침 + 오류 ID) 및 오류 전송, `window.error`/`unhandledrejection`/5xx·네트워크 API 실패 수집 및 중복 throttle, 오프라인 `localStorage` 큐(최대 20건) 적재 및 `online` 복귀 시 자동 전송, `System Admin` 전용 `시스템 로그` 서브탭 노출 및 비관리자 숨김, 미확인 오류 배지 표시·"모두 확인" 초기화, 필터·스택트레이스 펼침·`request_id` 연관 추적, 보관 경로·보관 일수 설정 UI 저장 및 에러 피드백 / Misses 실제 iOS Safari Standalone PWA / Android Chrome의 `sendBeacon` 페이지 언로드 전송 보장 및 실제 브라우저 뷰포트 CSS 레이아웃.
- **참고할 기존 테스트 패턴(Prior art)**: 백엔드 `TestClient` + `tmp_path` 격리 테스트(백업·마이그레이션 및 Admin API 테스트), 프론트엔드 `App` 통합 렌더링 및 `AppSettingsView` 서브탭 테스트.

## Out of Scope (범위 제외 사항)

- 외부 알림 웹훅(Slack, Discord, Telegram, 이메일 등) 발송
- 외부 오류 추적 SaaS(Sentry, Datadog 등) 연동
- 프로덕션 JS 소스맵 자동 업로드 및 서버 측 스택트레이스 역매핑
- 정상 2xx 전체 액세스 로그 파일 저장
- 오류 건별 "해결됨/무시됨" 상태를 관리하는 별도 SQLite 테이블 및 마이그레이션

## Further Notes (기타 참고사항)

- **브라우저 지원 및 점진적 향상**: `GEMINI.md` 정책에 따라 iOS Safari Standalone PWA, Android Chrome, 주요 데스크톱 브라우저에서 동작해야 합니다. 클라이언트 오류 전송 시 `fetch(..., { keepalive: true })`를 기본으로 사용하고 페이지 이탈 시 `navigator.sendBeacon` 지원 여부를 감지해 보조 활용합니다.
- **접근성**: `시스템 로그` 서브탭 및 필터·스택트레이스 펼침 토글은 기존 `앱 설정`의 `role="tablist"`, `role="tab"`, `aria-selected`, `aria-expanded` 패턴을 따릅니다.
