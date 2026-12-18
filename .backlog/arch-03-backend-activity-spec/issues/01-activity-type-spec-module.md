# 01 — 통합 Activity Type 명세 및 Tracker 조회 모듈 구축

**Spec:** [spec.md](../spec.md)

**What to build:** 사전 정의 및 커스텀 `Activity Type`의 필드 검증, 프리셋 값 검증, 선택 필터·서브타입 색상 키 도출, `Tracker` 범위 내 `Activity Type` SQL 조회를 한 곳에 모은 백엔드 명세 모듈을 구현하고 `pytest` 직접 검증을 추가합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 단일 명세 모듈이 기본·커스텀 `Activity Type`의 `Entry` `details` 검증과 정규화를 일관되게 수행한다.
- [ ] 프리셋 필드 지원 여부 및 값 검증이 `Entry` 필드 명세와 동일한 경계 규칙(`1..2000`, `30.0..45.0` 등)을 공유한다.
- [ ] 선택 필터 옵션과 서브타입 색상 허용 키(커스텀 `select` 필드 포함)가 단일 명세에서 파생된다.
- [ ] `Tracker` 범위 내 `Activity Type` 단건·다건 조회 및 비활성/타 트래커 격리가 인메모리 SQLite 테스트로 검증된다.
