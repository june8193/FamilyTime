# 02 — 새 버전 감지(앱 복귀·SSE 재연결) 및 안전한 자동 업데이트·배너

**Spec:** [spec.md](../spec.md)

**What to build:** 앱 복귀(`visibilitychange` / `pageshow` / `online`)와 실시간 연결(SSE) 재연결 시 `/version.json`을 `cache: 'no-store'`로 조회해 새 릴리즈 또는 핫픽스 재배포(`buildId` 변경)를 감지하고, 비작업 복귀 시 안전하게 자동 새로고침하며 작업 중(모달/입력) 또는 사용 중(SSE 재연결) 감지 시 상단 업데이트 배너를 표시한다.

**Blocked by:** 01-spa-cache-headers-and-version-manifest

**Status:** ready-for-agent

- [ ] 앱 복귀(`visibilitychange` → `visible`, `pageshow`, `online`) 및 SSE 재연결(최초 연결 이후 재오픈) 시 `/version.json`을 `cache: 'no-store'`로 조회하며, 주기적 `setInterval` 폴링은 사용하지 않는다.
- [ ] 서버 `buildId`가 현재 실행 중인 `buildId`와 다르면(`version` 동일 핫픽스 포함) 업데이트 가능 상태로 전환한다.
- [ ] 앱 복귀 시 열린 모달/다이얼로그가 없고 입력 요소 작성 중이 아니면 즉시 새로고침을 실행하며, 서버 저장 `Active Timer`가 실행 중이어도 자동 업데이트를 차단하지 않는다.
- [ ] 모달이 열려 있거나 입력 중일 때 앱에 복귀하거나, 사용 중 SSE 재연결로 새 배포가 감지되면 자동 새로고침 대신 상단 업데이트 배너(`지금 업데이트` / `나중에`)를 표시한다.
- [ ] 배너 문구는 버전이 다르면 `새 버전(vX.Y.Z)이 준비되었습니다.`, 버전은 같고 `buildId`만 다르면 `최신 빌드가 준비되었습니다.`로 구분해 표시한다.
- [ ] 동일 `buildId`에 대한 자동 새로고침은 `sessionStorage` 기반 쿨다운(1회 시도)으로 무한 리로드 루프를 방지하고, 재발 시 수동 배너로 폴백한다.
- [ ] 프론트엔드 앱 업데이트 통합 테스트 심으로 감지·자동 리로드·작업 중 보류·Active Timer 허용·배너 동작·무한 리로드 방지를 검증한다.
