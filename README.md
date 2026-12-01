# Study With Me

내가 고른 캐릭터와 함께 공부하는 Study With Me 웹 서비스입니다.

캐릭터 이미지를 올리면 3D 피규어 스타일 아바타로 만들고, 아바타가 책상 앞에서 조금씩 움직이며 같이 공부하는 화면을 타이머, 사운드와 함께 보여 줍니다.

> 현재 초기 개발 단계입니다.

## 기술 스택

| 영역 | 사용 기술 |
| --- | --- |
| 프론트엔드 | React, TypeScript, Vite |
| 백엔드 | FastAPI, SQLAlchemy |
| 데이터베이스 | PostgreSQL (로컬 개발은 SQLite) |
| 파일 저장소 | MinIO (S3 호환) |
| 작업 큐 | Redis, Celery |
| 배포 | Docker Compose, nginx, gunicorn, Alembic |

## 프로젝트 구조

```
.
├── backend/                 # FastAPI 서버
│   ├── app/
│   ├── migrations/          # Alembic DB 마이그레이션
│   └── tests/
├── frontend/                # React 웹 앱
│   ├── nginx/               # 운영용 nginx 설정
│   └── src/
├── deploy/                  # 배포 환경별 추가 설정
├── docs/                    # 배포 가이드 등 문서
├── docker-compose.yml       # 로컬 개발용 전체 실행 구성
├── docker-compose.prod.yml  # 운영 배포 구성
└── Makefile                 # 자주 쓰는 명령 모음
```

## 로컬에서 실행하기

### 백엔드

Python 3.12 이상이 필요합니다. 별도 설정 없이 실행하면 SQLite와 로컬 파일 저장소를 사용합니다.

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

API 문서는 http://localhost:8000/docs 에서 볼 수 있습니다.

### 프론트엔드

Node.js 20 이상이 필요합니다.

```bash
cd frontend
npm install
npm run dev
```

http://localhost:5173 에서 확인할 수 있습니다.

### Docker Compose

PostgreSQL, Redis, MinIO까지 한 번에 띄울 때 사용합니다.

```bash
cp .env.example .env
docker compose up --build
```

| 서비스 | 주소 |
| --- | --- |
| 웹 | http://localhost:5173 |
| API | http://localhost:8000 |
| MinIO 콘솔 | http://localhost:9001 |

## 배포

서버 한 대에 올릴 때는 `docker-compose.prod.yml`을 사용합니다.

```bash
cp .env.production.example .env.production   # 비밀번호와 주소 채우기
make prod-up
```

자세한 내용은 [docs/deploy.md](docs/deploy.md)에 정리했습니다.

## 테스트

```bash
# 백엔드
cd backend && pytest

# 프론트엔드
cd frontend && npm test

# PostgreSQL로 백엔드 테스트
TEST_DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/test_db pytest
```

`make test`, `make lint`로 한 번에 실행할 수도 있습니다.

## 작업 방식

- `main` 브랜치는 항상 실행 가능한 상태로 유지하고, 모든 변경은 PR로 반영합니다.
- 브랜치 이름은 `feat/`, `fix/`, `chore/`, `docs/`, `test/` 접두어를 사용합니다.
- 커밋 메시지는 `feat: 공부 화면 타이머 추가`처럼 작성합니다.
