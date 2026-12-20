# 01 — 브라우저 탭 제목 동적 반영

**Spec:** [spec.md](../spec.md)

**What to build:** PC 브라우저에서 현재 보고 있는 트래커와 화면 상태에 따라 `document.title`이 `FamilyTime - {트래커 이름}`, `FamilyTime - 앱 설정`, 법적 고지 제목, 또는 `FamilyTime`으로 즉시 동기화되는 동작을 구현한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 트래커 화면(기록, 요약/통계, 트래커 설정)에서 활성 트래커가 선택되면 `document.title`이 `FamilyTime - {트래커 이름}`으로 표시된다.
- [ ] 트래커를 전환하거나 트래커 이름을 수정하면 `document.title`이 새 트래커 이름으로 즉시 갱신된다.
- [ ] 앱 설정 화면에서는 `FamilyTime - 앱 설정`으로 표시된다.
- [ ] 법적 고지 페이지에서는 각각 `FamilyTime - 개인정보처리방침`, `FamilyTime - 이용약관`으로 표시된다.
- [ ] 로딩 중, 비로그인, 접근 거부(403), 선택된 트래커가 없는 상태 및 로그아웃 시에는 `FamilyTime`으로 복원된다.
- [ ] Frontend `App` / `TrackerShell` 통합 심 테스트에서 위 모든 상태 전환의 `document.title`이 검증되고 통과한다.
