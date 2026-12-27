# 02 — Entry 필드 계층의 통합 시각 보정 모듈 연동 및 중복 정리

**Spec:** [spec.md](../spec.md)

**What to build:** `Entry` 필드 계층이 01에서 구축한 통합 시각 쌍 보정 모듈을 사용하도록 전환하고, 기존 시작·종료 시각 입력 모듈에 중복 남아 있던 수동 이전 prop 비교 및 상태 동기화 껍데기를 제거한다.

**Blocked by:** 01-entry-time-range-state-module

**Status:** ready-for-agent

- [ ] `Entry` 필드 계층이 단일 시각 쌍 보정 모듈을 통해 시작·종료 시각과 연계 안내 상태를 관리하며 중복 중계 배선이 제거된다.
- [ ] 기존 버튼 라벨, `aria-label`, `aria-describedby`, `readOnly` 격리 및 시각적 레이아웃이 변경 없이 유지된다.
- [ ] 타입체크, 린트, 전체 프론트엔드 테스트 스위트가 모두 통과한다.
