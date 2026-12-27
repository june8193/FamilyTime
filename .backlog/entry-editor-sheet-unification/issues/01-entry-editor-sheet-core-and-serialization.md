# 01 — Entry·Active Timer 통합 편집 시트 코어 및 단일 직렬화 경로 구축

**Spec:** [spec.md](../spec.md)

**What to build:** `Entry` 생성/수정 및 `Active Timer` 보정 시트가 공유하는 초안 수명주기, `effectiveTimes` 단일 초 단위 보존 직렬화, 접근성 폼 검증, 제한 규칙 확인, 오류/제출 중 처리, `BottomSheetDialog` 프레임 배선을 하나의 깊은 코어 모듈로 구현하고 테스트로 검증한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 통합 편집 시트 코어가 초안·검증·오류/제출 중 상태·`effectiveTimes` 시간 직렬화·제한 규칙 확인 흐름을 한 곳에서 제공한다.
- [ ] 기존 시각적 레이아웃·버튼 라벨·접근성 속성이 변경되지 않는다.
- [ ] 사전 합의된 테스트 심(`Frontend Entry Sheet Integration Seam`)에서 공통 제출·초 단위 보존·오류·잠금 동작이 검증된다.
