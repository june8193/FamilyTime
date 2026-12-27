# 01 — 최신 개편 UI 더미 데이터 스크린샷 캡처 (라이트·다크 5종 × 2)

**Spec:** [spec.md](../spec.md)

**What to build:** `modal-sticky-save-header`와 `mobile-ui-button-pill-refresh` 병합 완료 후, 격리된 더미 데이터(실명·이메일·실기록 0건) 환경에서 최신 FamilyTime 화면 5종(육아, 식단/수면, 운동, 실시간 타이머, AI 연동)을 라이트 모드와 다크 모드 각각 모바일 뷰포트로 캡처하고 경량 정적 에셋으로 최적화 저장한다.

**Blocked by:** None — can start immediately *(단, 반드시 `modal-sticky-save-header` 및 `mobile-ui-button-pill-refresh` 병합 완료 이후 실행)*

**Status:** ready-for-agent

- [ ] 5개 핵심 화면(육아, 식단/수면, 운동, 실시간 타이머, AI 연동)의 라이트·다크 모드 총 10개 이미지가 동일한 모바일 뷰포트·비율로 캡처되어 경량 최적화 포맷(WebP/PNG)으로 저장된다.
- [ ] 운영 DB가 아닌 격리된 더미 데이터만 사용해 실제 가족 실명·이메일·개인 기록 노출이 0건임이 확인된다.
- [ ] 모든 이미지 파일이 유효한 헤더·크기를 갖추고 적정 용량으로 최적화된다.
