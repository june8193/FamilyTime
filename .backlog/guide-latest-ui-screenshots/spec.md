# Spec: `/guide` 최신 개편 UI 스크린샷 교체 (`guide-latest-ui-screenshots`)

## Problem Statement (문제 정의)

현재 `/guide` 가족 안내 페이지의 핵심 사용법 5개 탭은 손으로 그린 미니 목업 카드를 표시하고 있습니다. `modal-sticky-save-header`와 `mobile-ui-button-pill-refresh`가 모두 완료되어 최종 상용 앱 수준의 UI가 확정되면, 안내 페이지도 최신 실제 앱 화면 스크린샷으로 교체해야 가족들이 실제 앱을 열었을 때 괴리 없이 바로 따라 할 수 있습니다.

## Solution (해결 방안)

UX/UI 개선이 모두 반영된 최신 FamilyTime을 **격리된 더미 데이터**(실제 가족 실명·이메일·운영 기록 0건)로 실행해 **라이트 모드와 다크 모드 양쪽**의 핵심 화면 5종을 모바일 뷰포트로 캡처·최적화하고, `/guide`의 5개 핵심 사용법 탭에서 `<picture>` + `<source media="(prefers-color-scheme: dark)">`를 통해 사용자 테마에 맞춰 자동으로 최신 스크린샷이 표시되도록 교체합니다.

## User Stories (사용자 스토리)

1. As a spouse or family `Member` reading `/guide`, I want each of the 5 feature tabs (육아, 식단/수면, 운동, 실시간 타이머, AI 연동) to show crisp, up-to-date screenshots of the real FamilyTime UI, so that what I learn on `/guide` matches the real app.
2. As a `Member` browsing `/guide` in dark mode or light mode, I want screenshots to automatically match my system color scheme without glaring white or dark boxes, so that night reading stays comfortable.
3. As a privacy-conscious `Member`, I want zero real family names, emails, or production records in any published screenshot asset, so that `/guide` stays safe to share.

## Implementation Decisions (구현 결정사항)

- **착수 순서**: 반드시 `modal-sticky-save-header`와 `mobile-ui-button-pill-refresh`가 모두 완료·병합된 **맨 마지막 단계**에서 실행합니다.
- **캡처 원칙 (더미 데이터 격리 & 라이트/다크 이중 캡처)**:
  - 운영 DB가 아닌 **격리된 더미 시드 데이터**(예: `우리 아이`, `엄마`, `아빠` 등 일반 호칭만 사용)를 사용해 로컬 개발 환경에서 5개 핵심 화면(육아, 식단/수면, 운동, 실시간 타이머, AI 연동)을 캡처합니다.
  - **라이트 모드 & 다크 모드 각각** 동일한 모바일 뷰포트·프레이밍으로 캡처해 경량 WebP(또는 최적화 PNG)로 저장합니다.
  - 캡처 대상 이미지에는 실제 가족 이름(`장현`, `현이`, `장준`, `준이`), 이메일 주소, 실제 개인 기록이 절대 포함되지 않도록 검증합니다.
- **테마 자동 전환 렌더링 (`<picture>`)**:
  - `/guide` 핵심 사용법 5개 탭에서 `<picture>` + `<source media="(prefers-color-scheme: dark)" srcset="...">` + `<img src="..." alt="...">`를 사용해 OS/브라우저 테마에 맞는 스크린샷을 자동 표시합니다(Baseline Widely Available, 별도 폴리필 불필요).
  - `AI 연동` 탭의 인터랙티브 예시 복사/MCP 설명 등 유용한 인터랙션 요소는 유지하거나 스크린샷과 자연스럽게 병행 구성합니다.
  - 이미지에는 명시적 `width`/`height`와 `loading="lazy"`(첫 활성 탭 제외), 한국어 `alt` 설명을 제공합니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Guide Screenshot Assets & Privacy Verification Seam (Vitest + pytest guide assets + Vite production build)`: Catches 5개 탭 라이트/다크 스크린샷 에셋 총 10장 존재·유효 포맷·빌드 포함 여부, `<picture>` + `prefers-color-scheme: dark` 분기 및 `alt` 속성, 프라이버시 금지어 0건, 기존 `/guide` 탭·FAQ·`↑ TOP` 인터랙션 무회귀 / Misses 이미지 크롭 미감 및 시각적 조화(최종 육안 확인 보완).
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 `/guide` 페이지 테스트 및 백엔드 가이드 에셋 테스트.

## Out of Scope (범위 제외 사항)

- 실제 운영 DB 데이터나 가족 실사진 캡처
- `/guide` 페이지의 IA·문구 대대적 개편

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 브라우저 지원 정책을 준수합니다.
- 캡처 완료 후 최종 육안 확인(모바일·데스크톱, 라이트·다크)을 권장합니다.
