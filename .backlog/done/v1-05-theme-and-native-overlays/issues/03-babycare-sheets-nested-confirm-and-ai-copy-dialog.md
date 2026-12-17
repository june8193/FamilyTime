# 03 — 육아 `Entry`·`Active Timer` 바텀시트 · 중첩 삭제 확인 · AI 복사 `<dialog>` 완결

**Spec:** [spec.md](../spec.md)

**What to build:** 육아 `Entry` 기록 시트, `Active Timer` 보정 시트, `Entry` 상세/수정 시트 및 중첩 삭제 확인창(안전한 `취소` 버튼 `autofocus`), 그리고 AI 상담용 일과 복사 모달(키보드 스크롤 가능한 `<pre><code>` 리전 및 모달 내 인라인 복사 피드백)을 모두 네이티브 `<dialog>`로 전환하고 커스텀 `<div role="dialog">` 오버레이를 코드베이스에서 완전히 제거합니다.

**Blocked by:** `02-native-dialog-popover-toast-and-drawer`

**Status:** resolved

- [ ] `Entry` 기록 시트, `Active Timer` 보정 시트, `Entry` 상세/수정 시트가 네이티브 `<dialog>`(`.showModal()`)로 전환되어 모바일 바텀시트·데스크톱 모달 레이아웃, Safe Area 하단 여백, `Esc`·백드롭 닫기, 트리거 포커스 복귀가 동작한다.
- [ ] `Entry` 상세 내 삭제 확인창이 중첩 네이티브 `<dialog>`(`.showModal()`)로 열리며, 안전한 `취소` 버튼에 `autofocus`가 적용되어 실수로 삭제 확정되지 않는다.
- [ ] AI 상담용 일과 복사 `<dialog>`의 마크다운 미리보기 영역이 `<pre tabIndex={0} role="region" aria-labelledby="..."><code>` 구조를 갖추고, 클립보드 복사 성공/실패 결과가 모달 내부 `role="status"` 인라인 피드백과 Top-Layer 알림 영역을 통해 모두 접근 가능하게 전달된다.
- [ ] 프론트엔드 코드베이스에서 커스텀 `<div role="dialog">` 오버레이 패턴이 완전히 제거된다.
- [ ] 프론트엔드 전체 통합 테스트(Vitest + RTL), 타입체크(`tsc -b --noEmit`), 린터(`oxlint`)가 모두 통과한다.
