# SQLite 자동 백업·마이그레이션 및 master 기준 배포·릴리즈 운영 정책 결정

Type: grilling
Label: wayfinder:grilling
Status: open
Blocked by: 03

## Question

확정된 `FastAPI + SQLite(WAL/Alembic) + React(Vite)` 단일 포트(`8100`) 스택과 `AssetManager` 공존 제약을 바탕으로, 아래 운영·배포 정책을 어떻게 확정할 것인가?

1. **DB 경로 분리 및 자동 백업·마이그레이션 정책**: 운영/개발/테스트(`:memory:`) DB 경로 분리 기준, 앱 기동 시 미적용 Alembic 마이그레이션 감지 및 사전 타임스탬프 백업·보존 주기(일수/개수) 정책을 결정한다.
2. **PM2 및 `master` 기준 GitHub Actions 배포 워크플로우**: 맥북 내 PM2 앱(`family-time-prod`) 구성과 전용 self-hosted runner(`family-time-gh-runner`)를 통한 `master` 브랜치 push 시 자동 빌드·테스트·재시작 파이프라인 상세를 확정한다.
3. **`release-familytime` 스킬 이식 범위**: `AssetManager`의 릴리즈 스킬 구조를 `master` 브랜치 기준으로 이식할 때 SemVer/CHANGELOG 승인 게이트 및 풀스택 테스트 게이트 요구사항을 결정한다.
