# 01 — Warm Paper 테마 시맨틱 토큰 통합 · 단색 라인 SVG 활동 아이콘 · 한국어 역할 레이블 정리

**Spec:** [spec.md](../spec.md)

**What to build:** 앱 전역(초기 테마 메타 스크립트, 로그인/403 화면, 메인 셸, 카드, 입력 폼, 라디오 칩, 바텀시트/모달 다이얼로그, 토스트)의 색상·타이포그래피 체계를 Warm Paper 라이트·다크 시맨틱 토큰(`--ft-*`)으로 일원화해 다크모드에서 흰색 카드가 남는 문제를 해결하고, 사전 정의 9종 및 커스텀 `Activity Type` 아이콘을 이모지 대신 `1.75px` 단색 라인 SVG 세트로 교체하며, 화면에 노출되던 영문 개발자 용어 배지(`Subject > Tracker`, `System Admin`, `Owner`, `Editor`, `Viewer`)를 자연스러운 한국어 레이블로 정리합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Warm Paper 라이트(`#FAF8F5` 캔버스, `#C25E3E` 테라코타 포인트, `#2E6F5E` 세이지 타이머)·다크(`#171615` 캔버스, `#E07A58` 포인트, `#4A9680` 타이머) 시맨틱 토큰과 `light-dark()` / `@supports not` 폴백, HTML 초기 `theme-color` 메타 색상이 일관되게 적용된다.
- [ ] 바텀시트, 모달 다이얼로그, 라디오 칩, 입력 시트, 타임라인, 요약/통계 카드, 화이트리스트 패널 등 모든 컴포넌트에서 하드코딩된 밝은 전용 배경/테두리(`bg-white`, `stone-*`, `slate-*`, `blue-*`)가 제거되고 시맨틱 토큰 및 `tabular-nums` 숫자 타이포그래피로 통일된다.
- [ ] 기본 9종(`sleep`, `breastfeeding`, `formula`, `baby_food`, `diaper`, `medication`, `hospital`, `bath`, `memo`)과 커스텀 `Activity Type` 폴백 아이콘이 모두 `stroke="currentColor"` 기반 `1.75px` 단색 라인 SVG로 렌더링되며 이모지가 노출되지 않는다.
- [ ] 사용자 노출 UI의 영문 개발자 배지·헤더(`Subject > Tracker`, `System Admin`, `Owner`, `Editor`, `Viewer`)가 자연스러운 한국어(`아이 · 트래커` 또는 `대상자 · 트래커`, `시스템 관리자`, `소유자`, `편집 가능`, `읽기 전용`)로 표시되며(단, 로컬 Dev 로그인 페르소나 버튼이나 API 요청 페이로드의 `'Owner' | 'Editor' | 'Viewer'` 값은 기존 계약을 깨지 않음), 전체 프론트엔드 테스트·타입체크·린트·빌드가 통과한다.
