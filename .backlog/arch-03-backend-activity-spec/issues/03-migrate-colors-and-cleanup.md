# 03 — 서브타입 색상 검증 전환 및 중복 상수·테스트 정리

**Spec:** [spec.md](../spec.md)

**What to build:** `trackers` 라우터의 `Activity Type` 조회 및 서브타입 색상 키 검증을 단일 명세 모듈로 전환(커스텀 `select` 서브타입 색상 허용 포함)하고, 여러 백엔드 파일에 남아 있는 중복 상수 테이블과 중복 HTTP 422 매트릭스 테스트를 정리합니다.

**Blocked by:** `02-migrate-entries-presets-rules`

**Status:** ready-for-agent

- [ ] `trackers` 라우터가 명세 모듈에서 도출한 서브타입 허용 키를 사용하며 커스텀 `select` `Activity Type`도 서브타입 색상 오버라이드를 허용한다.
- [ ] ORM 모델, `presets` 스키마, `trackers` 스키마에 남아 있던 중복 선택 옵션·프리셋 상수 사전이 제거된다.
- [ ] 백엔드 전체 `pytest` 스위트가 통과한다.
