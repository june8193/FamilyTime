# 03 — 원장 중심 테스트 정착 및 HTTP 테스트 슬림화

**Spec:** [spec.md](../spec.md)

**What to build:** 도메인 상태 머신 엣지 케이스 검증을 원장 인터페이스 테스트에 집중시키고, HTTP 라우터 테스트는 `Tracker Role` RBAC, 409 JSON 계약, SSE 프레임 발행 검증 중심으로 정리하여 중복 HTTP 셋업 부담을 줄입니다.

**Blocked by:** `02-thin-http-adapter-and-restore-fix`

**Status:** ready-for-agent

- [ ] 도메인 전이·LWW·충돌·프리필 엣지 케이스가 원장 인터페이스 테스트에 빠짐없이 커버된다.
- [ ] HTTP 라우터 테스트가 RBAC, HTTP 계약, SSE 브로드캐스트에 집중하며 불필요한 도메인 순열 중복이 정리된다.
- [ ] 백엔드 전체 `pytest` 스위트가 모두 통과한다.
