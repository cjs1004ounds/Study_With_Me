# Study With Me

내가 고른 캐릭터가 책상 앞에서 같이 공부해 주는 웹 공부방입니다.

캐릭터 이미지를 올리면 생김새와 색을 분석해서 피규어 스타일 캐릭터로 만들고, 캐릭터가 조금씩 움직이며 공부하는 영상을 타이머, 배경 소리와 함께 보여 줍니다.

![공부 화면](docs/images/study.jpg)

## 주요 기능

**공부 화면**
- 포모도로 타이머 (25/5, 50/10, 15/3 또는 직접 설정), 정해 둔 횟수만큼 집중한 뒤 긴 휴식
- 집중할 때와 쉴 때 영상이 바뀌고, 캐릭터가 말풍선으로 응원
- 로파이, 빗소리, 모닥불, 연필 소리, 잔잔한 소음을 섞어 듣는 배경 소리 (외부 음원 없이 브라우저에서 직접 만듦)
- 오늘 할 일 목록과 지금 하는 일 표시, 할 일을 끝내면 캐릭터가 칭찬
- 하루 목표 시간과 연속 공부 일수
- 전체화면, 화면 꺼짐 방지, 다른 창 위에 띄우는 작은 창 모드
- 다른 탭을 보고 있을 때 구간 전환 알림, 키보드 단축키

**캐릭터 만들기**
- 이미지 업로드 → 분석 → 프로필 확인과 수정 → 피규어 후보 선택 → 영상 확인 → 완성
- 단계마다 다시 만들기 가능, 진행 상황은 페이지를 닫아도 서버에서 계속 진행
- 공부할 장소 선택 (내 방, 교실, 카페, 도서관)

**공부 기록**
- 오늘, 이번 주, 연속 공부, 누적 시간
- 날짜별 막대 그래프, 공부한 날 달력, 캐릭터별 시간, 최근 기록

| 캐릭터 | 공부 기록 | 모바일 |
| --- | --- | --- |
| ![내 캐릭터](docs/images/home.jpg) | ![공부 기록](docs/images/stats.jpg) | ![모바일 공부 화면](docs/images/study-mobile.jpg) |

> 이미지 분석과 영상 생성은 기본값으로 색 추출과 임시 장면을 사용합니다.
> 실제 피규어 이미지와 영상은 `ANALYZER=anthropic`, `GENERATOR=comfyui`로 바꾸면 만들어집니다. ([배포 가이드](docs/deploy.md#영상-생성-서버comfyui-연결))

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
