# 03 — 상세 모달 하단 '기록 이력' 섹션 추가 및 상단 요약 정리

**Spec:** [spec.md](../spec.md)

**What to build:** `Entry` 상세 모달의 상단 요약 바는 간결하게 유지하고, 편집 폼 하단에 별도 '기록 이력' 섹션을 추가하여 작성(작성자·작성 시각)을 항상 표시하고 실제 수정이 발생한 경우에만 최종 수정(수정자·수정 시각)을 추가로 표시한다.

**Blocked by:** 01-noop-update-guard

**Status:** ready-for-agent

- [ ] 상세 모달 하단에 별도 '기록 이력' 섹션이 표시되며, 상단 요약 바는 간결한 형태를 유지한다.
- [ ] 미수정 `Entry`(`updated_at === created_at`이고 `updated_by === created_by` 또는 `updated_by === null`)에서는 '기록 이력'에 작성자 이름과 로컬 기준 작성 시각 1줄만 표시된다.
- [ ] 실제 수정되었거나 다른 `Member`가 종료/수정한 `Entry`(`updated_at > created_at` 또는 `updated_by !== created_by`)에서는 작성 1줄과 최종 수정(수정자 이름·로컬 기준 수정 시각) 1줄, 총 2줄이 표시된다.
- [ ] `created_by_name` 또는 `updated_by_name`이 `null`일 때 `'알 수 없음'`으로 안전하게 폴백한다.
- [ ] 편집 불가(`Viewer`) 읽기 전용 모드에서도 '기록 이력' 섹션이 정상 표시된다.
- [ ] 상세 모달 컴포넌트 테스트에서 미수정·동일인 수정·타인 수정·읽기 전용 케이스가 모두 통과한다.
