# 01 — `/guide` 정적/MPA 빌드 기반 및 FastAPI 비인증 서빙·OG·noindex 설정

**Spec:** [spec.md](../spec.md)

**What to build:** Vite 멀티 엔트리로 `/guide` 정적 HTML 엔트리를 분리 빌드하고, `1200×630` Warm Paper 실제 PNG OG 이미지와 `/robots.txt`(`Disallow: /`)를 제공하며, FastAPI가 비인증으로 `/guide` 및 `/guide/`에 `Cache-Control: no-cache`와 `X-Robots-Tag: noindex, nofollow` 헤더를 붙여 직접 반환하도록 구성한다. 앱 매니페스트의 테마/배경색도 Warm Paper 토큰과 맞춘다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Vite 프로덕션 빌드가 메인 SPA 엔트리와 `/guide` HTML 엔트리를 모두 생성한다.
- [ ] `/guide` 및 `/guide/` 요청이 인증 없이 HTTP 200으로 `/guide` 전용 HTML을 반환하며 `X-Robots-Tag: noindex, nofollow`와 `Cache-Control: no-cache` 헤더를 포함한다.
- [ ] `/guide` HTML `<head>`에 `og:title`, `og:description`, `og:image`, `twitter:card`, `meta[name="robots"][content="noindex, nofollow"]`가 정적으로 포함된다.
- [ ] `/og-guide.png`는 실제 유효한 `1200×630` PNG 이미지(가족 실명·사진 배제)이며 `/robots.txt`가 `Disallow: /`를 반환한다.
- [ ] 앱 매니페스트 색상이 Warm Paper 팔레트와 일관되게 정렬되며, 사전 합의된 백엔드 테스트 심(`Backend Public Guide Serving Seam`)과 기존 SPA 서빙 테스트가 통과한다.
