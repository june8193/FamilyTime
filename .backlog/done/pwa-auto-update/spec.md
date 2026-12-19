# Spec: 모바일 PWA 자동·수동 업데이트

## Problem Statement (문제 정의)

운영 환경에서 FastAPI가 SPA 진입점 HTML(`index.html`)을 `Cache-Control` 헤더 없이 서빙해 모바일 PWA(iOS Safari Standalone PWA / Android Chrome)가 구버전 HTML을 임의로 캐시합니다. 또한 백그라운드에 메모리가 유지되는 SPA 특성 및 브라우저 새로고침 버튼이 없는 standalone 모드 특성 때문에, 새 버전 배포 후 `Member`(가족 구성원)가 앱을 2~3회 강제 종료·재실행해야 새 버전이 반영되는 불편을 겪고 있습니다.

## Solution (해결 방안)

ADR 0002의 경량 PWA 원칙(Service Worker 미도입)을 유지하면서 다음 세 가지를 결합해 해결합니다.

1. SPA 정적 응답의 HTTP 캐시 헤더를 파일 유형별로 정비해 구버전 HTML 고착을 원천 차단합니다.
2. 빌드 시 버전 번호(`version`)와 고유 빌드 식별자(`buildId`)를 담은 정적 매니페스트(`version.json`)를 생성해 정식 릴리즈와 핫픽스 재배포를 모두 식별합니다.
3. 앱 복귀 및 실시간 연결(SSE) 재연결 시 새 배포를 감지해 안전하게 자동 새로고침하거나 상단 배너·앱 설정 UI를 통해 수동 업데이트를 제공합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want the app to automatically load the latest deployed version when I return to the mobile PWA without actively editing a form or modal, so that I never have to force-quit and reopen the app multiple times.
2. As a `Member`, I want an active `Active Timer` (saved on the server) not to block automatic updates on app resume, so that long-running timers such as sleep tracking do not keep the app stuck on an old version.
3. As a `Member`, I want the app to defer automatic reload and show a non-intrusive top update banner when I am currently typing in a form, have a modal open, or am actively using the app during a server restart (SSE reconnect), so that my in-progress input is never lost.
4. As a `Member`, I want hotfix redeployments that keep the same semantic version number to be detected just like new version releases, so that urgent fixes reach my mobile PWA promptly.
5. As a `Member`, I want to manually check for updates and trigger an immediate update from `앱 설정 > 앱 정보`, and see a subtle notification dot on the settings navigation tab when an update is pending even after dismissing the banner, so that I always have full manual control in standalone PWA mode.
6. As a `Member`, I want the app to guard against infinite reload loops if a reload fails to fetch the new build, so that the app remains usable and falls back to a manual update banner.

## Implementation Decisions (구현 결정사항)

- **HTTP 캐시 정책**: FastAPI SPA 정적 서빙에서 `index.html`, `version.json`, `manifest.webmanifest`는 `Cache-Control: no-cache`로 응답해 매 요청마다 최신 여부를 재검증하고, 해시가 포함된 정적 자산(`/assets/*`)은 `Cache-Control: public, max-age=31536000, immutable`로 장기 캐시를 유지합니다. `/api/*` 및 `/auth/*` 미존재 경로 404 보호는 그대로 유지합니다.
- **빌드 버전 매니페스트 계약 (프로토타입 확정 스키마)**:
  ```json
  { "version": "1.6.2", "buildId": "<unique-build-id>" }
  ```
  프론트엔드 빌드 파이프라인이 `version`과 빌드마다 달라지는 고유 `buildId`를 함께 생성해 번들 메타데이터(`appMetadata`)와 빌드 산출물 루트 `version.json`에 동일 값으로 제공합니다(개발 서버에서도 동일 계약 응답). `buildId` 또는 `version` 불일치 시 새 배포로 판정하며, `version` 동일 + `buildId` 상이 시 "최신 빌드", `version` 상이 시 "새 버전(vX.Y.Z)"으로 표시합니다.
- **감지 트리거 (주기적 폴링 없음)**:
  - 앱 복귀(`visibilitychange` → `visible`, `pageshow`, `online`) 및 실시간 연결(SSE `EventSource`의 2회차 이후 `open`, 즉 재연결) 시에만 `/version.json`을 `cache: 'no-store'`로 조회합니다.
  - 동시 중복 조회는 단일 in-flight 요청으로 병합(또는 디바운스)하고, 자동 감지 시 네트워크 오류는 조용히 무시합니다(수동 확인 시에만 실패 안내 표시).
