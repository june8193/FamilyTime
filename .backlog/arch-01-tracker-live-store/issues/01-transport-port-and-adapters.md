# 01 — 전송 포트, HTTP/SSE·인메모리 어댑터 및 토스트 컨트롤러 도입

**Spec:** [spec.md](../spec.md)

**What to build:** 도메인 연산 기반의 `Tracker` 전송 포트 심, 프로덕션용 HTTP + SSE 어댑터(실제 HTTP 에러 전파), 테스트용 인메모리 어댑터, 그리고 데이터 동기화에서 분리된 독립 토스트 컨트롤러 모듈을 기존 UI 동작을 깨뜨리지 않는 상태로 추가합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `Subject`, `Tracker`, `Entry`, `Active Timer`, `EntryFieldPreset`, 일과 규칙, `Notice`, 실시간 구독을 포함하는 도메인 수준 전송 포트 인터페이스가 정의되어 있다.
- [ ] 프로덕션 HTTP + SSE 어댑터가 `credentials: 'include'`와 에러 메시지 파싱을 일관되게 처리하며 `!res.ok` 응답을 빈 배열로 삼키지 않고 오류를 전파한다.
- [ ] 테스트용 인메모리 어댑터가 `Tracker` 상태 조회·변경, 충돌/실패 주입, SSE 푸시 시뮬레이션을 지원하며 자체 테스트로 검증된다.
- [ ] 토스트 상태와 되돌리기 타이머(일시정지/재개 포함)를 관리하는 독립 토스트 컨트롤러 모듈이 구현되고 동작이 검증된다.
