# 01 — 빌드 타임 앱 메타데이터 자동 주입 및 로그인 화면 버전 표시

**Spec:** [spec.md](../spec.md)

**What to build:** 프론트엔드 패키지 버전과 루트 `CHANGELOG.md`를 빌드 타임에 자동 파싱해 `AppMetadata`(`version`, `releaseDate`, `changelog`)를 제공하는 순수 파서·Vite 가상 모듈 플러그인을 구축하고, 미로그인 상태의 로그인 화면 하단 법적 링크 아래에 `vX.Y.Z · YYYY-MM-DD`를 표시합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Keep a Changelog 형식(`## [X.Y.Z] - YYYY-MM-DD`, `### Added` / `### Changed` / `### Fixed`)을 파싱하는 순수 함수가 버전·릴리즈 날짜·카테고리별 항목 목록을 정확히 추출한다.
- [ ] 파서가 `.backlog/` 내부 문서를 가리키는 마크다운 링크(예: `([상세 스펙](.backlog/...))`)를 사용자 노출용 텍스트에서 제거한다.
- [ ] 현재 버전에 해당하는 릴리즈 날짜가 없거나 `CHANGELOG.md`가 비어 있는 경우에도 예외 없이 안전하게 폴백(`releaseDate: null` 또는 최상단 릴리즈 날짜)한다.
- [ ] Vite 가상 모듈 플러그인이 개발 서버, 프로덕션 빌드(`pnpm build`), Vitest 환경 모두에서 실제 패키지 버전과 루트 `CHANGELOG.md` 기반 `AppMetadata`를 제공한다.
- [ ] 미로그인 상태의 로그인 화면 하단 푸터(`개인정보처리방침 · 서비스 약관` 아래)에 `vX.Y.Z · YYYY-MM-DD`가 표시된다(날짜가 없으면 `vX.Y.Z`만 표시).
- [ ] 파서 단위 테스트와 `App` 로그인 화면 통합 테스트가 추가되어 통과하고, `pnpm build`가 성공한다.
