# 01 — Subject · Tracker · RBAC 및 반응형 레이아웃 셸

**Spec:** [spec.md](../spec.md)

**What to build:** `Subject`(선택적 `birth_date` 포함) > `Tracker` > `Tracker Role`(`Owner`/`Editor`/`Viewer`) 스키마 및 9종 사전 정의 육아 `Activity Type` 시딩, 트래커별 RBAC 인가, 데스크톱 좌측 사이드바 + 2컬럼 분할 뷰(프로토타입 옵션 B) 및 모바일 전환 셸, 그리고 `Subject`/`Tracker`/멤버 권한 관리 UI를 구축합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Alembic 마이그레이션으로 `subjects`, `trackers`, `tracker_memberships`, `activity_types` 테이블이 생성되고, 육아 `Category`의 사전 정의 9종 `Activity Type`이 제공된다.
- [ ] 권한이 부여되지 않은 `Tracker`는 목록 API에서 완전히 제외되고 직접 접근 시 차단(`403`/`404`)되며, 접근 가능한 `Tracker`가 1개 이상 속한 `Subject`만 노출된다.
- [ ] `Viewer`의 쓰기 요청은 `403`으로 거부되고, `Owner`(공동 `Owner` 포함)만 `Tracker` 설정 및 `Tracker Role` 관리가 가능하다.
- [ ] 데스크톱에서는 좌측 `Subject > Tracker` 사이드바(역할 배지 포함) + 중앙 메인 컬럼 + 우측 보조 컬럼 2분할 뷰가 렌더링되고, 모바일에서는 한 손 조작에 맞춘 단일 뷰로 반응형 전환된다.
- [ ] 최상단 헤더에는 트래커명과 `Subject` 기본 정보(월령 등)만 표시되며, `"가족 N명 실시간 동기화(SSE)"` 같은 불필요한 문구가 존재하지 않는다.
- [ ] 백엔드 RBAC/CRUD 테스트(`pytest`) 및 프론트엔드 레이아웃·권한 관리 UI 테스트(`vitest` + RTL)가 모두 통과한다.
