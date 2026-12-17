# 02 — 앱 설정 통합 뷰(안 A · 3서브탭) 구축

**Spec:** [spec.md](../spec.md)

**What to build:** 접근성 기반 세그먼트 서브탭(`화면 · 계정`, `가족 계정`(System Admin 전용), `앱 정보`)을 갖춘 `앱 설정` 통합 뷰를 구현하여, 테마·큰 글씨·내 계정·로그아웃, 기존 가족 화이트리스트 관리 패널, 버전·릴리즈 날짜·`CHANGELOG` 아코디언·법적 고지 링크를 하나의 화면에서 이용할 수 있게 합니다.

**Blocked by:** 01-build-time-app-metadata-and-login-version

**Status:** ready-for-agent

- [ ] `앱 설정` 상단에 `role="tablist"`, `role="tab"`, `aria-selected` 및 키보드 로빙 포커스(`ArrowLeft`/`ArrowRight`/`Home`/`End`)를 지원하는 세그먼트 서브탭이 렌더링된다.
- [ ] 일반 `Member`에게는 `화면 · 계정`과 `앱 정보` 2개 탭만 표시되고, `System Admin`에게는 `화면 · 계정`, `가족 계정`, `앱 정보` 3개 탭이 표시된다.
- [ ] `화면 · 계정` 탭에서 3상태 테마(`시스템`/`라이트`/`다크`), `큰 글씨 모드` 스위치(`role="switch"`, `aria-checked`, `familytime:large-text` 저장 연동), 로그인된 `Member` 이름·이메일·역할 배지(`시스템 관리자` / `가족 구성원`), `로그아웃` 버튼이 동작한다.
- [ ] `가족 계정` 탭은 `System Admin`에게만 렌더링되며 기존 가족 화이트리스트 관리 패널(`AdminWhitelistPanel`)의 조회·추가·수정·비활성화 기능을 그대로 제공한다.
- [ ] `앱 정보` 탭은 현재 버전(`vX.Y.Z`)과 릴리즈 날짜, 최신 버전이 기본 펼침 상태인 `CHANGELOG` 아코디언(`aria-expanded` 토글 및 `Added`/`Changed`/`Fixed` 배지), 그리고 `/privacy`·`/terms` 이동 링크를 표시한다.
- [ ] 초기 서브탭 지정(예: `/admin` 진입 시 `'family'`)을 지원하며, 권한 없는 사용자가 `'family'`를 요청할 경우 `'general'`로 안전하게 폴백한다.
