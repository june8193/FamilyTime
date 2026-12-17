# FamilyTime 에이전트 규칙 (GEMINI.md)

## TDD (Test Driven Development) 규칙

- **개발 절차 (Red-Green-Refactor)**:
  1. **Red**: 구현 전 실패하는 테스트를 먼저 작성합니다.
  2. **Green**: 테스트를 통과하는 최소한의 코드를 작성합니다.
  3. **Refactor**: 테스트 통과 상태를 유지하며 코드를 개선(리팩토링)합니다.
- **검증 원칙**: 기능 추가나 버그 수정 완료 시 관련 테스트를 실행해 모두 통과하는지 확인합니다.
- **테스트 격리**: 테스트는 반드시 격리된 환경(임시 디렉토리, 인메모리 등)에서 수행하며, 실제 데이터나 작업 파일에 영향을 주지 않도록 합니다.

## Agent skills

### Issue tracker

Local markdown under `.backlog/<feature-slug>/` (archived to `.backlog/done/<feature-slug>/` when all tickets are completed). See `docs/agents/issue-tracker.md`.

### Triage labels

Default canonical labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` + `docs/adr/` at repo root). See `docs/agents/domain.md`.

## 브라우저 지원 및 폴백 정책

- **지원 대상**: iOS Safari Standalone PWA, Android Chrome, 주요 데스크톱 브라우저(Chrome, Edge, Firefox, Safari)를 지원합니다.
- **Baseline Widely Available**: 모든 주요 브라우저에서 널리 지원되는 표준 웹 플랫폼 API는 별도 폴백이나 폴리필 없이 직접 사용합니다.
- **Newly Available / Limited Availability**: 최신 또는 제한적 지원 기능은 다음 원칙에 따라 폴백·폴리필을 적용합니다.
  - **CSS 기능**: `@supports` / `@supports not` 기반의 점진적 향상(Progressive Enhancement) 또는 안전한 기본값 선언을 제공합니다.
  - **JS / DOM API**: 경량 기능 감지(`'closedBy' in HTMLDialogElement.prototype`, `Object.hasOwn(HTMLElement.prototype, 'popover')` 등)로 네이티브 경로를 우선 사용하고, 미지원 환경에만 최소한의 폴백 또는 조건부 동적 폴리필(`import(...)`)을 로드합니다.