- **자동 업데이트 vs 배너 분기 규칙**:
  - **작업 중(busy) 판정**: 열려 있는 모달/다이얼로그(`<dialog open>` 또는 `[role="dialog"]`)가 존재하거나, 포커스된 편집 요소(`<input>`, `<textarea>`, `<select>`, `contenteditable`)에서 작성 중일 때만 작업 중으로 간주합니다. 서버에 영속화되는 `Active Timer` 실행 여부는 작업 중으로 보지 않습니다.
  - **앱 복귀 감지 시**: 작업 중이 아니고 무한 리로드 쿨다운에 걸리지 않았으면 즉시 새로고침(`window.location.reload()`)을 실행합니다. 작업 중이면 상단 업데이트 배너를 표시합니다.
  - **SSE 재연결 감지 시**: `Member`가 앱을 사용 중이므로 자동 새로고침하지 않고 상단 업데이트 배너를 표시합니다.
  - **무한 리로드 방지 불변식**: 자동 새로고침 직전 `sessionStorage`에 대상 `buildId`와 시도 시각을 기록하고, 동일 `buildId`에 대해 쿨다운 윈도우(예: 60초) 내 자동 리로드는 1회로 제한합니다. 재진입 시 여전히 구 `buildId`라면 자동 리로드를 중단하고 수동 배너로 폴백합니다.
- **수동 업데이트 및 알림 점 UI (프로토타입 확정 UX)**:
  - 상단 업데이트 배너: "새 버전(vX.Y.Z)이 준비되었습니다." 또는 "최신 빌드가 준비되었습니다." + `지금 업데이트` / `나중에` 버튼. `나중에` 클릭 시 배너만 숨기며 감지 상태와 알림 점은 유지합니다.
  - `앱 설정 > 앱 정보`의 `버전 정보` 카드: 현재 상태 배지(`최신 버전` / `vX.Y.Z 가능` / `최신 빌드 있음` / `확인 중...`), `업데이트 확인` 버튼, 새 버전 감지 시 `지금 업데이트` 버튼 및 안내 문구를 제공합니다.
  - 하단 모바일 네비게이션 및 데스크톱 사이드바의 `설정` 탭과 `앱 설정` 내 `앱 정보` 서브탭에 새 버전 감지 알림 점을 표시합니다.
- **ADR 준수**: ADR 0002(단일 포트 FastAPI 서빙, 경량 PWA — Service Worker 미도입, SSE + 포그라운드 재동기화)와 완전 정합합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 HTTP 응답 계약, 빌드 메타데이터 계약, `Member` 관점의 UI 상태 전환 및 브라우저 이벤트 동작을 검증합니다.
- **핵심 모듈 및 테스트 심(Pre-agreed Seams)**:
  - **백엔드 FastAPI SPA HTTP 심 (`TestClient` 기반 SPA 정적 서빙 계약)**: Catches `index.html`·`version.json`·`manifest.webmanifest`의 `no-cache` 누락, `/assets/*`의 `immutable` 장기 캐시 누락, `/api`·`/auth` 404 보호 회귀 / Misses 실제 Tailscale Funnel 및 모바일 OS 브라우저의 물리적 HTTP 디스크 캐시 동작.
  - **프론트엔드 빌드/메타데이터 계약 심 (`appMetadata` 플러그인 및 `version.json` 생성기)**: Catches `version` + `buildId` 스키마 불일치, 번들 메타데이터와 `version.json` 간 `buildId` 불일치, 재빌드 시 `buildId` 미갱신 회귀 / Misses 프로덕션 CI(`pnpm build`) 산출물 디스크 패키징 단계의 환경 이슈.
  - **프론트엔드 앱 업데이트 통합 심 (업데이트 컨트롤러 + `TrackerShell` / `AppSettingsView` / `NavigationChrome` 렌더링 및 브라우저·SSE 이벤트 시뮬레이션)**: Catches 앱 복귀·SSE 재연결 감지 누락, 작업 중(모달/입력) 오작동 자동 리로드, `Active Timer` 활성 시 과도한 업데이트 보류, 무한 리로드 루프, 배너 닫기 후 설정 알림 점·수동 버튼 상태 불일치 / Misses 실제 iOS Safari Standalone PWA의 OS 백그라운드 메모리 해제 타이밍 및 네이티브 리로드 화면 전환.
- **참고할 기존 테스트 패턴(Prior art)**: FastAPI SPA 정적 서빙 테스트(`TestClient` + 임시 `dist` 디렉터리), `appMetadata` 파서/가상 모듈 테스트, `TrackerLiveStore` 및 `AppSettingsView`/`NavigationChrome` 컴포넌트 통합 테스트.

## Out of Scope (범위 제외 사항)

- Service Worker(`vite-plugin-pwa` / Workbox) 도입 및 오프라인 캐싱.
- Web Push 알림 기반 배포 푸시.
- 주기적 백그라운드 타이머 폴링(예: 5분 간격 `setInterval`).
- 강제 업데이트 차단 모달(사용 불가 잠금).

## Further Notes (기타 참고사항)

- iOS Safari Standalone PWA와 Android Chrome, 주요 데스크톱 브라우저 지원 정책(`GEMINI.md`)을 준수하며, 모든 브라우저 API는 Baseline Widely Available 표준(`visibilitychange`, `pageshow`, `online`, `EventSource`, `sessionStorage`, `fetch`)만 사용합니다.
