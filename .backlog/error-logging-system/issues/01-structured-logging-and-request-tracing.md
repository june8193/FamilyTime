# 01 — 백엔드 구조화 JSONL 로깅, 일별 로테이션, 요청 추적 및 PII 보호

**Spec:** [spec.md](../spec.md)

**What to build:** 백엔드 애플리케이션 기동부터 HTTP 요청 처리, 미처리 예외, 백업·마이그레이션 운영 이벤트까지를 단일 구조화 로깅 파이프라인으로 통합합니다. 운영 파일은 일별 로테이션되는 JSONL(`app.log` / `app.log.YYYY-MM-DD`)로 기록하고 로컬 개발 콘솔은 읽기 쉬운 텍스트 포맷을 사용하며, `X-Request-ID` 요청 추적, 오류·이상 징후 중심 노이즈 필터링, 엄격한 PII 보호(`member_id`만 기록), 패턴 제한 정리(prune) 및 쓰기 실패 자동 폴백을 E2E로 동작하게 만듭니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 운영 환경 파일 출력은 표준 `LogEvent` 스키마의 1줄 1 JSON(JSONL) 포맷으로 기록되고, 개발 환경 콘솔 출력은 읽기 쉬운 텍스트 포맷으로 출력된다.
- [ ] 일별 로테이션(`app.log.YYYY-MM-DD`)과 최대 보관 일수(`LOG_RETENTION_DAYS`, 기본 30일) 기준 정리가 동작하며, 정리 시 오직 `app.log.YYYY-MM-DD` 정규식 패턴에 일치하는 파일만 삭제하고 같은 디렉토리의 다른 파일은 보존한다.
- [ ] 대상 로그 경로 생성·쓰기 실패 시 앱이 중단되지 않고 기본 로컬 로그 디렉토리(`data/logs`)로 자동 폴백하며 `WARNING` 이벤트를 남긴다.
- [ ] 모든 HTTP 요청에 `X-Request-ID`를 부여(요청 헤더가 있으면 안전하게 재사용, 없으면 생성)해 응답 헤더와 모든 연관 로그에 포함한다.
- [ ] 5xx 응답·미처리 예외(`ERROR`, 스택트레이스 포함), 4xx 응답·임계치 초과 느린 요청(`WARNING`), 서버 기동/종료·Alembic 마이그레이션·일일 SQLite 백업 완료/실패(`INFO`/`ERROR`)를 기록하고, 정상 2xx 요청·정적 자산·`/api/health`는 파일에 기록하지 않는다.
- [ ] HTTP 요청 본문(`Entry` 내용 등), 쿠키, `Authorization` 헤더, OAuth 토큰/시크릿, 이메일 주소를 로그에 남기지 않으며 인증된 행위자는 `member_id`(정수)로만 기록한다.
- [ ] 사전 합의된 백엔드 HTTP·로깅 매니저 테스트 심(`FastAPI TestClient` + `tmp_path` 격리 디렉토리)에서 위 동작과 PII 비노출이 검증된다.
