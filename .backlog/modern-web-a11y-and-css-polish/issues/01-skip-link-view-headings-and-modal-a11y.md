# 01 — 스킵 링크·뷰별 단일 `<h1>`·모달 헤딩 및 위험 확인창 안전 포커스 통일

**Spec:** [spec.md](../spec.md)

**What to build:** 최상단 `본문으로 건너뛰기` 스킵 링크와 `.visually-hidden` 포커스 노출을 추가하고, 모든 주 뷰(`기록`/`요약`/`트래커 설정`/`앱 설정`)가 단일 `<h1>`을 유지하도록 정리하며, 모든 모달 `<dialog>` 제목을 `<h1>`로 통일하고 위험 확인 다이얼로그의 `취소` 버튼에 안전 `autofocus`를 일관 적용한다(입력 시트는 모바일 가상 키보드 팝업 방지 정책 유지).

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 앱 최상단(모바일 헤더·사이드바 이전)에 `<a href="#main-content" className="visually-hidden">본문으로 건너뛰기</a>`가 렌더링되고 `<main id="main-content">`로 연결되며, `.visually-hidden:where(:not(:focus-within, :active))` 규칙이 적용된다.
- [ ] `기록`, `요약`, `트래커 설정`, `앱 설정`, 빈 상태 등 모든 활성 주 뷰에서 페이지 내 `<h1>`이 정확히 1개 존재한다(시각적 타이포그래피 크기 유지).
- [ ] 모든 모달·바텀시트·확인 다이얼로그(`<dialog>`)의 제목 헤딩 레벨이 `<h1>`로 통일된다.
- [ ] 파괴적·위험 확인 다이얼로그(`Entry` 삭제 확인, `Routine Rule` 제한 확인, API 키 폐기, OAuth 연결 해제, OAuth 클라이언트 삭제 확인)의 `취소` 버튼에 `autofocus`가 일관 적용되며, 입력/수정 시트에는 입력 필드 자동 포커스를 넣지 않는다.
- [ ] 사전 합의된 테스트 심(`Navigation, Dialog A11y & CSS Contract Seam`) 및 전체 프론트엔드 타입체크·린트·테스트(`--maxWorkers=4`)·빌드가 통과한다.
