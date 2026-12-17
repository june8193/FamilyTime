# 02 — 상태 보존 탭(`tabpanel` · 방향키 · `hidden`) 및 터치/키보드 친화적 통계 차트

**Spec:** [spec.md](../spec.md)

**What to build:** `타임라인` / `통계` 탭에 `role="tabpanel"`·`aria-labelledby`·`ArrowLeft`/`ArrowRight`/`Home`/`End` 로빙 포커스·고대비 안전 밑줄 인디케이터를 구현하고, 비활성 패널을 언마운트 대신 `hidden="until-found"`(`beforematch` 이벤트 동기화 포함)로 유지해 탭 전환 시 통계 조회 기간과 데이터를 보존하며, 24시간 일과 블록과 누적 막대 차트의 마우스 전용 `title` 의존을 제거해 터치·키보드·스크린리더에서도 세부 수치를 읽고 조작할 수 있도록 개선합니다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] `타임라인` 및 `통계` 탭이 `role="tabpanel"` + `aria-labelledby`와 연결되며, `ArrowLeft`/`ArrowRight`/`Home`/`End` 키로 포커스 이동 및 탭 전환(selection follows focus)과 로빙 `tabIndex`가 동작한다.
- [ ] 활성 탭 표시가 배경색 단독 구분이 아닌 `[aria-selected="true"]` 기반 `::after` `border-block-end` 밑줄 인디케이터를 포함해 고대비(Forced Colors) 모드에서도 구분된다.
- [ ] 비활성 `tabpanel`이 언마운트되지 않고 `hidden="until-found"`(브라우저 내 검색 `beforematch` 시 활성 탭 자동 전환 포함)로 숨겨지며, 패널 여백·배경은 내부 래퍼에 적용되어 탭 왕복 시 선택한 통계 기간(`14일`/`30일`/`< >`)이 유지되고 중복 통계 API 요청이 발생하지 않는다.
- [ ] 일별 수면 추이(밤잠/낮잠 시간) 및 기저귀 추이 막대 차트가 `title` 속성에만 의존하지 않고 가시적 또는 접근 가능한 수치 요약으로 밤잠·낮잠·소변/대변/혼합 내역을 제공한다.
- [ ] 24시간 일과 블록 스트립이 마우스 호버 `title` 없이도 키보드·터치·스크린리더로 각 블록의 활동명·시간대 정보를 확인할 수 있도록 개선된다.
- [ ] 프론트엔드 전체 통합 테스트(Vitest + RTL), 타입체크(`tsc -b --noEmit`), 린터(`oxlint`)가 모두 통과한다.
