# 01 — 얕은 재수출·극소 헬퍼 모듈 흡수 및 제거

**Spec:** [spec.md](../spec.md)

**What to build:** 단순 재수출만 하는 루틴 필터 pass-through 모듈과 단일 배열 필터만 담은 운동 루틴 극소 헬퍼 모듈을 각각의 소유 모듈로 흡수·제거하고 모든 호출자의 import 경로를 정리한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 두 개의 얕은 모듈이 저장소에서 제거되고 모든 호출자가 소유 모듈에서 직접 import한다.
- [ ] 기존 동작 변화 없이 프론트엔드 타입체크, 린트, 전체 테스트 및 빌드가 통과한다.
