# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/lang/ko/).

## [1.0.0] - 2026-12-17

### Added
- **기반 스택 · Google OAuth 인증 · 가족 화이트리스트** ([상세 스펙](.backlog/done/v1-01-foundation-auth/spec.md))
  - FastAPI + SQLite(WAL, Alembic) 및 React/Vite/Tailwind/PWA 단일 포트(`8100`) 통합 서빙 구축
  - 서버 사이드 Google OAuth 2.0 PKCE 인증, 180일 DB 슬라이딩 세션, IP Rate Limit, 로컬 전용 개발 바이패스 구현
  - 초기 `System Admin` 부트스트랩, 가족 화이트리스트 관리 API·UI 및 즉각적인 세션 회수(0초 지연) 구현
- **도메인 계층·권한 · 육아 기록 · 실시간 타이머 · 커스텀 활동 유형** ([상세 스펙](.backlog/done/v1-02-babycare-logging-timers/spec.md))
  - `Subject > Tracker > Tracker Role`(`Owner`/`Editor`/`Viewer`) RBAC 스키마·API 및 옵션 B 반응형 셸 구축
  - 사전 정의 9종 육아 `Activity Type` 기록, 직전값 프리필 1탭 바텀시트, 연속 타임라인, Soft Delete(5초 실행 취소) 구현
  - SSE 실시간 동기화 기반 `Active Timer`, 충돌 처리(`409`/`404`), 미종료 경고 보정, 상단 경과 시간 요약 배너 구현
  - 커스텀 `Activity Type` 동적 필드 스키마(`field_schema`) 검증 및 관리 UI 구현
- **육아 통계 5종 · AI 상담용 하루 일과 클립보드 복사** ([상세 스펙](.backlog/done/v1-03-stats-and-ai-copy/spec.md))
  - 자정(`00:00`) 기준 구간 분할, 밤잠 입면·기상 시각 평균, 통합 식사 간격 공유 집계 엔진 구현
  - v1 통계 5종 차트 대시보드 및 데스크톱 우측 보조 컬럼 요약 미리보기 구현
  - `Subject` 월령 및 기간 요약이 포함된 구조화 마크다운 AI 클립보드 복사 API·모달 UI 구현
- **SQLite 자동 백업·마이그레이션 보호 · 배포/릴리즈 운영** ([상세 스펙](.backlog/done/v1-04-backup-and-deploy-ops/spec.md))
  - 환경별 DB 경로 분리, 미적용 Alembic 마이그레이션 사전 WAL `.backup()` 가드, 설정 가능한 일간 정기 백업 스케줄러 구현
  - PM2 `ecosystem.config.js`, `master` push 기반 GitHub Actions 테스트 게이트 배포 워크플로우, `.env.example`, `release-familytime` 스킬 추가
