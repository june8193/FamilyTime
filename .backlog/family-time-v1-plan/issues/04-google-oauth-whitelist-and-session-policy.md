# Tailscale Funnel(:8443) Google OAuth 화이트리스트 및 세션 정책 결정

Type: grilling
Label: wayfinder:grilling
Status: resolved
Blocked by: 02, 03

## Question

[다중 테이블·카테고리 도메인 계층 및 가족 권한 모델 결정](./02-multi-tracker-domain-hierarchy-and-permissions.md)과 [웹 기술 스택, 단일 포트 서빙 및 실시간 타이머 동기화 결정](./03-web-tech-stack-and-realtime-sync-architecture.md)을 바탕으로, 외부 인터넷에 공개되는 `https://<host>.ts.net:8443` 환경의 인증·인가 및 보안 정책을 어떻게 확정할 것인가?

세부 결정 항목:
1. **Google OAuth 2.0 로그인 플로우**: 서버 사이드 Authorization Code 플로우 vs ID 토큰 검증 방식을 선택하고, 미승인 구글 계정 접근 시 차단 화면 및 감사 로그 정책을 결정한다.
2. **가족 이메일 화이트리스트 및 권한 관리 방식**: 초기 관리자 부트스트랩(설정 파일/환경변수) 이후 화이트리스트 및 트래커별 권한 매핑을 설정 파일(`settings.toml` 등)로 관리할지, 앱 내 관리자 UI에서 동적으로 관리할지 결정한다.
3. **장기 세션 유지 및 퍼블릭 보안 정책**: 명절·본가 방문 시에만 간헐적으로 접속해 직접 기록·타이머를 조작하는 조부모님·고모가 매번 재로그인 불편을 겪지 않도록 하는 장기 세션 정책(HttpOnly 쿠키 만료 기간, 슬라이딩 갱신, 즉시 권한 회수 방법)과 퍼블릭 엔드포인트 보호 장치(Rate Limit 등)를 결정한다.

## Answer

### 1. Google OAuth 2.0 로그인 플로우 및 미승인 계정 차단 정책
- **서버 사이드 Authorization Code + PKCE 플로우**: `/auth/google/login` → 구글 인증 → `/auth/google/callback`에서 FastAPI가 토큰 교환 및 이메일 검증을 수행한다. iOS Safari 및 홈 화면 추가(경량 PWA) 환경에서 안정적으로 동작하며 프론트엔드 JS에 토큰이 노출되지 않는다.
- **미승인 계정 처리**: 화이트리스트에 없는 구글 계정 접근 시 단순 차단 화면(`403`, "등록되지 않은 가족 계정입니다")만 표시하고, 접근 시도 로그(이메일, 시각, IP)를 기록한다. 별도의 자가 승인 대기 요청 큐는 두지 않는다.

### 2. 가족 이메일 화이트리스트 및 권한 관리 방식
- **`.env` 초기 `System Admin` 부트스트랩 + 앱 내 관리자 UI 동적 관리**: 서버 시작 시 `.env`(`INITIAL_ADMIN_EMAILS`)로 초기 `System Admin`을 생성하며, 해당 초기 관리자는 삭제·비활성화할 수 없도록 보호한다.
- 이후 가족 `Member` 이메일 추가, 표시명 설정, 활성화/비활성화 및 `System Admin` 권한 관리는 앱 내 관리자 UI에서 SQLite `members` 테이블로 동적 관리(서버 재시작 불필요)한다.

### 3. 장기 세션 유지 및 즉시 권한 회수 정책
- **DB 기반 서버 세션 + 180일 슬라이딩 만료**: 불투명 세션 ID를 SQLite `sessions` 테이블에 저장하고 `HttpOnly; Secure; SameSite=Lax` 쿠키로 발급한다. 접속 시마다 만료 시각이 180일 연장되는 슬라이딩 만료를 적용해 명절·간헐 방문 가족도 재로그인 없이 유지된다.
- **즉시 권한 회수**: 모든 API 요청 및 SSE 연결 시 DB에서 세션과 `Member` 활성 상태를 확인하므로, `Member` 비활성화 또는 세션 삭제 시 0초 지연으로 즉시 차단(기존 SSE 스트림 종료 포함)된다.

### 4. 퍼블릭 엔드포인트 보호 및 로컬 개발 인증
- **퍼블릭 보안**: `/auth/*` 엔드포인트에 IP 기반 Rate Limit을 적용하고, 미인증 상태에서는 가족 이름·`Subject`·`Tracker` 정보를 전혀 노출하지 않는다. `SameSite=Lax` 쿠키와 OAuth `state`로 CSRF를 방어한다.
- **로컬 개발 전용 Dev 로그인 우회**: `APP_ENV=development`와 `DEV_AUTH_BYPASS=true`가 모두 설정된 경우에만 역할별(`Owner`/`Editor`/`Viewer`) 테스트 계정 원클릭 전환 라우트를 활성화하며, 운영 모드에서는 해당 라우트 자체를 등록하지 않는다.

### 관련 산출물
- [0003-oauth-pkce-and-db-sliding-sessions.md](../../../docs/adr/0003-oauth-pkce-and-db-sliding-sessions.md)
