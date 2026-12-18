# 04 — 일과 가이드 ↔ 설정 바로가기 연동 및 접근성·엣지케이스 마감

**Spec:** [spec.md](../spec.md)

**What to build:** 메인 기록 화면의 일과 가이드 영역에서 `Owner`/`Editor`가 `Tracker` 설정의 `일과 규칙` 서브탭으로 바로 이동하는 진입 경로를 연결하고, 비활성 커스텀 `Activity Type` 참조 시 안전 폴백, 다크 모드·큰 글씨 모드·모바일 좁은 화면 반응형 및 접근성(`aria-live`, `role="tablist"`, 키보드 탐색), 그리고 설정→메인 반영 통합 흐름을 마무리합니다.

**Blocked by:** 02-routine-rule-evaluation-and-main-guide-ui, 03-tracker-settings-routine-rules-tab

**Status:** ready-for-agent

- [ ] 메인 화면 일과 가이드 영역의 규칙 설정 바로가기 버튼이 `Owner`/`Editor`에게만 노출되고(`Viewer` 숨김), 클릭 시 `Tracker` 설정의 `일과 규칙` 서브탭이 즉시 열립니다.
- [ ] 규칙이 참조하던 커스텀 `Activity Type`이 비활성화된 경우에도 메인 화면 평가와 설정 화면 렌더링이 오류 없이 안전하게 폴백·안내됩니다.
- [ ] 일과 가이드 카드·접기/펼치기 요약·빠른 기록 배지·규칙 모달이 라이트/다크 테마, 큰 글씨 모드(`largeTextMode`), 모바일 좁은 뷰포트에서 깨짐 없이 표시되고 `aria-live`/키보드 접근성 기준을 충족합니다.
- [ ] 규칙 생성/프리셋 추가 후 메인 기록 화면으로 돌아왔을 때 해당 규칙이 즉시 평가·강조되는 엔드투엔드 프론트엔드 통합 테스트가 통과합니다.
