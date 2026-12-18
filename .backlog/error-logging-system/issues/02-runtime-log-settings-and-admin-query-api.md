# 02 — 런타임 로그 설정 영속화 및 System Admin 로그 조회·요약·확인 API

**Spec:** [spec.md](../spec.md)

**What to build:** `System Admin`이 서버 재시작 없이 로그 보관 경로(절대 경로 자유 입력)와 최대 보관 일수를 조회·변경하고, JSONL 로그 파일을 역순 필터·검색하며, 미확인 오류 건수를 확인·초기화할 수 있는 백엔드 API와 로컬 JSON 설정 영속화 계층을 구축합니다.

**Blocked by:** 01-structured-logging-and-request-tracing

**Status:** ready-for-agent

- [ ] 런타임 로그 설정(`log_dir`, `retention_days`, `last_acknowledged_at`)이 DB에 의존하지 않는 로컬 JSON 설정 파일에 영속화되며, 서버 재기동 시 `.env` 기본값보다 저장된 설정을 우선 복원한다.
- [ ] `System Admin` 전용 로그 설정 조회·변경 API가 절대 경로 자유 입력과 보관 일수(1 이상 정수)를 검증하고, 대상 경로에 실제 쓰기 테스트를 통과한 뒤 서버 재시작 없이 활성 파일 핸들러를 즉시 전환하며 설정 변경 `INFO` 이벤트를 기록한다.
- [ ] 변경된 경로에 쓰기가 불가능하면 명확한 오류를 반환해 기존 유효 설정을 유지하고, 런타임 중 기존 경로가 쓰기 불가 상태가 되면 기본 로컬 경로로 폴백 상태 플래그와 함께 복구한다.
- [ ] `System Admin` 전용 로그 조회 API가 현재 활성 및 로테이션된 JSONL 파일에서 레벨(`ERROR`/`WARNING`/`INFO`), 소스(`backend`/`frontend`/`ops`), 날짜, `request_id`, 키워드 필터링 및 페이지네이션(최신순)을 지원한다.
- [ ] `System Admin` 전용 오류 요약 API가 `last_acknowledged_at` 이후 발생한 미확인 `ERROR` 건수를 반환하고, 확인(`ack`) API 호출 시 기준 시각을 갱신해 미확인 건수를 0으로 초기화한다.
- [ ] 비관리자 `Member` 또는 미인증 요청이 위 Admin 로그/설정 API에 접근하면 401/403으로 차단되며, 사전 합의된 백엔드 HTTP 테스트 심에서 검증된다.
