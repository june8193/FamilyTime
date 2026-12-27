# 01 — 토스트 폴리필 로드 재시도·모달 중 큐잉·포커스 복원

**Spec:** [spec.md](../spec.md)

**What to build:** 네이티브 Popover 미지원 환경에서 폴리필 동적 로드 완료 후 대기 중인 토스트를 재표시하고, 모달 `<dialog>`가 열려 있는 동안 발생한 토스트를 타이머 보류 상태로 큐잉했다가 모달 종료 후 표시하며, 토스트 수동 닫기 시 다음 토스트 또는 이전 포커스 요소로 포커스를 복원한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Popover 미지원 환경에서 `@oddbird/popover-polyfill` 동적 `import()` 완료 시 활성 토스트가 있으면 `showPopover()`를 재호출해 첫 토스트 누락을 방지한다.
- [ ] `NativeDialog` 오픈 상태를 구독해 모달이 열려 있는 동안 발생한 토스트(상태/오류/실행취소)는 타이머를 시작하지 않고 큐에 보류하며, 모든 모달이 닫히면 즉시 플러시하고 자동 해제 타이머를 시작한다.
- [ ] 토스트 내부 버튼에 포커스가 있는 상태에서 수동으로 닫으면 남아 있는 다음 토스트 버튼 또는 토스트 진입 직전의 포커스 요소(DOM 연결 시)로 포커스가 복원된다.
- [ ] 사전 합의된 테스트 심(`Toast Popover & Modal Queue Seam`) 및 전체 프론트엔드 타입체크·린트·테스트(`--maxWorkers=4`)·빌드가 통과한다.
