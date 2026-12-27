# 02 — 운동 루틴 오늘 실행 세션 모듈 심화

**Spec:** [spec.md](../spec.md)

**What to build:** 운동 루틴 오늘 실행 규칙(`goal_per_side`, 추천/반전 방향, 빠른 기록 라벨, 벤치마크 완료, `Active Timer` 보유 여부), 근육 부위 대기 활동 `localStorage` 영속화, 중복 요청 방지, 완료 접힘 스냅샷 유지 및 원탭 타이머/빠른 기록 오케스트레이션을 하나의 깊은 세션 모듈로 통합하고 테스트로 검증한다.

**Blocked by:** 01-update-glossary-workout-domain-terms

**Status:** ready-for-agent

- [ ] 운동 루틴 규칙, 부위 대기 `localStorage` 영속화, 완료 접힘 상태, 방향 반전·타이머 시작·빠른 기록 오케스트레이션이 단일 깊은 모듈 뒤에 캡슐화된다.
- [ ] 사전 합의된 테스트 심(`Frontend Workout Home Integration Seam`)에서 좌/우 목표·방향 추천·부위 대기 복원·접힘·`Viewer` 격리가 검증된다.
- [ ] 타입체크, 린트, 관련 테스트가 모두 통과한다.
