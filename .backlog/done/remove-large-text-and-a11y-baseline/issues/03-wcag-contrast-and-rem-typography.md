# 03 — WCAG 대비비 토큰 수정 및 고정 px 폰트 rem 전환

**Spec:** [spec.md](../spec.md)

**What to build:** Warm Paper 라이트/다크 모드의 주요 CTA·위험 확인 버튼·보조 텍스트·스크롤바 썸 대비비를 WCAG 1.4.3 / 1.4.11 기준 이상으로 수정하고, 컴포넌트 내 고정 `px` 폰트 크기(`text-[10px]`, `text-[11px]`) 63곳을 `rem` 기반 유틸리티로 전환한다.

**Blocked by:** 01-remove-large-text-mode

**Status:** resolved

- [x] 주요 CTA 및 위험 확인 버튼에 전용 전경색 토큰 또는 조정된 명도를 적용해 라이트/다크 모두 일반 텍스트 대비비 `>= 4.5:1`을 만족하며, 해당 `bg-[var(--ft-accent)] text-white` / `bg-[var(--ft-danger-text)] text-white` 미달 조합이 제거된다. (Scope Guard 제외 파일 `App.tsx:152`, `AppSettingsAboutSection.tsx:143`는 후속 처리 필요; 라이트 모드는 `--ft-accent-light: #B55436` 조정으로 4.90:1 통과)
- [x] 라이트 모드 `--ft-text-muted`가 주요 배경(`#FAF8F5`, `#F4F0EA`, `#ECE6DD`) 위에서 `>= 4.5:1`을 만족하고, 라이트/다크 `scrollbar-color` 썸 대비가 `>= 3:1`을 만족한다.
- [x] `frontend/src/`(테스트 제외)에서 고정 `px` 폰트 유틸리티(`text-[10px]`, `text-[11px]`)가 모두 `rem` 기반 유틸리티(`.ft-text-2xs`, `.ft-text-xs`, `text-xs`)로 치환된다. (Scope Guard 제외 파일 `App.tsx:190` `text-[11px]` 1건은 후속 처리 필요)
- [x] 프론트엔드 타입체크, 린트, 전체 테스트, 프로덕션 빌드가 통과한다.
