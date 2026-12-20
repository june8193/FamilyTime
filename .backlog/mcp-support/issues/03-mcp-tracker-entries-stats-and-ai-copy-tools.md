# 03 — 트래커 기록·타이머·통계·AI Copy MCP 읽기 툴

**Spec:** [spec.md](../spec.md)

**What to build:** 4개 카테고리(`diet`, `workout`, `babycare`, `general`) 공통으로 기간별 기록, 진행 중 타이머, 카테고리별 통계, AI Copy 마크다운을 조회하는 읽기 전용 MCP 툴 4종(`list_entries`, `list_active_timers`, `get_tracker_stats`, `get_tracker_ai_copy`)을 제공한다.

**Blocked by:** 02-mcp-streamable-http-endpoint-and-tracker-discovery

**Status:** ready-for-agent

- [ ] `list_entries` MCP 툴이 4개 카테고리(`diet`, `workout`, `babycare`, `general`) 공통으로 기간(`start_date`, `end_date`), 활동 유형 필터, 페이지네이션을 지원해 삭제되지 않은 `Entry` 목록을 반환한다.
- [ ] `list_active_timers` MCP 툴이 지정한 트래커의 현재 진행 중 타이머(`Active Timer`) 목록을 반환한다.
- [ ] `get_tracker_stats` MCP 툴이 기존 REST 통계 계산 로직을 공유해 카테고리별 집계 통계를 반환한다(기간·타임존 파라미터 지원).
- [ ] `get_tracker_ai_copy` MCP 툴이 기존 AI Copy 마크다운 생성 로직을 공유해 프리셋 또는 지정 기간의 구조화 마크다운을 반환한다.
- [ ] 모든 4개 툴이 트래커 접근 권한(`Owner`/`Editor`/`Viewer`)을 검증해 비공개 트래커 조회를 차단하고, 잘못된 날짜·타임존 등 입력 오류 시 명확한 오류를 반환한다.
- [ ] 백엔드 통합 심에서 4개 카테고리(특히 `diet`, `workout`) 및 권한 차단 케이스가 E2E로 검증된다.
