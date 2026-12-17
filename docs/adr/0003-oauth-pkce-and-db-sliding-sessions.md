# 0003. 서버 사이드 Google OAuth PKCE 및 DB 기반 180일 슬라이딩 세션

Status: accepted

## Context

`FamilyTime`은 `tailscale funnel --https=8443`을 통해 외부 인터넷(`https://<host>.ts.net:8443`)에 공개되며, 단일 FastAPI 포트(`8100`)가 `/api`, `/auth`와 정적 SPA 빌드를 통합 서빙한다. 주 사용자인 부모(본인·아내)뿐만 아니라 명절·본가 방문 시 간헐적으로 접속하는 조부모님·고모(`Member`)도 iOS Safari 및 홈 화면 추가 PWA 환경에서 별도 토큰 입력이나 잦은 재로그인 없이 안전하게 사용할 수 있어야 한다. 동시에 퍼블릭 노출 환경에서 미승인 외부 접근을 차단하고, 기기 분실이나 권한 회수 시 즉시 세션을 무효화할 수 있는 인증·세션 구조가 필요하다.

## Decision

1. **서버 사이드 Google OAuth 2.0 Authorization Code + PKCE 플로우**:
   - `/auth/google/login`에서 `state`와 PKCE `code_verifier`를 생성해 구글 인증 페이지로 리다이렉트하고, `/auth/google/callback`에서 FastAPI가 토큰 교환 및 이메일 검증을 수행한 뒤 세션 쿠키를 발급한다.
   - 프론트엔드 JS에는 OAuth 토큰을 일절 노출하지 않으며, 화이트리스트에 없는 구글 계정 접근 시 403 차단 화면("등록되지 않은 가족 계정입니다")만 표시하고 접근 시도 로그(이메일, 시각, IP)를 기록한다(별도 승인 대기 요청 큐는 두지 않는다).
2. **초기 `System Admin` 부트스트랩 및 DB 기반 가족 화이트리스트 동적 관리**:
   - 서버 시작 시 `.env`의 `INITIAL_ADMIN_EMAILS`로 초기 `System Admin`을 부트스트랩하며, 해당 초기 관리자는 삭제·비활성화할 수 없도록 보호한다.
   - 이후 가족 `Member` 이메일 추가, 표시명 설정, 활성화/비활성화 및 `System Admin` 권한 관리는 앱 내 관리자 UI에서 SQLite `members` 테이블을 통해 서버 재시작 없이 동적으로 처리한다.
3. **DB 기반 서버 세션 + 180일 슬라이딩 만료 및 즉시 회수**:
   - 불투명 세션 ID를 SQLite `sessions` 테이블에 저장하고 `HttpOnly; Secure; SameSite=Lax` 쿠키로 전달한다.
   - 기본 만료 기간은 **180일 슬라이딩 만료**(접속 시 만료 시각 자동 연장)로 설정하여 명절 등 연 1~2회 방문하는 가족도 재로그인 없이 유지되도록 한다.
   - 매 요청 및 SSE 연결 시 DB에서 세션과 `Member` 활성 상태를 검증하므로, `System Admin`이 `Member`를 비활성화하거나 세션을 삭제하면 **0초 지연으로 즉시 차단**(기존 SSE 스트림 종료 포함)된다.
4. **퍼블릭 엔드포인트 보호 및 로컬 개발 전용 Dev 로그인 우회**:
   - `/auth/*` 엔드포인트에 IP 기반 Rate Limit을 적용하고, 미인증 상태에서는 가족 이름·대상자(`Subject`)·트래커(`Tracker`) 정보를 전혀 노출하지 않으며, `SameSite=Lax` 쿠키와 OAuth `state`로 CSRF를 방어한다.
   - 로컬 개발 환경(`localhost:5174`)에서는 `APP_ENV=development`와 `DEV_AUTH_BYPASS=true`가 모두 설정된 경우에만 역할별(`Owner`/`Editor`/`Viewer`) 테스트 계정 원클릭 전환 라우트를 활성화하며, 운영 모드에서는 해당 라우트 자체를 등록하지 않는다.

## Considered Options

- **프론트엔드 Google Identity Services (ID 토큰 팝업/One Tap)**: 페이지 이동은 없으나 iOS Safari 및 홈 화면 추가 풀스크린 PWA에서 팝업 차단과 서드파티 쿠키 제약으로 로그인 실패가 빈번하다.
- **설정 파일(`settings.toml`/`.env`) 전용 화이트리스트 관리**: DB UI 구현은 생략할 수 있으나, 가족 구성원 이메일 추가·비활성화 시마다 서버 접속 및 재시작이 필요하다.
- **JWT 기반 Access + Refresh Token**: 무상태 검증이 장점이나, 즉시 권한 회수를 위해 결국 DB 블랙리스트가 필요해져 단일 SQLite 서버 환경에서는 서버 세션 대비 복잡도만 증가한다.
- **로컬 개발에서도 실제 Google OAuth만 사용**: 우회 코드가 없어 단순하지만, 다중 기기 실시간 타이머 동기화 및 역할별 권한 테스트 시 매번 다른 구글 계정으로 재로그인해야 하는 마찰이 크다.

## Consequences

- iOS Safari 및 경량 PWA 환경에서도 리다이렉트 기반 OAuth 로그인이 안정적으로 동작하며, 토큰 탈취 표면이 서버 내부로 제한된다.
- 명절 등 수개월 만에 접속하는 가족 구성원의 로그인 유지 편의성과 기기 분실 시 즉각적인 세션 무효화 보안을 동시에 달성한다.
- 로컬 개발 시 다중 브라우저 창에서 `Owner`/`Editor`/`Viewer` 역할 전환과 SSE 동기화를 빠르게 검증할 수 있으며, 운영 빌드에서는 환경 플래그 가드로 Dev 라우트 노출을 원천 차단한다.
