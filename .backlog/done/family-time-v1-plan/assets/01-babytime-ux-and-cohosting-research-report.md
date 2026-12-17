# Babytime UX 패턴 및 AssetManager 공존 제약 조사 보고서

## 1. Babytime 앱 핵심 UX 및 데이터 패턴 분석

### 1.1 기록 유형의 이원화 (시간 구간형 vs 시점형)
Babytime의 육아 활동 기록은 크게 **지속 시간(Duration)을 갖는 구간형**과 **특정 시각의 상태/수량을 기록하는 시점형**으로 나뉜다.
- **시간 구간형 (타이머 / 시작~종료 입력 병행)**
  - **수면 (낮잠 / 밤잠)**: 시작 시각, 종료 시각, 총 수면 시간. 진행 중일 때는 실시간 경과 시간을 표시.
  - **모유수유**: 좌/우 구분 및 각 방향별 수유 시간 측정, 직전 수유 방향 기억(다음 수유 시 반대편 안내).
  - **유축**: 좌/우 유축 시간 및 유축량(ml) 동시 기록 가능.
- **시점형 (발생 시각 + 정량/상태 속성)**
  - **분유**: 발생 시각, 수유량(ml), 메모.
  - **이유식 / 간식 / 물**: 발생 시각, 종류/양, 식단 메모.
  - **배변 (기저귀)**: 발생 시각, 소변/대변/혼합 구분, 특이사항(색상·묽기 등) 메모.
  - **체온 / 투약 / 목욕 / 병원 방문 / 일반 메모**: 발생 시각 + 측정치(℃) 또는 약/진료 메모.

### 1.2 핵심 입력·현황 UX 패턴
- **상단 요약 배너 (경과 시간 & 진행 중 타이머)**:
  - 메인 화면 최상단에 **"마지막 수유 후 경과 시간"**(예: 2시간 40분 전), **"마지막 수면 후 경과 시간"** 및 **"현재 진행 중 타이머"**(예: 수면 중 32분째)를 상시 배치한다.
  - 가족 누구나 앱을 열자마자 "지금 밥 먹을 때가 됐는지", "아기가 지금 자고 있는지"를 1초 만에 파악할 수 있다.
- **원탭(One-tap) 진입 및 기본값 프리필**:
  - 하단 또는 전면의 큰 아이콘 그리드로 1탭 만에 기록 화면에 진입한다.
  - 타이머형은 탭 즉시 타이머를 시작하거나 시작/종료 시각을 사후 조정할 수 있고, 분유 등 수치형은 **직전 입력량(예: 160ml)을 기본값으로 프리필**하여 한 손으로 빠르게 저장할 수 있다.

### 1.3 타임라인 및 통계 시각화 패턴
- **일간 크로놀로지 타임라인**: 시간순 정렬 리스트 + 일간 누적 합계 배지(총 수유량 ml, 수유 횟수, 총 수면 시간, 대소변 횟수).
- **24시간 일과표 (Daily Pattern Block Chart)**: 00:00~24:00 세로/가로 시간축 위에 수면·수유·배변 블록을 날짜별로 나란히 배치하여 **입면 시각 변화, 낮잠-밤잠 전환, 수유 간격 리듬**을 한눈에 비교한다.
- **추이 통계**: 일간/주간/월간 평균 수면 시간, 평균 입면 시각, 평균 수유 간격 및 일일 총 수유량 추이를 제공하며, 소아과/상담 시 요약 확인이 쉽다.

### 1.4 공동 양육(가족 공유) UX 시사점
- 부모·조부모·고모 등 여러 양육자가 동시에 접속할 때 **진행 중인 타이머 상태가 서버 기준으로 실시간 동기화**되어야 중복 기록("방금 먹였나?")이나 타이머 중복 실행을 막을 수 있다.

---

## 2. 맥북 서버 내 `AssetManager` 공존 제약 및 재사용 아키텍처 조사

`c:\localrepo\AssetManager` 저장소를 직접 확인한 결과는 다음과 같다.

