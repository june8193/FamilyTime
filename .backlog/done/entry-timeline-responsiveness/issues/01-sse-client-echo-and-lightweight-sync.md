# 01 — SSE 발신자 구분 및 경량 실시간 동기화

**Spec:** [spec.md](../spec.md)

**What to build:** 변경 요청에 탭별 고유 `X-Client-Id` 헤더를 실어 보내고 백엔드가 SSE `tracker_updated` 이벤트 페이로드에 `origin_client_id`를 포함해 브로드캐스트하도록 구현한다. 프론트엔드 스토어에서 본인 탭의 에코 이벤트는 무시(추가 조회 0회)하고, 다른 `Member` 기기에서 발생한 변경만 필수 데이터(`Entry` 목록·`Active Timer`·프리필)로 경량 동기화한다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] 백엔드의 모든 `Entry` 및 `Active Timer` 변경 엔드포인트(`POST`, `PATCH`, `DELETE`, `restore`, `start`, `stop`)가 요청의 `X-Client-Id` 헤더를 읽어 SSE `tracker_updated` 페이로드에 `origin_client_id`로 포함해 브로드캐스트한다(헤더 미전달 시 `null`).
- [ ] 프론트엔드 `TrackerTransport`가 인스턴스(탭)별 고유 `clientId`를 생성해 모든 변경 요청에 `X-Client-Id` 헤더로 전송하고, SSE 구독 콜백에 파싱된 이벤트 페이로드(`origin_client_id`, `reason`, `entry_id`)를 전달한다.
- [ ] `TrackerLiveStore`가 `origin_client_id === transport.clientId`인 `tracker_updated` 이벤트를 무시해 본인 탭에서 불필요한 추가 `GET` 재조회가 발생하지 않는다.
- [ ] 다른 `Member` 기기에서 발생한 `tracker_updated` 수신 시 8개 전체 API가 아닌 필수 슬라이스(`Entry` 목록·`Active Timer`·프리필)만 경량 갱신하고, 짧은 간격의 연속 이벤트를 병합/디바운스한다.
- [ ] 백엔드 HTTP/SSE API 테스트와 프론트엔드 라이브 스토어 테스트로 본인 에코 무시 및 타인 변경 경량 동기화를 검증한다.
