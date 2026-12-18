# 04 — PWA ErrorBoundary, 전역 오류 수집 및 오프라인 큐 전송

**Spec:** [spec.md](../spec.md)

**What to build:** 프론트엔드(React PWA)에 치명적 렌더링 크래시 복구 화면(`ErrorBoundary`), 전역 JS/Promise 예외 및 예상치 못한 API/네트워크 실패 자동 수집기, 중복 전송 throttle, 그리고 오프라인 `localStorage` 큐(최대 20건) 및 온라인 복귀 자동 전송 파이프라인을 구축합니다.

**Blocked by:** 03-client-error-ingestion-api

**Status:** ready-for-agent

- [ ] `ErrorBoundary`가 렌더링 중 치명적 오류를 포착해 사용자 친화적인 복구 화면(새로고침 버튼 및 짧은 `error_id` 표시)을 렌더링하고 `POST /api/client-errors`로 오류를 전송한다.
- [ ] `window.error`, `unhandledrejection`, 그리고 API 5xx 응답(응답 헤더 `X-Request-ID` 포함) 및 네트워크 단절 실패를 자동 수집하며, 동일 오류의 반복 폭주를 막는 클라이언트 측 throttle이 동작한다.
- [ ] `/api/client-errors` 자체 호출 실패 시 무한 재귀 로깅을 일으키지 않는다.
- [ ] 오프라인 상태이거나 전송 실패 시 오류 페이로드를 `localStorage`에 최대 20건(FIFO) 보관하고, `online` 이벤트 또는 앱 재진입 시 서버로 자동 플러시한 뒤 성공 항목을 큐에서 제거한다.
- [ ] 전송 시 `fetch(..., { keepalive: true })`를 기본 사용하고 페이지 이탈 시 `navigator.sendBeacon` 지원 여부를 기능 감지해 보조 활용하며, 사전 합의된 프론트엔드 `App` 통합 테스트 심에서 크래시·수집·throttle·오프라인 큐 플러시가 검증된다.
