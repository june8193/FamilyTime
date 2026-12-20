# 01 — Member API Key 모델·관리 API 및 /mcp 인증 서비스

**Spec:** [spec.md](../spec.md)

**What to build:** Member별로 용도별 복수 API Key를 발급·조회·폐기할 수 있는 DB 모델과 관리 API(`/api/api-keys`, `/api/admin/api-keys`)를 구축하고, `/mcp` 전용 Bearer API Key 검증 서비스(기존 REST `/api/...`와 완전 격리)가 동작하게 한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `member_api_keys` 테이블과 Alembic 마이그레이션이 추가되고, 키 원문이 아닌 SHA-256 해시와 식별 prefix(`ft_...`), 용도명, `last_used_at`, `revoked_at`만 저장된다.
- [ ] 로그인한 Member가 `/api/api-keys`로 용도별 복수 키를 발급(응답에 1회만 원문 키 포함)·목록 조회(원문 미포함)·폐기할 수 있고, 타 Member의 키는 조회·폐기할 수 없다.
- [ ] System Admin이 `/api/admin/api-keys`로 전체 Member의 API Key 목록을 조회하고 임의의 키를 강제 폐기할 수 있으며, 비관리자 호출은 403으로 거부된다.
- [ ] `/mcp` 전용 Bearer API Key 검증 서비스가 유효한 키에서 활성 Member를 반환하고 `last_used_at`을 갱신하며, 폐기된 키·존재하지 않는 키·비활성(`is_active=false`) Member의 키는 거부한다.
- [ ] 발급된 API Key를 기존 REST `/api/...` 요청의 `Authorization: Bearer` 헤더로 전달해도 인증이 통과되지 않는다(세션 쿠키 인증과 완전 격리).
- [ ] 백엔드 통합 심(격리 SQLite + `TestClient`)에서 위 동작과 경계 케이스가 모두 검증된다.
