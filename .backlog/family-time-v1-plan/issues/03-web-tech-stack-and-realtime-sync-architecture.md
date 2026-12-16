# 웹 기술 스택, 단일 포트 서빙 및 실시간 타이머 동기화 결정

Type: grilling
Label: wayfinder:grilling
Status: open
Blocked by: 01, 02

## Question

[Babytime UX 패턴 및 AssetManager 공존 제약 조사](./01-babytime-ux-and-cohosting-research.md)와 [다중 테이블·카테고리 도메인 계층 및 가족 권한 모델 결정](./02-multi-tracker-domain-hierarchy-and-permissions.md) 결과를 바탕으로, `FamilyTime`의 웹 기술 스택과 실시간 타이머 동기화 아키텍처를 무엇으로 확정할 것인가?

세부 결정 항목:
1. **백엔드·프론트엔드·DB 스택**: `AssetManager`와 운영·유지보수 일관성이 높은 `FastAPI + SQLite(WAL/Alembic) + React(Vite, Tailwind, PWA)` 구성을 채택할지, 풀스택 TypeScript 등 대안을 택할지 결정한다.
2. **운영 서빙 토폴로지**: 맥북 `tailscale funnel --https=8443` 뒤에서 로컬 단일 포트(예: `8100`)로 API와 정적 SPA 빌드를 통합 서빙하는 구성을 확정한다.
3. **실시간 진행 중 타이머 공유**: 한 가족 구성원이 '수면 시작'이나 '수유 시작'을 눌렀을 때 다른 가족 기기에서도 '수면 중 N분째'가 표시되도록 하는 상태 저장(DB 내 진행 중 레코드 영속화) 및 클라이언트 동기화 방식(SSE vs WebSocket vs 포그라운드 스마트 폴링)을 결정한다.
