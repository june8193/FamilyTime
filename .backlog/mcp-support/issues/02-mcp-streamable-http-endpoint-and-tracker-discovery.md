# 02 — FastAPI /mcp Streamable HTTP 마운트 및 트래커 탐색 툴

**Spec:** [spec.md](../spec.md)

**What to build:** 기존 FastAPI 앱에 공식 Python MCP SDK 기반 Streamable HTTP 엔드포인트(`/mcp`)를 마운트하고, Bearer API Key 인증·rate-limit·요청 로깅·SPA fallback 제외를 적용한 뒤, `list_trackers`와 `get_tracker_detail` MCP 툴로 접근 가능한 트래커 구조를 탐색할 수 있게 한다.

**Blocked by:** 01-api-keys-model-and-management-api

**Status:** ready-for-agent

- [ ] 공식 Python MCP SDK를 도입해 기존 FastAPI 앱에 Streamable HTTP MCP 엔드포인트(`/mcp`)를 마운트하고, SPA fallback 라우트가 `/mcp`를 가로채지 않는다.
- [ ] `/mcp` 요청은 `Authorization: Bearer <API_KEY>` 인증을 필수로 요구하며, 인증 실패 시 401을 반환하고 IP rate-limit 및 기존 구조화 요청 로깅이 적용된다.
- [ ] `list_trackers` MCP 툴이 인증된 Member가 접근 가능한(`Owner`/`Editor`/`Viewer`) 트래커 목록(id, name, category, role, birth_date 등)만 반환하고 비공개 트래커는 제외한다.
- [ ] `get_tracker_detail` MCP 툴이 접근 가능한 트래커의 상세 정보, 활성/커스텀 `Activity Type`, 트래커 `Notice`, 루틴 규칙을 반환하며, 접근 권한 없는 트래커 ID 요청 시 권한 오류를 반환한다.
- [ ] 백엔드 통합 심(`TestClient`로 실제 Streamable HTTP MCP 요청 수행)에서 인증·rate-limit·SPA 미간섭·트래커 탐색 및 권한 격리가 검증된다.
