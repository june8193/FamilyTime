# 05 — 앱 설정 본인 API Key 관리 및 관리자 전체 키 관리 UI

**Spec:** [spec.md](../spec.md)

**What to build:** 앱 설정 `화면 · 계정` 탭에서 Member가 본인 API Key를 발급(1회 원문 + `mcp_config.json` 스니펫 복사)·조회·폐기할 수 있는 UI와, `System Admin` 전용 `가족 계정` 탭에서 전체 Member의 API Key를 조회·강제 폐기할 수 있는 UI를 구현한다.

**Blocked by:** 01-api-keys-model-and-management-api

**Status:** ready-for-agent

- [ ] 앱 설정 `화면 · 계정` 탭에 로그인한 모든 Member가 접근 가능한 `API 키 / MCP 연동` 섹션이 표시되어 본인 키 목록(용도명, prefix, 생성일, `last_used_at`, 상태)을 보여준다.
- [ ] Member가 용도명을 입력해 새 API Key를 발급하면 생성 직후 1회만 원문 키와 현재 서버 origin 기반 `mcp_config.json` 스니펫이 표시되고 원클릭 복사 버튼이 동작하며, 닫은 뒤에는 원문이 다시 노출되지 않는다.
- [ ] Member가 본인 API Key를 확인 절차를 거쳐 폐기할 수 있고, 폐기 즉시 UI 목록에 반영된다.
- [ ] `System Admin` 전용 `가족 계정` 탭에 전체 Member의 API Key 목록(소유 Member 정보 포함)과 강제 폐기 액션이 제공되며, 일반 Member에게는 노출되지 않는다.
- [ ] 프론트엔드 통합 심(Vitest + React Testing Library `AppSettingsView` 테스트)에서 발급·1회 원문/스니펫 복사·폐기·관리자 전체 조회 및 강제 폐기·비관리자 비노출이 검증된다.
