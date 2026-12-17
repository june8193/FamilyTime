# SQLite 자동 백업·마이그레이션 및 master 기준 배포·릴리즈 운영 정책 결정

Type: grilling
Label: wayfinder:grilling
Status: resolved
Blocked by: 03

## Question

확정된 `FastAPI + SQLite(WAL/Alembic) + React(Vite)` 단일 포트(`8100`) 스택과 `AssetManager` 공존 제약을 바탕으로, 아래 운영·배포 정책을 어떻게 확정할 것인가?

1. **DB 경로 분리 및 자동 백업·마이그레이션 정책**: 운영/개발/테스트(`:memory:`) DB 경로 분리 기준, 앱 기동 시 미적용 Alembic 마이그레이션 감지 및 사전 타임스탬프 백업·보존 주기(일수/개수) 정책을 결정한다.
2. **PM2 및 `master` 기준 GitHub Actions 배포 워크플로우**: 맥북 내 PM2 앱(`family-time-prod`) 구성과 전용 self-hosted runner(`family-time-gh-runner`)를 통한 `master` 브랜치 push 시 자동 빌드·테스트·재시작 파이프라인 상세를 확정한다.
3. **`release-familytime` 스킬 이식 범위**: `AssetManager`의 릴리즈 스킬 구조를 `master` 브랜치 기준으로 이식할 때 SemVer/CHANGELOG 승인 게이트 및 풀스택 테스트 게이트 요구사항을 결정한다.

## Answer

### 1. DB 경로 분리 및 자동 백업·마이그레이션 정책
- **환경별 DB 경로 분리**:
  - 운영(`APP_ENV=production`): `.env` 기반 설정 경로(기본 `data/familytime.db`, `.gitignore` 제외)
  - 개발(`APP_ENV=development`): 개발 전용 DB 경로(기본 `data/familytime_dev.db`)
  - 테스트(`pytest`): 인메모리 DB(`:memory:`)로 완전 격리
- **마이그레이션 감지 및 사전 백업**: 앱 기동 시 미적용 Alembic 마이그레이션이 감지되면 SQLite WAL 안전 온라인 백업 API(`.backup()`)로 타임스탬프 백업을 먼저 생성한 뒤 `upgrade head`를 적용한다.
- **일간 정기 백업 및 설정 가능 설계**: 마이그레이션 직전 자동 백업과 **일간 정기 백업**을 모두 수행한다. 백업 저장 경로(`BACKUP_DIR`, 레포 외부 별도 경로 지정 가능), 일간 백업 시각(`BACKUP_SCHEDULE_TIME`, 기본 `04:00`), 최대 백업 보존 개수(`BACKUP_MAX_COUNT`, 기본 `30`)를 `.env` 등 설정으로 변경할 수 있도록 설계한다.

### 2. PM2, Tailscale Funnel 및 `master` 기준 GitHub Actions 배포 워크플로우
- **맥북 환경 및 `.env` 관리**: 맥북 내 별도 작업 디렉토리의 프로젝트 루트에 `.env`를 저장한다(`.gitignore` 제외).
- **`master` push 배포 파이프라인**: 전용 self-hosted runner(`family-time-gh-runner`, `concurrency.group: family-time-production-deploy`)에서 `git reset --hard origin/master` → `uv sync` & `pnpm install` → 프론트엔드 빌드(`pnpm build`) 및 백엔드(`pytest`)·프론트엔드 테스트 실행 → **모든 테스트 통과 시에만** `pm2 startOrReload ecosystem.config.js --only family-time-prod` 재시작 → `/api/health` 헬스체크 확인 순으로 실행한다(테스트 실패 시 재시작 중단).
- **Tailscale Funnel(`:8443`) 관리**: 맥북 초기 1회 `tailscale funnel --bg --https=8443 http://127.0.0.1:8100`으로 영속 설정해 두고, 배포 및 헬스체크 스크립트에서는 `tailscale funnel status`로 상태 점검만 수행한다.

### 3. `release-familytime` 스킬 이식 범위
- `AssetManager`의 6단계 릴리즈 스킬 구조를 `master` 브랜치 기준으로 그대로 이식한다:
  1. 워킹 트리 클린 상태 검증
  2. 직전 `release:` 커밋 이후 변경 사항 및 `.backlog/done/` 완료 티켓 매핑
  3. SemVer 버전 및 `CHANGELOG.md` 초안에 대한 사용자 승인 게이트
  4. 버전 범프 및 `CHANGELOG.md` 반영
  5. 풀스택 테스트 게이트(`pytest` + 프론트엔드 빌드·테스트 통과)
  6. `release: vX.Y.Z` 커밋 및 Git 태그(`vX.Y.Z`) 생성 후 `master` 푸시
