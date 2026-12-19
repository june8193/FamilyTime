# 01 — 마지막 선택 트래커 기억 및 폴백 처리

**Spec:** [spec.md](../spec.md)

**What to build:** 기기별 `localStorage`에 `Member`별 마지막 선택 `Tracker` ID(`familytime:last-tracker:${memberId}`)를 저장하고, 앱 진입 시 해당 `Tracker`가 접근 가능한 목록에 있으면 즉시 복원합니다. 수동 선택 및 새 `Tracker` 생성 시 저장값을 갱신하고, 로그아웃 시에는 키를 유지해 `Member`별 격리 및 재로그인 복원을 보장하며, 저장된 `Tracker`가 삭제되었거나 접근 권한이 회수된 경우 별도 토스트 없이 조용히 첫 번째 접근 가능한 `Tracker`(없으면 빈 상태)로 폴백하고 저장 상태를 정리합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `localStorage`에 현재 `Member`의 유효한 `Tracker` ID가 저장되어 있으면, 앱 진입 시 첫 번째 `Tracker` 대신 저장된 `Tracker`가 자동 선택되어 로드된다(`Owner`/`Editor`/`Viewer` 역할 무관).
- [ ] `Member`가 다른 `Tracker`를 선택하면 `familytime:last-tracker:${memberId}`에 새 `Tracker` ID가 저장되며, 앱을 다시 마운트할 때 해당 `Tracker`가 복원된다.
- [ ] `Member`가 새 `Tracker`를 생성해 자동 전환되면 `familytime:last-tracker:${memberId}`가 새 `Tracker` ID로 갱신된다.
- [ ] 로그아웃 후 같은 `Member`로 다시 로그인하면 이전에 선택한 `Tracker`가 유지되어 복원되고, 다른 `Member`로 로그인하면 서로 다른 키로 격리되어 영향을 주지 않는다.
- [ ] 저장된 `Tracker` ID가 삭제되었거나 접근 권한이 회수되어 목록에 없거나 손상된 값인 경우, 별도 토스트 없이 조용히 첫 번째 접근 가능한 `Tracker`로 폴백하고 저장값을 유효한 `Tracker` ID로 갱신한다(접근 가능한 `Tracker`가 없으면 키를 제거한다).
- [ ] `localStorage` 읽기/쓰기/삭제가 예외를 던지는 환경에서도 오류 없이 기본 `Tracker` 선택 동작이 정상 수행된다.
- [ ] `Frontend App/TrackerShell boundary` 통합 테스트가 TDD로 추가되어 기존 테스트와 함께 모두 통과한다.
