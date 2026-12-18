# 03 — 프론트엔드(PWA) 클라이언트 오류 수집 백엔드 API

**Spec:** [spec.md](../spec.md)

**What to build:** 모바일 PWA 및 브라우저에서 발생한 클라이언트 오류를 `POST /api/client-errors`로 수신해 검증·정규화·PII 스크러빙 후 백엔드·운영 로그와 동일한 JSONL 스트림(`source="frontend"`)에 통합 기록하는 엔드포인트를 구축합니다.

**Blocked by:** 01-structured-logging-and-request-tracing

**Status:** ready-for-agent

- [ ] `POST /api/client-errors`가 `error_id`, `message`, `error_type`, `traceback`, `request_id`, `client_meta`(`url`, `app_version`, `platform`, `is_standalone_pwa`, `online`) 등을 수신해 `source="frontend"`, `level="ERROR"` JSONL 이벤트로 기록한다.
- [ ] 로그인 세션이 있는 경우 서버 세션에서 `member_id`를 자동 추출해 기록하고, 미로그인 상태에서도 앱 크래시·로그인 화면 오류 수집이 가능하도록 `member_id=null`로 허용한다.
- [ ] 페이로드 크기 상한(단건 및 필드별 최대 길이 절단)과 IP 기반 레이트 리밋(초과 시 429)이 적용되어 로그 파일 폭주나 악의적 스팸을 방지한다.
- [ ] 수신된 메시지·스택트레이스·URL 내 민감정보(쿠키, 토큰, 이메일 등)를 서버 측에서 추가 스크러빙한 뒤 기록한다.
- [ ] 사전 합의된 백엔드 HTTP·로그 파이프라인 테스트 심(`FastAPI TestClient` + `tmp_path`)에서 정상 수집, 크기 상한, 레이트 리밋, PII 스크러빙이 검증된다.
