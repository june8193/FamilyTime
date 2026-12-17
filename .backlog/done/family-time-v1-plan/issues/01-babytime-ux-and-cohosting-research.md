# Babytime UX 패턴 및 AssetManager 공존 제약 조사

Type: research
Label: wayfinder:research
Status: resolved
Blocked by: none

## Question

Babytime 앱의 핵심 기록 카테고리(시간 구간형 vs 시점형), 원탭/타이머 UX, 하루 일과 타임라인·통계 패턴과, 맥북 서버에서 구동 중인 로컬 `AssetManager` 저장소의 포트·PM2·GitHub Actions 러너·DB 백업·릴리즈 스킬 구조를 조사하여 후속 의사결정 티켓들의 근거 사실을 정리한다.

## Answer

상세 조사 보고서: [01-babytime-ux-and-cohosting-research-report.md](../assets/01-babytime-ux-and-cohosting-research-report.md)

### 핵심 요약 및 의사결정 시사점

1. **Babytime 기록·UX·통계 패턴**:
   - **이원화된 기록 모델**: 시간 구간형(수면·모유수유·유축 등 타이머/시작~종료 병행)과 시점형(분유 ml·이유식·배변·체온·투약·메모 등 발생 시각+속성)으로 명확히 구분된다.
   - **상단 경과 시간 & 진행 중 타이머 배너**: 마지막 수유/수면 후 경과 시간과 현재 진행 중 타이머를 최상단에 상시 노출하고, 큰 아이콘 원탭 + 직전 값 프리필로 한 손 입력 마찰을 줄인다.
   - **타임라인 및 통계**: 일간 크로놀로지 리스트(총 수유량·총 수면시간·배변 횟수 합계)와 24시간 일과 블록 차트, 평균 입면 시각·수유 간격 추이가 핵심이다.
2. **맥북 `AssetManager` 공존 제약 (`c:\localrepo\AssetManager` 확인)**:
   - **로컬 포트 회피**: `AssetManager`가 운영에서 백엔드 `8000`, 프론트 `5173`을 고정 점유하므로 `FamilyTime`은 별도 포트(예: 운영 단일 포트 `8100`, 개발 `8101`/`5174`)를 사용해야 한다.
   - **Tailscale 격리 및 단일 오리진 서빙**: `AssetManager`는 `tailscale serve` (`443`, 내부 전용), `FamilyTime`은 `tailscale funnel --https=8443` 외부 공개로 충돌 없이 공존하며, 운영 시 백엔드가 프론트 정적 빌드와 API/OAuth를 단일 포트(`8100`)로 통합 서빙하는 구조가 OAuth 콜백 및 세션 쿠키 처리에 유리하다.
   - **프로세스·배포·릴리즈 분리**: PM2 앱(`family-time-prod`)과 저장소 전용 self-hosted runner(`family-time-gh-runner`)를 분리하고, `AssetManager`의 `main` 대신 `master` 브랜치를 기준으로 `.github/workflows/deploy.yml`과 `release-familytime` 스킬을 구성한다.
