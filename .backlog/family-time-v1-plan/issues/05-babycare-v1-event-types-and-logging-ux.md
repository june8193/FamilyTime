# 육아(v1) 세부 기록 항목 스키마 및 데스크톱·모바일 UX 결정

Type: grilling
Label: wayfinder:grilling
Status: open
Blocked by: 01, 02

## Question

[Babytime UX 패턴 및 AssetManager 공존 제약 조사](./01-babytime-ux-and-cohosting-research.md)와 [다중 테이블·카테고리 도메인 계층 및 가족 권한 모델 결정](./02-multi-tracker-domain-hierarchy-and-permissions.md)을 바탕으로, v1 첫 번째 트래커인 '장현 육아'의 세부 기록 항목과 입력·조회 UX를 어떻게 확정할 것인가?

세부 결정 항목:
1. **v1 육아 활동 유형 및 입력 필드**: 기본 제공할 활동 유형(분유/모유/이유식, 수면, 대소변, 목욕, 체온/투약, 메모 등)과 각 유형별 필수·선택 필드, 직전 입력값 프리필 규칙을 확정한다.
2. **핵심 입력 및 타임라인 UX**: 상단 '마지막 수유/수면 후 경과 시간' 및 '실시간 진행 중 타이머' 배너, 원탭 기록 및 사후 시간 수정 플로우, 기록 작성자(엄마/아빠/할머니 등) 표시 방식을 결정한다.
3. **데스크톱·모바일 반응형 레이아웃 및 프로토타입 여부**: 모바일(한 손 원탭 중심)과 데스크톱(타임라인·통계 분할 뷰 등)의 레이아웃 원칙을 정하고, 조부모님 친화적 UX 검증을 위한 별도 `wayfinder:prototype` 티켓 파생 여부를 판단한다.
