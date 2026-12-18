# FamilyTime

가족 구성원이 육아·식단·운동 등의 일상 기록과 실시간 타이머를 함께 관리하고 공유하는 라이프로그 도메인.

## Language

**Member (가족 구성원)**:
Google OAuth 화이트리스트에 등록되어 FamilyTime에 로그인할 수 있는 가족 개인 계정.
_Avoid_: User, Account, 사용자

**System Admin (시스템 관리자)**:
가족 이메일 화이트리스트 등 앱 전역의 최소 시스템 설정을 관리하는 전역 관리자.
_Avoid_: Superuser, Root, 전체 관리자

**Subject (대상자)**:
기록의 주체가 되는 가족 인물 프로필(예: 장현, 장준, 홍성은)로, 로그인 계정(`Member`)과는 독립된 개념.
_Avoid_: Profile, Target, Baby, 아이

**Category (카테고리)**:
트래커의 성격을 규정하는 도메인 분류(예: 육아, 식단, 운동)로, 기본 제공 활동 유형과 템플릿의 기준.
_Avoid_: Domain, Module, Tab

**Tracker (트래커)**:
특정 대상자(`Subject`)와 카테고리(`Category`) 조합으로 생성되는 독립된 기록·권한·통계 공간(예: 장현 육아, 장준 식단).
_Avoid_: Board, Table, Space, Workspace

**Activity Type (활동 유형)**:
트래커 내에서 기록할 수 있는 세부 행동 항목(예: 분유, 수면, 유산소)으로, 수정 불가한 사전 정의 유형과 사용자가 생성·편집하는 커스텀 유형으로 나뉨.
_Avoid_: Event Type, Item, Action

**Entry (기록)**:
특정 트래커(`Tracker`)에 속한 단일 활동 이력으로, 시작·종료 시각과 활동 유형별 세부 속성을 포함.
_Avoid_: Log, Record, Event

**Tracker Role (트래커 역할)**:
특정 트래커에 대해 가족 구성원(`Member`)에게 부여되는 접근·편집 권한 등급(`Owner`, `Editor`, `Viewer`, 미부여=비공개).
_Avoid_: Permission, Access Level

**Active Timer (진행 중 타이머)**:
종료 시각이 아직 기록되지 않아 현재 경과 시간이 흐르고 있는 진행 상태의 기록(`Entry`)으로, 트래커 내 활동 유형별로 동시에 최대 1개만 존재할 수 있음.
_Avoid_: Running Log, Ongoing Event, Live Session

**Notice (트래커 공지)**:
특정 트래커(`Tracker`)에 속한 가족 구성원(`Member`)들이 함께 기억해야 할 돌봄 수칙이나 주의사항을 상시 공유하는 항목별 공지(`안내` / `주의`).
_Avoid_: Announcement, Memo, Sticky Note
