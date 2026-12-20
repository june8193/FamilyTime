# Spec: FamilyTime MCP 지원 (원격 Streamable HTTP & Member별 API Key)

## Problem Statement (문제 정의)

1. Antigravity에서 식단(`diet`)·운동(`workout`) 등 트래커 데이터를 주기적으로 읽어 구글 드라이브 리포트를 작성하려면, 현재는 웹 UI에 접속해 AI Copy를 수동으로 복사·전달해야 하는 번거로움이 있다.
2. FamilyTime 앱 개발 및 디버깅 과정에서 운영 중인 맥북 서버의 구조화 에러 로그와 PM2 프로세스 출력 로그를 확인하려면 웹 관리자 화면이나 SSH에 매번 직접 접속해야 한다.

## Solution (해결 방안)

기존 FastAPI 단일 포트(`8100`, Tailscale Funnel `8443`) 백엔드에 원격 **Streamable HTTP MCP 엔드포인트(`/mcp`)**를 직접 통합하고, **`/mcp` 전용 Member별 API Key 인증**과 **읽기 전용(Read-Only) MCP 툴 9종**(4개 카테고리 공통 트래커 읽기 6종 + `System Admin` 전용 서버·PM2 로그 읽기 3종)을 제공한다. 클라이언트는 `mcp_config.json`에 서버 URL과 Bearer API Key만 등록하면 별도 로컬 실행기(`npx` 등) 없이 연결할 수 있다.

## User Stories (사용자 스토리)

1. As a Member, I want to issue multiple named API Keys for my own account in app settings and copy the one-time raw key along with a ready-to-use `mcp_config.json` snippet, so that I can connect Antigravity to FamilyTime without manual CLI setup.
2. As a Member, I want to view my issued API Keys with their `last_used_at` timestamp and revoke any unused or leaked key immediately, so that I can keep my account credentials under control.
3. As a System Admin, I want to view all Members' API Keys and force-revoke any key from the admin panel, so that I can respond to security incidents or clean up inactive keys across the family.
4. As a Member, I want to list accessible Trackers (`Owner`/`Editor`/`Viewer`) and inspect their Activity Types, Notices, and Routine Rules via MCP tools, so that an agent can discover the right tracker context before reading entries or stats.
5. As a Member, I want to read filtered Entries, Active Timers, Category-aware Stats, and AI Copy Markdown across `diet`, `workout`, `babycare`, and `general` Trackers via MCP tools, so that Antigravity can generate periodic diet and workout reports automatically.
6. As a System Admin, I want to query structured application logs, check unacknowledged error summaries, and tail PM2 process logs (`pm2-out.log`, `pm2-err.log`) via MCP tools, so that I can inspect live server behavior during app development without SSH access.
7. As a System Admin, I want non-admin Members' API Keys to be blocked from system log tools, private Trackers to remain inaccessible without a Tracker Role, and inactive (`is_active=false`) Members' keys to be rejected immediately, so that least-privilege boundaries hold.
8. As a FamilyTime maintainer, I want API Keys to be accepted only on `/mcp` and rejected on existing REST `/api/...` routes, so that a leaked MCP key cannot mutate or delete family records or admin settings.

## Implementation Decisions (구현 결정사항)

- **MCP 전송 규격 및 단일 포트 호스팅**:
  - 공식 Python MCP SDK 기반 **Streamable HTTP**(`/mcp`)를 기존 FastAPI 앱에 직접 마운트한다(구형 HTTP+SSE 미사용, ADR 0002 단일 포트·Tailscale Funnel 구조 유지).
  - SPA fallback 라우팅에서 `/mcp` 및 `/mcp/` 하위 경로를 제외해 정적 fallback(`index.html`)이 MCP 요청을 가로채지 않도록 한다.
- **API Key 데이터 모델 및 수명 정책**:
  - `member_api_keys` 테이블에 `id`, `member_id`(FK `members.id`, `ON DELETE CASCADE`), `name`(용도명), `key_prefix`(식별용 앞자리), `key_hash`(SHA-256 해시, unique), `created_at`, `last_used_at`, `revoked_at`를 저장한다.
  - 발급 키는 `ft_` 접두사를 사용하며 원문은 생성 응답 1회만 반환하고 이후 조회에는 노출하지 않는다.
  - 만료일 없이 무기한으로 동작하며 수동 폐기(`revoked_at` 기록)로만 비활성화된다.
- **권한 상속 및 `/mcp` 격리**:
  - 키별 세분화 스코프 없이 발급한 `Member`의 현재 권한(접근 가능한 `Tracker` 역할, `is_system_admin`, `is_active`)을 요청 시점마다 실시간 상속한다.
  - Bearer API Key 인증은 `/mcp` 전용으로만 적용하며, 기존 세션 쿠키 기반 REST `/api/...` 인증에는 적용하지 않는다.
  - `/mcp` 인증 실패에 대한 IP rate-limit 및 기존 구조화 요청 로깅을 연동한다.
