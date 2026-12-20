# 04 — System Admin 전용 서버·PM2 로그 조회 MCP 툴

**Spec:** [spec.md](../spec.md)

**What to build:** `System Admin` 권한을 가진 Member의 API Key로만 호출 가능한 서버 로그 조회 MCP 툴 3종(`query_system_logs`, `get_system_log_summary`, `read_pm2_logs`)을 구현해 구조화 로그와 PM2 프로세스 로그를 안전하게 조회할 수 있게 한다.

**Blocked by:** 02-mcp-streamable-http-endpoint-and-tracker-discovery

**Status:** ready-for-agent

- [ ] `query_system_logs` MCP 툴이 기존 구조화 로그 조회 로직을 공유해 `level`, `source`, `date`, `request_id`, 키워드(`q`), `limit`, `offset` 필터로 역시간순 로그를 반환한다.
- [ ] `get_system_log_summary` MCP 툴이 미확인 에러 건수, 마지막 확인 시각, 로깅 fallback 상태를 반환한다.
- [ ] `read_pm2_logs` MCP 툴이 허용된 대상(`out` → `pm2-out.log`, `err` → `pm2-err.log`)의 최근 N줄을 tail 조회하며, 최대 줄 수 상한을 강제하고 화이트리스트 외 경로·파일 접근을 차단하며, 파일 미존재 시 에러 크래시 없이 빈 결과와 상태 정보를 반환한다.
- [ ] 위 3개 툴 모두 `is_system_admin=True`인 활성 Member의 API Key로만 호출 가능하며, 일반 Member 키(또는 관리자 권한이 회수된 Member 키)로 호출 시 권한 오류를 반환한다.
- [ ] 백엔드 통합 심에서 관리자 조회 성공, 비관리자 차단, PM2 tail 줄 수 상한·미존재 파일·잘못된 대상 차단이 E2E로 검증된다.
