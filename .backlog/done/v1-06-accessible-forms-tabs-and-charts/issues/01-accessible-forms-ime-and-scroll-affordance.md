# 01 — 표준 폼 컨트롤(`radio` · `useId` · `field-sizing` · IME · `:user-invalid`) 및 빠른 기록 스크롤 힌트

**Spec:** [spec.md](../spec.md)

**What to build:** 육아 `Entry` 입력 시트의 상호 배타 선택지를 `<fieldset>`+`<legend>`+`<input type="radio">`(`label:has(:checked)`)로 전환하고, `useId()`·동적 필드 고유 `key`·메모 `field-sizing: content`·모바일 `inputMode`/이메일 자동보정 해제·`System Admin` 호칭 인라인 편집 한글 IME 안전 `<form>` 제출·`:user-invalid`+`aria-invalid` 동기화 및 빠른 기록 바 가로 스크롤 페이드 힌트를 E2E 적용합니다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] 수면 구분(`밤잠`/`낮잠`), 수유 방향(`좌`/`우`), 기저귀 구분(`소변`/`대변`/`혼합`), 커스텀 단일 선택 칩·불리언(`예`/`아니오`)이 `<fieldset>`+`<legend>`+`<input type="radio">` 시맨틱으로 전환되고, 기존 칩 스타일과 1탭 저장·직전값 프리필·방향키 탐색이 모두 동작한다.
- [ ] 입력 컨트롤 ID에 React `useId()`가 사용되고, 커스텀 `Activity Type` 동적 필드 목록이 배열 인덱스 대신 고유 `key`를 사용하여 중간 필드 삭제 시에도 입력값/검증 상태가 어긋나지 않는다.
- [ ] 메모 `<textarea>`에 `field-sizing: content` (`min-block-size: 2lh`, `max-block-size: 8lh`)가 적용되고, 수치 입력(`inputMode="numeric"`/`"decimal"`) 및 이메일 입력(`autoComplete="email"`, `autoCorrect="off"`, `autoCapitalize="none"`, `spellCheck={false}`) 힌트가 설정된다.
- [ ] `System Admin` 화이트리스트 호칭 인라인 편집이 `<form>`으로 감싸져 `Enter` 저장·`Esc` 취소를 지원하며, 한글 IME 조합 중(`isComposing` 또는 `keyCode === 229`) `Enter` 입력 시 오제출되지 않는다.
- [ ] 폼 유효성 피드백이 페이지/모달 진입 직후가 아닌 상호작용 후(`:user-invalid`)에만 표시되고 `aria-invalid` 및 `aria-describedby` 에러 메시지와 동기화된다.
- [ ] 빠른 기록 바에 CSS `mask` + `@property` + `animation-timeline: scroll(self inline)`(미지원 시 `IntersectionObserver` 폴백) 양끝 페이드 어포던스와 `scroll-snap-type: inline proximity`가 적용된다.
- [ ] 프론트엔드 전체 통합 테스트(Vitest + RTL), 타입체크(`tsc -b --noEmit`), 린터(`oxlint`)가 모두 통과한다.