- **MCP 툴 인터페이스 계약 (Read-Only)**:
  - **트래커 조회 6종** (4개 `Category` 공통, `Owner`/`Editor`/`Viewer` 권한 검증, 기존 백엔드 조회·통계·AI Copy 서비스 로직 재사용):
    - `list_trackers`: 접근 가능한 트래커 목록 및 카테고리·역할 정보
    - `get_tracker_detail`: 트래커 상세, 활성/커스텀 `Activity Type`, `Notice`, 루틴 규칙
    - `list_entries`: 기간(`start_date`, `end_date`), 활동 유형 필터, 페이지네이션 기반 `Entry` 목록
    - `list_active_timers`: 현재 진행 중인 `Active Timer` 목록
    - `get_tracker_stats`: 카테고리별 통계 집계
    - `get_tracker_ai_copy`: 프리셋 또는 지정 기간의 AI Copy 구조화 마크다운
  - **운영 로그 조회 3종** (`System Admin` 전용, 비관리자 호출 시 권한 거부):
    - `query_system_logs`: 구조화 JSONL 로그 필터링(`level`, `source`, `date`, `request_id`, 키워드 `q`, `limit`, `offset`)
    - `get_system_log_summary`: 미확인 에러 건수, 마지막 확인 시각, 로깅 fallback 상태
    - `read_pm2_logs`: 허용된 대상(`out` → `pm2-out.log`, `err` → `pm2-err.log`)의 최근 N줄 tail 조회(최대 줄 수 상한 및 고정 파일 화이트리스트로 경로 탈출 차단)
- **관리 UI 계약**:
  - 앱 설정 `화면 · 계정` 탭에 본인 API Key 발급(1회 원문 + `mcp_config.json` 복사용 스니펫)·목록(`last_used_at`)·폐기 섹션을 추가한다.
  - `System Admin` 전용 `가족 계정` 탭에 전체 `Member`의 API Key 목록 조회·강제 폐기 섹션을 추가한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항이 아닌 HTTP/MCP 프로토콜 및 UI 사용자 관점의 외부 관찰 동작을 검증한다.
- **사전 합의 테스트 심(Pre-agreed Seams — `/ticket-runner`에서 그대로 사용)**:
  - **백엔드 HTTP / MCP 통합 심 (FastAPI `TestClient` + 격리된 인메모리 SQLite·Alembic 마이그레이션)**: Catches `/api/api-keys`·`/api/admin/api-keys` 관리 API, `/mcp` Streamable HTTP 핸드셰이크·툴 호출·Bearer 인증·권한 상속(트래커 역할/`is_system_admin`/비활성 Member 차단)·REST `/api/...` 격리·SPA fallback 미간섭·rate-limit·PM2 tail 경로 경계 버그를 E2E로 포착 / Misses 실제 Tailscale Funnel 리버스 프록시 환경의 TLS/헤더 전달, 실제 Antigravity MCP 클라이언트 네트워크 특성, 실제 PM2 프로세스 로그 로테이션 타이밍.
  - **프론트엔드 UI 통합 심 (Vitest + React Testing Library로 `AppSettingsView` 렌더링, `fetch` 모킹)**: Catches Member 본인 API Key 발급·1회 원문 및 `mcp_config.json` 스니펫 복사·목록/`last_used_at` 표시·폐기 흐름, System Admin 전체 키 조회·강제 폐기 및 비관리자 접근 차단 회귀를 포착 / Misses 실제 브라우저 클립보드 권한 정책, 백엔드 응답 스키마와의 런타임 계약 불일치(백엔드 심과 타입 체크로 보완).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드 격리 SQLite + `TestClient` 기반 관리자·로그·통계 API 테스트 패턴
  - 프론트엔드 `AppSettingsView` 서브탭·모달 통합 테스트 패턴

## Out of Scope (범위 제외 사항)

- MCP를 통한 쓰기/수정/삭제 툴(기록 생성·수정, 타이머 시작·종료, 트래커/설정 변경)
- API Key별 세분화 스코프, 트래커 ID 단위 제한, 자동 만료일
- 기존 REST `/api/...` 엔드포인트의 Bearer API Key 인증 허용
- GitHub Actions 러너 로그(`runner-out`/`runner-err`) 조회
- Antigravity 주기적 구글 드라이브 리포트 자동화 스케줄 자체 구현(후속 별도 작업)

## Further Notes (기타 참고사항)

- `mcp_config.json` 연결 시 `url`과 `headers.Authorization` 규격을 사용하며, 클라이언트 PC에 별도 `npx`/stdio 실행기 설정이 필요 없다.
- PM2 로그 파일이 아직 생성되지 않은 개발·테스트 환경에서는 에러 크래시 없이 빈 결과와 상태 정보로 안전하게 응답한다.
