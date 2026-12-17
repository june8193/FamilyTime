# FamilyTime

가족 구성원이 육아·식단·운동 등의 일상 기록과 실시간 타이머를 함께 관리하고 공유하는 라이프로그 PWA입니다.

- **Backend**: FastAPI, SQLite (WAL 모드), Alembic, `uv`
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, `pnpm`
- **운영/배포**: PM2 (`ecosystem.config.js`), 단일 포트(`8100`) 통합 서빙

---

## 사전 요구사항

- Python 3.12+ 및 [`uv`](https://docs.astral.sh/uv/)
- Node.js 및 [`pnpm`](https://pnpm.io/)
- (운영 배포 시) `pm2`

---

## 1. 환경 변수 설정

루트의 `.env.example`을 복사해 `.env` 파일을 생성하고 환경에 맞게 값을 입력합니다.

```bash
cp .env.example .env
```

주요 환경 변수:

| 변수 | 설명 | 기본값 / 예시 |
| --- | --- | --- |
| `APP_ENV` | 실행 환경 (`development` \| `production`) | `development` |
| `PORT` | 서버 포트 (개발 `8101`, 운영 `8100`) | `8101` |
| `DATABASE_URL` | SQLite 경로 (비우면 `data/familytime_dev.db` 또는 `data/familytime.db` 자동 사용) | `""` |
| `FRONTEND_DIST_DIR` | 빌드된 프론트엔드 정적 파일 경로 | `frontend/dist` |
| `INITIAL_ADMIN_EMAILS` | 초기 System Admin 이메일 (쉼표 구분, 기동 시 자동 등록) | `""` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 클라이언트 정보 | `""` |
| `GOOGLE_REDIRECT_URI` | Google OAuth 콜백 URL | `http://localhost:8101/auth/google/callback` |
| `SESSION_COOKIE_SECURE` | HTTPS 전용 쿠키 여부 (`http://localhost` 개발 시 `false`) | `true` |
| `OAUTH_STATE_SECRET` | OAuth state 서명 시크릿 | `""` |
| `DEV_AUTH_BYPASS` | 로컬 개발용 원클릭 역할 전환 (`APP_ENV=development` 전용) | `false` |
| `BACKUP_DIR` / `BACKUP_SCHEDULE_TIME` / `BACKUP_MAX_COUNT` | SQLite WAL 정기 백업 경로, 시각(`HH:MM`), 최대 보관 개수 | `data/backups`, `04:00`, `30` |

---

## 2. 의존성 설치

```bash
# Backend
cd backend && uv sync

# Frontend
cd frontend && pnpm install
```

---

## 3. 로컬 개발 실행

백엔드와 프론트엔드를 각각 실행합니다.

- **Backend** (`http://localhost:8101`):
  ```bash
  cd backend && uv run python -m app
  ```
  - `APP_ENV=development`일 때 자동 리로드(`reload=True`)가 활성화됩니다.
  - 서버 기동 시 Alembic 마이그레이션(미적용 변경 시 사전 WAL 백업 포함)과 `INITIAL_ADMIN_EMAILS` 부트스트랩이 자동으로 실행됩니다.

- **Frontend** (`http://localhost:5174`):
  ```bash
  cd frontend && pnpm dev
  ```
  - Vite 개발 서버가 `/api`, `/auth` 요청을 `http://localhost:8101`로 프록시합니다.

---

## 4. 프로덕션 빌드 및 실행 (단일 포트 `8100`)

프로덕션에서는 프론트엔드 정적 빌드 결과(`frontend/dist`)를 FastAPI가 직접 서빙합니다.

1. **프론트엔드 빌드**:
   ```bash
   cd frontend && pnpm build
   ```

2. **서버 실행** (직접 실행 또는 PM2 사용):
   - **직접 실행** (`.env`에 `APP_ENV=production`, `PORT=8100` 설정):
     ```bash
     uv --directory backend run python -m app
     ```
   - **PM2 실행 / 리로드**:
     ```bash
     mkdir -p data/logs
     pm2 startOrReload ecosystem.config.js --only family-time-prod
     ```

3. **헬스체크 확인**:
   ```bash
   curl -fsS http://127.0.0.1:8100/api/health
   ```

---

## 5. 테스트 및 린트

```bash
# Backend
cd backend && uv run pytest
cd backend && uv run ruff check

# Frontend
cd frontend && pnpm test
cd frontend && pnpm typecheck
cd frontend && pnpm lint
```

---

## 참고 문서

- [용어 사전 (GLOSSARY.md)](GLOSSARY.md)
- [변경 이력 (CHANGELOG.md)](CHANGELOG.md)
- [환경 변수 템플릿 (.env.example)](.env.example)
