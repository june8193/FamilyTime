# Spec: 가족·아내 안내 페이지 (`/guide`) 구축 (`family-guide-page`)

## Problem Statement (문제 정의)

가족 구성원(`Member`)이 처음 FamilyTime 링크를 카카오톡 등으로 전달받았을 때, 로그인 전 화면만 보고는 어떤 서비스인지, 어떻게 홈 화면에 앱처럼 추가하는지, 육아·식단/수면·운동·실시간 타이머·AI 연동(클립보드 복사 및 MCP 직접 연동)을 어떻게 쓰는지 바로 이해하기 어렵습니다. 또한 카카오톡 공유 시 전용 OG 미리보기 카드가 없고 검색 노출 차단(`robots`/`noindex`) 설정도 마련되어 있지 않습니다.

## Solution (해결 방안)

자체 도메인의 비로그인 공개 정적/MPA 페이지(`/guide`)를 구축하여 따뜻한 구어체(`해요체`)와 Warm Paper(라이트/다크) 톤으로 서비스 소개, 1분 시작·홈 화면 추가(iPhone Safari / Android Chrome), 5가지 핵심 기능(AI 연동의 클립보드 복사 및 MCP 직접 연동 포함), 소소한 편의 기능 4종, FAQ 7개, 플로팅 `TOP` 버튼을 제공합니다. 서버 응답 HTML에 정적 `og:*` 메타 태그와 `X-Robots-Tag: noindex, nofollow` 헤더를 직접 내려 카톡 공유 미리보기와 프라이버시를 동시에 확보합니다.

## User Stories (사용자 스토리)

1. As a spouse or family `Member` receiving a KakaoTalk link, I want a warm OG preview card and a public `/guide` page that opens without logging in, so that I immediately understand what FamilyTime is and how to start.
2. As a mobile `Member`, I want clear step-by-step instructions for escaping KakaoTalk's in-app browser and adding FamilyTime's main app (`/`) to my iPhone (Safari) or Android (Chrome) home screen, so that I can install the app properly instead of bookmarking the guide page.
3. As a `Member`, I want interactive tabs showing the 5 core features (육아, 식단/수면, 운동, 실시간 타이머, AI 연동 — both one-tap clipboard copy and MCP direct integration) with warm dummy-data preview cards, so that I learn how to use the app without seeing any real family data.
4. As a `Member`, I want a floating `TOP` button when scrolling down and collapsible FAQ answers (including privacy and MCP access control), so that I can navigate quickly and have common worries answered.
5. As an authenticated or unauthenticated `Member`, I want a `사용법 안내` link from both the login screen and the app's About settings section, so that I can revisit `/guide` anytime.

## Implementation Decisions (구현 결정사항)

- **호스팅 및 아키텍처 (안 B-2: 자체 도메인 정적/MPA 엔트리)**:
  - Vite 멀티 엔트리 빌드로 메인 SPA와 분리된 `/guide` 정적 HTML 엔트리를 생성합니다.
  - FastAPI 정적 서빙은 인증 없이 `/guide` 및 `/guide/` 요청에 해당 HTML을 직접 반환하며, `Cache-Control: no-cache` 및 `X-Robots-Tag: noindex, nofollow` 헤더를 부착합니다.
  - 정적 HTML `<head>`에 `og:title`, `og:description`, `og:image`, `twitter:card`, `meta[name="robots"][content="noindex, nofollow"]`를 직접 포함하고, Warm Paper(`#FAF8F5`) 톤의 `1200×630` 실제 PNG OG 이미지와 `/robots.txt`(`Disallow: /`)를 제공합니다.
  - 앱 매니페스트의 테마/배경색을 Warm Paper 팔레트(`#FAF8F5` / `#171615` 등)와 정합되도록 정리합니다.
- **프라이버시 원칙**:
  - 공개 `/guide` 페이지와 OG 이미지에는 실제 가족 이름, 이메일, 실제 기록, 실제 사진을 일절 넣지 않고 더미 예시만 사용합니다.
- **페이지 구성 및 인터랙션** *(승인된 인터랙티브 프로토타입 기준 확정 계약)*:
  - 스티키 미니 상단 바(`FamilyTime` · `시작하기` · `사용법` · `FAQ` · `앱 열기`), Hero(서비스 소개·신뢰 배지·예시 스냅샷 카드), 1분 시작 3단계 + `iPhone(Safari)`/`Android(Chrome)` 탭 전환 + 카톡 인앱 브라우저 탈출 및 `/` 이동 후 홈 추가 안내 콜아웃.
  - 핵심 사용법 5개 인터랙티브 탭(`육아`, `식단/수면`, `운동`, `실시간 타이머` 데모 토글, `AI 연동` — 카드 내부 `클립보드 복사`(오늘/3일/7일 예시 + 복사 버튼) ↔ `MCP 직접 연동`(대화 예시 및 임시 일과 가이드 배지) 전환).
  - 알아두면 편한 작은 기능 4종(트래커 공지, 일과 가이드, 가족별 권한, 다크 모드).
  - FAQ 7개 아코디언(비공개 접근, 권한 차이, 수정/삭제, 타이머 닫음 안전성, 동기화 지연, 카톡 인앱 브라우저 제한, AI 연동(MCP) 보안).
  - 스크롤 시 노출되는 플로팅 `↑ TOP` 버튼(중앙 토스트와 위치 비충돌), 하단 CTA 및 푸터(`개인정보처리방침` `/privacy`, `서비스 약관` `/terms`, 앱 버전).
  - 프로토타입의 외부 스튜디오 툴바·디바이스 프레임은 프로덕션 `/guide`에 포함하지 않으며, 브라우저/OS `prefers-color-scheme` 기반 Warm Paper 라이트/다크 토큰을 그대로 지원합니다.
- **앱 내 진입점 연결**:
  - 로그인 화면 하단 및 앱 설정 `앱 정보` 영역에 `/guide` 링크(`사용법 안내`)를 연결합니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Backend Public Guide Serving Seam (pytest + FastAPI TestClient)`: Catches 비인증 `/guide` 및 `/guide/` HTTP 200 응답, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-cache`, 정적 `og:*` 및 `robots` 메타 태그 존재, `/robots.txt` 응답, 실제 PNG OG 이미지 서빙, 기존 SPA/API 라우트 무회귀 / Misses 외부 카카오톡 스크래퍼 캐시 TTL.
  - `Frontend Guide & App Link Seam (Vitest + React Testing Library + Vite production build)`: Catches OS 설치 탭 전환, 5개 핵심 기능 탭 전환, AI 연동(클립보드 복사/MCP) 내부 탭 및 기간 예시 전환, 타이머 데모 토글, FAQ 아코디언 7개, 플로팅 `TOP` 버튼 표시/동작, 로그인·앱 정보 `/guide` 링크, 멀티 엔트리 Vite 프로덕션 빌드 산출물 검증 / Misses 실기기 iOS Safari Standalone PWA 설치 화면 렌더링.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 백엔드 SPA 서빙 테스트, 프론트엔드 앱 설정 `About` 섹션 및 법적 고지 페이지 테스트 패턴.

## Out of Scope (범위 제외 사항)

- GitHub Pages 등 별도 외부 도메인 호스팅 분리
- 실제 가족 데이터를 사용한 스크린샷 캡처
- `/guide` 전용 서버 DB/API 추가

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 브라우저 지원 정책을 준수합니다.
- 승인된 프로토타입의 문구·구성·Warm Paper 디자인 톤을 프로덕션 `/guide` 페이지에 충실히 반영합니다.
