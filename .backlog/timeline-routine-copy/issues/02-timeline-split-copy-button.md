# 02 — 타임라인 헤더 일과 복사 스플릿 버튼 및 원클릭 24시간 복사·모달 폴백

**Spec:** [spec.md](../spec.md)

**What to build:** 메인 기록 화면의 `타임라인` 섹션 헤더 우측에 A안 스플릿 버튼(`일과 복사` 원클릭 최근 24시간 복사 + `기간` 기간 선택 모달 열기)을 추가한다. 모든 `Category`와 모든 `Tracker Role`(`Viewer` 포함)에 노출하며, iOS Safari Standalone PWA 호환을 위해 `ClipboardItem` Promise 기반 쓰기를 우선 사용하고 실패 시 기간 선택 모달로 자동 폴백한다.

**Blocked by:** 01-category-aware-ai-copy-summary

**Status:** ready-for-agent

- [ ] `타임라인` 섹션 헤더 우측에 스플릿 버튼(`일과 복사` + `기간`)이 렌더링되며, `babycare`뿐 아니라 비-육아 `Category` `Tracker`와 `Viewer` 역할에서도 정상 노출된다.
- [ ] `일과 복사` 클릭 시 `preset=last_24h`로 일과를 조회해 클립보드에 복사하고 `최근 24시간 일과가 클립보드에 복사되었습니다.` 상태 토스트를 표시하며, 복사 진행 중에는 중복 클릭이 방지된다.
- [ ] `ClipboardItem`과 `navigator.clipboard.write`가 지원되는 환경에서는 클릭 핸들러 내에서 Promise 기반 `Blob`으로 클립보드 쓰기를 호출하고, 미지원 환경에서는 `navigator.clipboard.writeText`로 폴백한다.
- [ ] API 조회 실패 시 모달을 열지 않고 경고(alert) 토스트를 표시한다.
- [ ] API 조회는 성공했으나 클립보드 쓰기가 실패하면 기간 선택 모달을 자동으로 열어 사용자가 바로 복사할 수 있게 폴백한다.
- [ ] `기간` 버튼 클릭 시 기존 기간 선택 모달이 열리며, 모달 안내 문구가 비-육아 카테고리에도 자연스럽게("완료된 기록만 구조화된 마크다운으로 정리합니다.") 표시된다.
- [ ] `largeTextMode`와 좁은 모바일 화면에서도 스플릿 버튼이 줄바꿈 없이 깔끔하게 표시되고, `요약·통계` 탭의 기존 `AI 일과 복사` 버튼 동작에 회귀가 없다.
- [ ] 사전 합의된 `Frontend App/Tracker Page boundary` 테스트 심에서 위 시나리오가 TDD로 검증되고 기존 프론트엔드 테스트가 모두 통과한다.
