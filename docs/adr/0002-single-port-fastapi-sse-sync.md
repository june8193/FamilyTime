# 0002. FastAPI + SQLite + React 단일 포트 서빙 및 SSE 실시간 동기화

Status: accepted

## Context

`FamilyTime`은 맥북 서버에서 기존 `AssetManager`(백엔드 포트 `8000`, 프론트엔드 포트 `5173`, `tailscale serve` `443` 내부망 전용)와 충돌 없이 공존하면서, `tailscale funnel --https=8443`을 통해 외부 인터넷에 공개되어야 한다. 또한 여러 가족 구성원(부모·조부모·고모)이 모바일과 데스크톱에서 동시에 접속하여 진행 중 타이머(`Active Timer`)와 일과 기록을 1초 내외의 지연으로 공유해야 한다.

## Decision

1. **스택 및 단일 포트 통합 서빙**: 백엔드는 `FastAPI(Python, uv) + SQLite(WAL 모드, Alembic)`, 프론트엔드는 `React(Vite, Tailwind CSS, TypeScript, pnpm)`를 사용한다. 운영 환경에서는 FastAPI 단일 포트(`8100`)가 `/api`, `/auth`와 React 정적 빌드(`dist/`, SPA fallback)를 통합 서빙하고(`tailscale funnel --https=8443`이 해당 포트로 프록시), 개발 환경에서는 백엔드 `8101` / 프론트엔드 `5174`로 분리 실행한다.
2. **경량 PWA**: 오프라인 캐시(Service Worker)는 제외하고, Web App Manifest와 앱 아이콘을 통해 홈 화면 추가 및 풀스크린 실행만 지원한다.
3. **진행 중 타이머 영속화 및 SSE + 포그라운드 재동기화**: 진행 중 타이머는 `Entry` 테이블에 `ended_at IS NULL`로 저장하되 트래커 내 활동 유형(`activity_type_id`)별로 최대 1개만 허용(부분 유니크 인덱스 + 서버 검증)한다. 쓰기는 REST API로 처리하고, 변경 알림은 **SSE(Server-Sent Events)**로 푸시하며, 모바일 절전 복귀 시 연결 유실을 보완하기 위해 `visibilitychange` / `online` 이벤트 시 최신 스냅샷을 즉시 재동기화한다.

## Considered Options

- **풀스택 TypeScript(Hono/Next.js) 채택**: 단일 언어 이점은 있으나, 동일 호스트에서 운영하는 `AssetManager`의 Python/FastAPI·Alembic·SQLite 백업 및 배포 패턴을 재사용할 수 없어 유지보수 비용이 증가한다.
- **운영 시 프론트·백엔드 포트 분리 서빙**: Tailscale Funnel 단일 포트 프록시 뒤에서 별도 CORS·프록시 계층이 필요해져 OAuth 콜백 및 쿠키 보안 설정이 불필요하게 복잡해진다.
- **WebSocket 양방향 통신**: 기록 저장은 일반 HTTP 요청으로 충분하므로 연결 상태 관리·프록시 설정이 무거운 WebSocket 대비 단방향 SSE가 단순하다.
- **포그라운드 스마트 폴링(5~10초 주기)**: 구현은 단순하나 가족 간 동시 타이머 조작 시 수 초의 반영 지연이 발생한다.

## Consequences

- `AssetManager`와 동일한 스택·운영 도구를 공유하여 배포, 백업, 마이그레이션 스크립트 및 스킬 재사용성이 극대화된다.
- 단일 오리진(`https://<host>.ts.net:8443`) 서빙으로 Google OAuth 콜백 및 `HttpOnly`/`Secure`/`SameSite` 세션 쿠키 처리가 단순해진다.
- SSE 연결이 모바일 백그라운드 전환으로 끊기더라도 포그라운드 복귀 즉시 재동기화되므로 데이터 불일치 위험을 낮추면서 서버 리소스 부담을 최소화할 수 있다.
- 트래커·활동 유형별 최대 1개 진행 중 타이머 제약으로 동시 중복 시작을 DB 레벨에서 차단하므로, 동시 조작 시의 UI 충돌 안내 및 사후 보정 UX는 후속 기획에서 명확히 설계해야 한다.
