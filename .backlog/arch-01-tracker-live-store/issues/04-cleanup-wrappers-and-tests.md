# 04 — 얇은 HTTP 패스스루 제거 및 테스트 스위트 어댑터 전환

**Spec:** [spec.md](../spec.md)

**What to build:** 역할을 다한 얇은 HTTP 패스스루 모듈과 중복된 훅/직접 `fetch` 잔재를 삭제하고, 기존 프론트엔드 통합 테스트 스위트의 수동 URL 라우터 `fetch` 모킹과 중복 `MockEventSource` 구현을 공통 인메모리 어댑터로 전환합니다.

**Blocked by:** `03-settings-views-single-store`

**Status:** ready-for-agent

- [ ] 기존 얇은 HTTP 패스스루 모듈과 불필요해진 중복 fetch 헬퍼가 코드베이스에서 제거된다.
- [ ] 주요 `Tracker` 통합 테스트들이 수동 `globalThis.fetch` URL 분기 및 개별 `MockEventSource` 클래스 대신 공통 인메모리 어댑터를 사용한다.
- [ ] 프론트엔드 전체 테스트 스위트와 타입 체크/빌드가 모두 통과한다.