### 2.1 로컬 포트 점유 및 Tailscale 격리 원칙
- **`AssetManager` 포트 점유**: `AssetManager/scripts/run_prod.py`에서 운영 시 백엔드(FastAPI) `8000`, 프론트엔드(Vite Preview) `5173` 포트를 고정 사용한다.
  - 따라서 `FamilyTime`은 로컬 포트 `8000`, `5173`을 반드시 회피해야 한다 (예: 운영 단일 포트 `8100`, 개발 백엔드 `8101` / 프론트 `5174`).
- **Tailscale 포트 분리 (`443` vs `8443`)**:
  - `AssetManager`: `tailscale serve` (`443`, Tailnet 내부망 전용 유지 — 외부 노출 차단).
  - `FamilyTime`: `tailscale funnel --bg --https=8443 http://127.0.0.1:8100` (8443 포트 외부 공개).
  - Tailscale Funnel은 `443`, `8443`, `10000` 포트를 지원하므로 동일 `*.ts.net` 도메인에서도 포트 단위로 외부 공개 여부가 완전히 격리된다.
- **단일 오리진(Single-Port) 서빙 이점**:
  - Tailscale Funnel `:8443`은 단일 로컬 백엔드 포트로 프록시하므로, 운영 환경에서 `AssetManager`처럼 `vite preview` 프로세스를 별도로 띄우기보다 **백엔드가 프론트 정적 빌드(`dist/`)와 `/api`, `/auth`를 단일 포트(`8100`)에서 함께 서빙**하는 구조가 Google OAuth 콜백(`https://<host>.ts.net:8443/auth/google/callback`) 및 `HttpOnly`/`Secure`/`SameSite` 쿠키 처리에 가장 안정적이다.

### 2.2 PM2 프로세스 및 GitHub Actions Runner 격리
- `AssetManager/ecosystem.config.js`에는 운영 서버 프로세스 `asset-manager-prod`와 저장소 전용 self-hosted runner `asset-manager-gh-runner`(`actions-runner/run.sh`)가 등록되어 있다.
- `AssetManager/.github/workflows/deploy.yml`은 `main` 브랜치 push 시 `self-hosted` 러너에서 `git reset --hard origin/main`, `uv sync`, `pnpm install`, `pm2 startOrReload ecosystem.config.js --only asset-manager-prod`를 실행한다.
- **`FamilyTime` 적용 시 격리 필수 사항**:
  1. 맥북 내 별도 작업 디렉토리(예: `/Users/seongeunhong/Desktop/local_repo/family-time`) 및 별도 GitHub Actions self-hosted runner(`family-time-gh-runner`) 사용.
  2. PM2 앱 이름(`family-time-prod`) 및 로그 디렉토리 분리.
  3. `.github/workflows/deploy.yml`의 트리거 브랜치를 `FamilyTime` 기준 브랜치인 **`master`** 로 설정하고, `concurrency.group` 이름도 `family-time-production-deploy` 등으로 분리.

### 2.3 DB 환경 격리·자동 백업 및 릴리즈 스킬 참조 포인트
- **DB 격리 및 자동 백업**: `AssetManager/src/backend/database.py` 및 `migrations.py`는 `pytest` 실행 시 인메모리 DB(`:memory:`), 개발 환경(`APP_ENV=development`) 시 개발 전용 DB, 운영 시 운영 DB로 경로를 분리하며, 기동 시 미적용 Alembic 마이그레이션이 있으면 사전 타임스탬프 백업을 자동 생성한 뒤 `upgrade head`를 수행한다.
- **릴리즈 스킬 참조**: `AssetManager/.agents/skills/release-assetmanager/SKILL.md`는 6단계 게이트(워킹 트리 검증 → 직전 `release:` 커밋 이후 변경 및 `.backlog/done/` 매핑 → SemVer 및 CHANGELOG 사용자 승인 게이트 → 버전 범프 → 풀스택 테스트 통과 → `release: vX.Y.Z` 커밋 및 푸시)를 정의하고 있으며, `FamilyTime`에서는 기준 브랜치 `master`에 맞춰 `release-familytime` 스킬로 이식할 수 있다.
