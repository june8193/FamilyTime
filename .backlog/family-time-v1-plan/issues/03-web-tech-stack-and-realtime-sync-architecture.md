# 웹 기술 스택, 단일 포트 서빙 및 실시간 타이머 동기화 결정

Type: grilling
Label: wayfinder:grilling
Status: resolved
Blocked by: 01, 02

## Question

[Babytime UX 패턴 및 AssetManager 공존 제약 조사](./01-babytime-ux-and-cohosting-research.md)와 [다중 테이블·카테고리 도메인 계층 및 가족 권한 모델 결정](./02-multi-tracker-domain-hierarchy-and-permissions.md) 결과를 바탕으로, `FamilyTime`의 웹 기술 스택과 실시간 타이머 동기화 아키텍처를 무엇으로 확정할 것인가?

세부 결정 항목:
1. **백엔드·프론트엔드·DB 스택**: `AssetManager`와 운영·유지보수 일관성이 높은 `FastAPI + SQLite(WAL/Alembic) + React(Vite, Tailwind, PWA)` 구성을 채택할지, 풀스택 TypeScript 등 대안을 택할지 결정한다.
2. **운영 서빙 토폴로지**: 맥북 `tailscale funnel --https=8443` 뒤에서 로컬 단일 포트(예: `8100`)로 API와 정적 SPA 빌드를 통합 서빙하는 구성을 확정한다.
3. **실시간 진행 중 타이머 공유**: 한 가족 구성원이 '수면 시작'이나 '수유 시작'을 눌렀을 때 다른 가족 기기에서도 '수면 중 N분째'가 표시되도록 하는 상태 저장(DB 내 진행 중 레코드 영속화) 및 클라이언트 동기화 방식(SSE vs WebSocket vs 포그라운드 스마트 폴링)을 결정한다.

## Answer

### 1. 웹 기술 스택
- **`FastAPI(Python, uv) + SQLite(WAL 모드, Alembic 마이그레이션) + React(Vite, Tailwind CSS, TypeScript, pnpm)`**로 확정한다.
- 동일 맥북에서 운영 중인 `AssetManager`와 동일한 스택·운영 패턴을 재사용하여 유지보수 일관성과 DB 백업·복구 단순성을 확보한다.

### 2. 운영 서빙 토폴로지 및 경량 PWA
- **운영 환경**: `tailscale funnel --https=8443` 뒤에서 FastAPI 단일 포트(`8100`)가 `/api`, `/auth`와 React 정적 빌드(`dist/`, SPA fallback)를 통합 서빙한다(`AssetManager`의 `8000`/`5173` 포트와 충돌 회피).
- **로컬 개발 환경**: 백엔드 `8101`, 프론트엔드 Vite dev 서버 `5174`(API/SSE 프록시)로 분리 실행한다.
- **모바일 PWA**: 오프라인 캐싱(Service Worker)은 범위에서 제외하고, Web App Manifest + 앱 아이콘 기반의 **경량 PWA(홈 화면 추가·풀스크린 실행)**를 지원한다.

### 3. 실시간 진행 중 타이머 저장 및 동기화
- **상태 영속화**: 진행 중 타이머(`Active Timer`)는 공통 `Entry` 테이블에 `ended_at IS NULL` 레코드로 영속화하며, **트래커 내 활동 유형(`activity_type_id`)별로 동시에 최대 1개**만 허용한다(DB 부분 유니크 인덱스 + 서버 검증으로 중복 시작 차단; 예: 수면과 유축 동시 진행은 허용, 수면 2개 중복 시작은 차단).
- **클라이언트 동기화**: 쓰기 작업(타이머 시작/종료, 기록 추가·수정·삭제)은 일반 REST API로 처리하고, 변경 사항은 **SSE(Server-Sent Events)**로 접속 중인 가족 기기에 실시간 푸시한다. 모바일 백그라운드 전환 시 연결 끊김을 보완하기 위해 **포그라운드 복귀(`visibilitychange` / `online`) 시 최신 스냅샷 즉시 재동기화 + SSE 자동 재연결**을 조합한다.

### 관련 산출물
- [GLOSSARY.md](../../../GLOSSARY.md)
- [0002-single-port-fastapi-sse-sync.md](../../../docs/adr/0002-single-port-fastapi-sse-sync.md)
