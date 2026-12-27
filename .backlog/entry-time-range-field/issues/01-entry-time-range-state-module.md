# 01 — Entry 시각 쌍 보정 상태·안내 문구 모듈 구축

**Spec:** [spec.md](../spec.md)

**What to build:** 시작·종료 시각 쌍의 상대 증감, "지금" 설정, 현재 시각 클램핑, 역전 방지(`endedAt >= startedAt`), 액션 클럭 갱신 및 연계 안내 문구 유지·해제 수명주기를 소유하는 깊은 시각 보정 모듈을 구현하고 단위/통합 테스트로 불변식을 검증한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 상대 증감, "지금" 설정, 현재 시각 클램핑, 역전 보정(`endedAt >= startedAt`)이 단일 모듈을 통해 일관되게 처리된다.
- [ ] 시작 시각 보정으로 종료 시각이 함께 조정된 뒤 종료 시각이 외부에서 바뀌면 연계 안내 문구가 폴백/해제 규칙에 맞게 전환된다.
- [ ] 수동 직접 입력 및 `readOnly` 모드 동작이 기존과 동일하며, 사전 합의된 테스트 심(`Frontend Entry Time Adjustment Seam`)으로 핵심 불변식이 모두 통과한다.
