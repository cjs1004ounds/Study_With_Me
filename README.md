# Lampling (램플링)

[![CI](https://github.com/cjs1004ounds/Study_With_Me/actions/workflows/ci.yml/badge.svg)](https://github.com/cjs1004ounds/Study_With_Me/actions/workflows/ci.yml)

스탠드 아래에서 작은 친구 **램플링**이 같이 공부해 주는 웹 공부방입니다. (Study With Me)

브라우저에서 직접 그린 공부방에 기본 램플링 귤이가 앉아 있고, 좋아하는 캐릭터 그림을 올리면 그 캐릭터가 움직이는 모습으로 같은 방 책상에 앉습니다. 타이머, 배경 소리, 할 일 목록, 공부 기록이 함께 있습니다.

![공부 화면](docs/images/study.jpg)

## 주요 기능

**공부방**
- 화면 크기와 상관없이 선명하게, 화면 주사율 그대로 움직이는 SVG 장면
- 창밖이 실제 시간에 맞춰 바뀌고 (새벽, 아침, 낮, 노을, 밤), 빗소리를 켜면 창밖에도 비가 옴
- 벽시계는 지금 시각, 달력은 오늘 날짜, 메모지에는 지금 하는 일
- 집중한 만큼 공책에 글씨가 채워지고, 쉬는 시간에는 램플링이 기지개를 켬
- 스탠드를 눌러 불을 켜고 끌 수 있음

**방 꾸미기**
- 시간대, 날씨, 벽지, 책상 색 고르기
- 누적 공부 시간에 따라 소품이 하나씩 생김 (액자, 줄전구, 캔들, 고양이, 지구본, 라디오)

**공부 화면**
- 포모도로 타이머 (25/5, 50/10, 15/3 또는 직접 설정), 정해 둔 횟수만큼 집중한 뒤 긴 휴식
- 램플링이 화면 아래쪽 대화창으로 응원하고, 지금까지 한 말은 대화 기록에 모임
- 대화 기록에서 램플링에게 말을 걸면 자기 말투로 짧게 대답 (Gemini 연결 시, 로그인 필요)
- 로파이, 빗소리, 모닥불, 연필 소리, 잔잔한 소음을 섞어 듣는 배경 소리 (빗소리, 모닥불, 연필은 녹음, 나머지는 브라우저에서 합성)
- 오늘 할 일 목록과 지금 하는 일 표시, 할 일을 끝내면 램플링이 칭찬
- 막막한 할 일을 작은 단계로 나눠 주고, 하루의 첫 인사와 마칠 때의 한마디는 그날 상황에 맞춰서 함 (Gemini 연결 시, 로그인 필요)
- 공부 기록에서 같이 공부한 램플링이 지난 일주일을 짧게 돌아봐 줌 (Gemini 연결 시, 로그인 필요)
- 하루 목표 시간과 연속 공부 일수
- 전체화면, 화면 꺼짐 방지, 다른 창 위에 띄우는 작은 창 모드
- 다른 탭을 보고 있을 때 구간 전환 알림, 키보드 단축키

**램플링 만들기**
- 그림 업로드 → 분석 → 프로필 확인과 수정 → 그림 확인 → 영상 확인 → 완성
- 캐릭터 그림을 올리면 책상에 앉은 작은 피규어 모습으로 다시 그리고, 공부할 때와 쉴 때의 움직임을 만들어 공부방 책상에 앉힘
- 올린 그림과 적어 준 설명을 읽어서 소개, 색, 응원하는 말투와 대사를 정함
- 대사는 상황별로 직접 고칠 수 있고, 완성한 뒤에도 말투와 대사를 바꿀 수 있음
- 진행 상황은 페이지를 닫아도 서버에서 계속 진행

**로그인**
- 카카오, 네이버, 이메일 로그인 (로그인하지 않으면 기본 램플링 귤이만 사용)
- 이메일 로그인은 한 계정에서 비밀번호를 여러 번 틀리면 잠깐 막힘
- 램플링 만들기는 하루 2개, 램플링마다 다시 만들기 3번, 영상은 모든 사용자를 합쳐 한 달에 정해 둔 횟수까지
- 올린 원본 이미지는 비공개로 저장하고 본인에게만 보여 줌

**친구**
- 친구 코드나 초대 링크로 친구 신청, 받은 사람이 수락하면 친구 (끊기, 차단 가능)
- 대표 램플링을 정하면 친구 목록에서 내 얼굴로 보임 (정하지 않으면 귤이)
- 친구가 지금 집중 중인지, 쉬는 중인지, 오늘 얼마나 공부했는지 보기 (각자 공개 범위를 정함)
- 친구에게 하루 한 번 불빛과 정해 둔 응원 문구 보내기, 받은 불빛은 개수로 쌓임
- 공부방: 최대 4명이 같이 들어가서 화면을 네 칸으로 나눠 각자의 책상과 램플링, 지금 상태를 봄
  - 초대 링크(하루 동안 유효, 새로 만들거나 닫을 수 있음)로 신청하고 방장이 수락해야 들어옴
  - 방장은 신청 거절과 내보내기, 방 닫기를 할 수 있고, 방장이 나가면 가장 먼저 들어온 사람이 방장이 됨
  - 공부 화면 위쪽에 같이 들어간 사람들의 상태를 작게 보여 줌

**공부 기록**
- 오늘, 이번 주, 연속 공부, 누적 시간
- 날짜별 막대 그래프, 공부한 날 달력, 램플링별 시간, 최근 기록

| 방 꾸미기 | 공부 기록 | 모바일 |
| --- | --- | --- |
| ![방 꾸미기](docs/images/decor.jpg) | ![공부 기록](docs/images/stats.jpg) | ![모바일 공부 화면](docs/images/study-mobile.jpg) |

### 만드는 방식

분석과 생성은 설정값으로 바꿀 수 있습니다. 운영 서버는 `ANALYZER=gemini`, `GENERATOR=stage`로 돌아갑니다.

| 설정 | 값 | 하는 일 |
| --- | --- | --- |
| `GENERATOR` | `fake` (기본값) | 외부 서비스 없이 임시 캐릭터를 만듭니다. 색만 바꾼 귤이가 나옵니다. 개발과 테스트용입니다. |
| | `fal` | 캐릭터가 책상에 앉아 있는 가로 그림 한 장을 받아서 fal.ai로 5초짜리 영상 두 개(공부, 휴식)를 만듭니다. ([배포 가이드](docs/deploy.md#영상-생성-api-fal-연결)) |
| | `stage` | 캐릭터 그림을 받아서 책상에 앉은 작은 피규어 모습으로 다시 그리고(Gemini), 영상으로 만든 뒤(fal.ai) 배경을 빼서 방의 책상 뒤에 앉힙니다. 캐릭터만 움직이고 방 꾸미기가 그대로 보입니다. ([배포 가이드](docs/deploy.md#캐릭터만-움직이는-방식-stage)) |
| | `comfyui` | 직접 띄운 ComfyUI 서버로 피규어 그림과 영상을 만듭니다. 워크플로 파일을 따로 준비해야 합니다. ([배포 가이드](docs/deploy.md#영상-생성-서버comfyui-연결)) |
| `ANALYZER` | `heuristic` (기본값) | 그림에서 색을 뽑고, 적어 준 설명의 낱말을 보고 말투를 정합니다. |
| | `gemini` | Gemini가 그림과 설명을 함께 읽어서 프로필과 대사를 씁니다. 자유롭게 적은 말투로 대사를 다시 쓸 수도 있습니다. 공부하는 동안에는 말 걸기, 할 일 나누기, 마칠 때 한마디에도 씁니다. 키가 없거나 실패하면 `heuristic`으로 대신합니다. ([배포 가이드](docs/deploy.md#그림-읽기와-대사-쓰기-gemini-연결)) |
| | `anthropic` | Vision 모델로 그림과 설명을 함께 읽어서 프로필과 대사를 씁니다. API 키가 필요합니다. |

`fal` 방식으로 만든 램플링은 영상이 화면 전체를 채워서 시간대별 창밖, 날씨, 소품 같은 방 꾸미기가 보이지 않습니다. `stage` 방식은 캐릭터만 영상이라 방 꾸미기가 그대로 보입니다.

## 기술 스택

| 영역 | 사용 기술 |
| --- | --- |
| 프론트엔드 | React, TypeScript, Vite |
| 백엔드 | FastAPI, SQLAlchemy |
| 데이터베이스 | PostgreSQL (로컬 개발은 SQLite) |
| 파일 저장소 | AWS S3 (로컬 개발은 폴더에 저장) |
| 작업 큐 | Redis, Celery |
| 영상 생성 | fal.ai (MiniMax H3 Max) |
| 그림 읽기, 대사 쓰기, 공부 중 대화 | Gemini API |
| 배포 | k3s (EC2 한 대), Traefik, cert-manager, GitHub Actions, GHCR |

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
├── k8s/                     # 쿠버네티스 배포 설정 (지금 쓰는 운영 구성)
├── deploy/                  # Docker Compose 배포용 추가 설정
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

> 지금은 MinIO 이미지를 Docker Hub에서 받을 수 없어서 이 구성이 뜨지 않습니다. ([#55](https://github.com/cjs1004ounds/Study_With_Me/issues/55))
> 고치기 전까지는 위의 백엔드, 프론트엔드 실행 방법을 써 주세요.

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

운영 서버는 EC2 한 대에 k3s를 설치해서 돌립니다. `main`에 병합되면 GitHub Actions가 이미지를 만들어 GHCR에 올리고, 서버에서 `kubectl rollout restart`로 새 이미지를 받아 다시 띄웁니다.

```
브라우저 ─ Traefik (HTTPS, cert-manager) ─ web (nginx)
                                        └─ api (FastAPI) ─ PostgreSQL, Redis
                                           worker (Celery) ─ fal.ai, AWS S3
```

1. [docs/aws-setup.md](docs/aws-setup.md): EC2, 보안 그룹, 고정 IP, 도메인, S3 버킷과 IAM 역할
2. [k8s/README.md](k8s/README.md): k3s 설치, 인증서, 설정값, 배포, 새 버전 올리기

쿠버네티스 없이 Docker Compose로 올리는 구성(`docker-compose.prod.yml`)도 있습니다. [docs/deploy.md](docs/deploy.md)에 정리했지만, MinIO 이미지 문제([#55](https://github.com/cjs1004ounds/Study_With_Me/issues/55))가 같이 걸려 있습니다.

API 키와 비밀번호는 저장소에 올리지 않습니다. 서버의 `k8s/overlays/k3s/app.env`, `datastore.env`에만 둡니다.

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

### 화면을 한 바퀴 돌려 보기

큰 변경을 한 뒤에는 브라우저로 주요 화면을 한 바퀴 돌려 봅니다. 백엔드를 가짜 생성기로 띄우고 가입, 캐릭터 만들기, 공부, 기록, 삭제, 로그아웃까지 눌러 보면서 화면 오류, 막힌 단계, 화면 밖으로 나간 단추, 접근성 문제(axe, WCAG 2 A와 AA)를 모읍니다. 외부 API와 돈이 드는 생성은 쓰지 않습니다.

```bash
pip install playwright && playwright install chromium   # 처음 한 번
make qa                                                  # 넓은 화면(1440)과 휴대폰(390)
```

친구 기능은 두 사람이 쓰듯이 브라우저 두 개로 따로 돌려 봅니다. 초대 링크로 친구가 되고, 불빛을 보내고, 공부를 시작하면 상대 화면에 상태가 바뀌는지, 공부방을 만들어 링크로 신청하고 수락하는 것까지 봅니다.

```bash
make qa-friends
```

결과는 `qa-out/<이름>/`에 화면 그림과 `findings.json`으로 남고, 문제가 있으면 실패로 끝납니다. 8000번과 5173번 포트를 쓰므로 개발 서버는 꺼 두고 돌립니다. 이미 깔린 크롬을 쓰려면 `QA_CHROME`에 경로를 줍니다. Gemini가 필요한 기능(말 걸기 등)과 실제 영상 생성은 여기서 확인하지 않습니다.

## 쓰고 있는 소리

빗소리, 모닥불, 연필 소리는 Pixabay에서 받은 녹음을 다듬어서 씁니다. 출처와 다듬은 내용은 [frontend/src/assets/sounds/README.md](frontend/src/assets/sounds/README.md)에 있습니다.

## 작업 방식

- `main` 브랜치는 항상 실행 가능한 상태로 유지하고, 모든 변경은 PR로 반영합니다.
- 브랜치 이름은 `feat/`, `fix/`, `chore/`, `docs/`, `test/` 접두어를 사용합니다.
- 커밋 메시지는 `feat: 공부 화면 타이머 추가`처럼 작성합니다.
