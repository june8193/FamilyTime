# 01 — SPA 캐시 헤더 정비 및 빌드 버전 매니페스트 생성

**Spec:** [spec.md](../spec.md)

**What to build:** FastAPI SPA 정적 서빙이 파일 유형별 `Cache-Control` 헤더(`index.html`·`version.json`·`manifest.webmanifest`는 `no-cache`, 해시된 `/assets/*`는 `public, max-age=31536000, immutable`)를 반환하고, 프론트엔드 빌드·개발 파이프라인이 `version`과 고유 `buildId`를 번들 메타데이터와 `version.json`에 동일 계약으로 제공하도록 구축한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] SPA 루트(`/`), 임의 클라이언트 라우트(SPA fallback), `index.html`, `version.json`, `manifest.webmanifest` 응답에 `Cache-Control: no-cache`가 포함된다.
- [ ] `/assets/*` 하위 해시 정적 자산 응답에 `Cache-Control: public, max-age=31536000, immutable`이 포함된다.
- [ ] 존재하지 않는 `/api/*`, `/auth/*` 경로는 기존과 동일하게 404를 반환한다.
- [ ] 프론트엔드 번들 메타데이터(`appMetadata`)에 `version`과 비어 있지 않은 고유 `buildId`가 포함된다.
- [ ] 프론트엔드 빌드 산출물 루트 및 개발 서버에서 `/version.json` 요청 시 `{ "version": "...", "buildId": "..." }` JSON을 반환하며, 번들 메타데이터의 `version`·`buildId`와 일치한다.
- [ ] 백엔드 SPA HTTP 테스트 심 및 프론트엔드 메타데이터/빌드 계약 테스트 심으로 위 계약을 검증한다.
