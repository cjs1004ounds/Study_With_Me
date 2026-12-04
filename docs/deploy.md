# 배포 가이드

서버 한 대에 Docker Compose로 올리는 방법을 기준으로 정리했습니다.
쿠버네티스에 올리는 방법은 [k8s/README.md](../k8s/README.md)를 참고하세요.

## 구성

```
브라우저
  │  https://study.example.com
  ▼
[HTTPS 프록시] Caddy, Cloudflare, 로드밸런서 등
  │  http
  ▼
web (nginx) ──── /           정적 파일 (React 빌드 결과)
  │          ├── /api/       → api:8000
  │          ├── /files/     → api:8000 (로컬 저장소를 쓸 때)
  │          └── /storage/   → minio:9000/<버킷>
  ▼
api (gunicorn + uvicorn) ── db (PostgreSQL)
  │                      └─ minio (업로드 이미지, 생성 영상)
  ▼
redis ── worker (celery) ── ComfyUI (선택, GPU 컴퓨터)
```

| 서비스 | 역할 |
| --- | --- |
| `web` | 정적 파일 서빙과 API 프록시. 바깥으로 열리는 유일한 포트 |
| `api` | REST API. 시작 전에 `migrate`가 끝나야 뜬다 |
| `worker` | 이미지 분석, 피규어 생성, 루프 영상 생성 작업 |
| `migrate` | `alembic upgrade head`를 한 번 실행하고 종료 |
| `db` | PostgreSQL 16 |
| `redis` | 작업 큐 |
| `minio`, `minio-init` | S3 호환 저장소와 버킷 초기화 |

## 처음 배포하기

1. 서버에 Docker와 Docker Compose 플러그인을 설치합니다.
2. 저장소를 받고 환경 변수 파일을 만듭니다.

   ```bash
   git clone https://github.com/cjs1004ounds/Study_With_Me.git
   cd Study_With_Me
   cp .env.production.example .env.production
   ```

3. `.env.production`에서 최소한 아래 값은 꼭 바꿉니다.

   | 변수 | 설명 |
   | --- | --- |
   | `PUBLIC_ORIGIN` | 사이트 주소. CORS와 파일 주소에 쓰인다 |
   | `POSTGRES_PASSWORD` | DB 비밀번호 |
   | `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` | 저장소 계정 (비밀번호 8자 이상) |

   비밀번호는 `openssl rand -base64 24` 같은 명령으로 만들면 편합니다.

4. 실행합니다.

   ```bash
   make prod-up
   # 또는
   docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
   ```

5. 확인합니다.

   ```bash
   curl http://localhost/healthz       # nginx
   curl http://localhost/api/health    # API
   make prod-logs
   ```

## HTTPS 붙이기

nginx 컨테이너는 80번 포트만 엽니다. HTTPS는 앞단에서 처리하는 것을 권장합니다.

**Caddy를 같은 서버에 두는 경우**

`.env.production`에서 `WEB_PORT=8080`으로 바꾸고, Caddyfile을 아래처럼 작성합니다.

```
study.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Caddy가 인증서를 자동으로 발급하고 갱신합니다.

**Cloudflare를 쓰는 경우**

DNS를 프록시 모드(주황색 구름)로 두고 SSL 모드를 Full로 설정합니다.

## 업데이트

```bash
git pull
make prod-up
```

이미지를 다시 빌드하고, `migrate`가 새 마이그레이션을 적용한 뒤 `api`, `worker`가 다시 뜹니다.

## DB 마이그레이션

모델(`backend/app/models.py`)을 바꿨다면 마이그레이션 파일을 함께 커밋합니다.

```bash
make migration m="add study goal"
# backend/migrations/versions/ 에 생긴 파일을 확인하고 커밋
```

개발 환경은 `AUTO_CREATE_TABLES=true`(기본값)라 테이블이 자동으로 만들어지지만,
운영 환경은 `false`로 두고 마이그레이션으로만 스키마를 바꿉니다.

## 백업

```bash
# DB
docker compose -f docker-compose.prod.yml --env-file .env.production \
  exec -T db pg_dump -U study study_with_me | gzip > backup-$(date +%F).sql.gz

# 저장소 (볼륨 통째로)
docker run --rm -v study_with_me_minio-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/minio-$(date +%F).tar.gz -C /data .
```

볼륨 이름은 `docker volume ls`로 확인하세요. 폴더 이름에 따라 앞부분이 달라집니다.

## AWS로 옮길 때

| 지금 | AWS에서 |
| --- | --- |
| `db` | RDS for PostgreSQL |
| `redis` | ElastiCache for Redis |
| `minio` | S3 + CloudFront |
| `web`, `api`, `worker` | ECS Fargate 또는 EKS |

S3를 쓸 때는 아래처럼 바꾸면 됩니다. 코드 수정은 필요 없습니다.

```
S3_ENDPOINT_URL=          # 비워 두면 AWS S3
S3_PUBLIC_URL=https://cdn.example.com
S3_REGION=ap-northeast-2
S3_ACCESS_KEY=...         # IAM 역할을 쓰면 비워 둔다
S3_SECRET_KEY=...
```

버킷 안은 두 구역으로 나뉩니다.

| 경로 | 내용 | 공개 여부 |
| --- | --- | --- |
| `public/` | 피규어, 루프 영상, 배경 없는 캐릭터 이미지 | 누구나 받을 수 있게 열어 둠 |
| `private/` | 사용자가 올린 원본 이미지 | 닫아 둠. API가 주인을 확인하고 내려줌 |

AWS S3에서는 버킷의 퍼블릭 액세스 차단을 켠 채로 CloudFront만 `public/*`을 읽게 하는 방식을 권장합니다.
직접 공개해야 한다면 버킷 정책에서 `public/*` 경로만 `s3:GetObject`를 허용하세요.

## 영상 생성 API (fal) 연결

`GENERATOR=fal`로 바꾸면 그림을 그리는 단계는 건너뛰고, 올린 그림을 그대로 움직이는 영상으로 만듭니다.
GPU 서버가 필요 없고, 영상을 만든 만큼만 요금이 나옵니다.

```
GENERATOR=fal
FAL_API_KEY=...            # fal.ai > API Keys
MONTHLY_VIDEO_LIMIT=10     # 모든 사용자를 합쳐 한 달에 만들 수 있는 영상 묶음 수
WEEKLY_VIDEO_LIMIT=0       # 사용자마다 최근 7일 동안 만들 수 있는 영상 묶음 수 (다시 만들기 포함, 0이면 제한 없음)
```

- **올리는 그림**: 캐릭터가 책상에 앉아 공부하는 가로 그림 한 장(예: 1280x704). 직접 그리거나 이미지 생성 도구(ComfyUI 등)로 만들어서 올립니다.
- **만드는 영상**: 공부, 휴식 두 개. 같은 그림을 첫 장면과 끝 장면으로 함께 넘겨서 반복 재생해도 이어지는 부분이 눈에 띄지 않습니다.
- **비용**: 기본 모델(MiniMax H3 Max, 768P)은 초당 0.08달러라서 5초 영상 두 개에 약 0.80달러입니다. 모델은 `FAL_VIDEO_MODEL`로 바꿀 수 있습니다.
- **예산 보호**: `MONTHLY_VIDEO_LIMIT`에 닿으면 그 달에는 더 만들 수 없습니다. fal 계정의 자동 충전(Auto top-up)도 꺼 두세요.
- **한 영상만 실패할 때**: 공부 영상은 만들어졌는데 휴식 영상이 실패하면, 공부 영상을 쉬는 시간에도 쓰고 램플링을 완성합니다. 이미 낸 비용을 버리지 않기 위해서입니다. 공부 영상이 실패하면 작업 전체가 실패합니다.
- **잔액이 모자랄 때**: fal은 `403`과 함께 `User is locked. Reason: Exhausted balance.`를 돌려줍니다. 화면에는 "영상 생성 크레딧이 부족해요"로 나옵니다. 충전한 직후에는 결제가 반영될 때까지 잠깐 이 상태일 수 있습니다.
- **실패한 이유 보기**: fal이 돌려준 응답 코드와 내용을 워커 로그에 남깁니다.

  ```bash
  kubectl -n study-with-me logs deploy/worker --tail=50 | grep -i fal
  ```

## 캐릭터만 움직이는 방식 (stage)

`GENERATOR=stage`로 바꾸면 영상이 화면 전체를 덮지 않고, 캐릭터만 움직이면서 직접 그린 방의 책상 뒤에 앉습니다.

```
GENERATOR=stage
FAL_API_KEY=...        # 영상 만들기
GEMINI_API_KEY=...     # 무대 그림 그리기. 없으면 직접 만든 무대 그림만 받습니다.
```

만드는 순서는 이렇습니다.

1. **무대 그림**: 올린 캐릭터 그림을 보고 책상에 앉은 작은 피규어 모습을 그립니다. 배경은 초록색, 책상은 자홍색입니다. (`GEMINI_IMAGE_MODEL`, 기본값 `gemini-3.1-flash-image`)
   그린 뒤에 손이 책상선 아래로 얼마나 내려와 있는지 잽니다. 그림 높이의 3%보다 얕으면 손이 방의 공책 위에 놓이지 않아서 한 번 더 그리고, 둘 중 손이 깊은 그림을 씁니다. (`STAGE_PAINT_TRIES`, 기본값 2. 1이면 다시 그리지 않습니다) 잰 값은 워커 로그에 `hands reach`로 남습니다.
2. **영상**: 무대 그림을 fal로 5초짜리 영상 두 개(공부, 휴식)로 만듭니다.
3. **배경 빼기**: 워커가 영상에서 초록 배경과 자홍 책상을 뺍니다. 영상 하나에 30초쯤 걸립니다.
4. **저장**: 색은 위쪽 절반, 투명도는 아래쪽 절반에 쌓은 mp4로 저장합니다. 화면에서 두 절반을 합쳐서 그립니다.

- **직접 만든 그림 쓰기**: 초록 배경에 자홍 책상으로 직접 만든 가로 그림(예: 1280x704)을 올리면 1번을 건너뛰고 그 그림을 씁니다. 그림 모델의 결과가 마음에 들지 않을 때 씁니다.
- **비용**: 그림 한 장에 약 0.08달러(다시 그리면 두 배), 영상 두 개에 약 0.80달러입니다. 배경 빼기는 서버에서 해서 비용이 없습니다.
- **잘 안 되는 경우**: 캐릭터에 초록색이나 자홍색이 많으면 그 부분까지 지워질 수 있습니다. 이럴 때는 "배경을 깔끔하게 빼지 못했어요"로 실패합니다.
- **저장소 설정이 하나 필요합니다**: 화면이 영상의 색을 읽어서 합치기 때문에, 저장소가 다른 주소의 사이트에서 읽는 것을 허락해야 합니다. AWS S3라면 버킷에 CORS 설정을 넣습니다. ([AWS 준비하기](aws-setup.md#5-5-사이트에서-영상을-읽을-수-있게-하기-cors)) 이 설정이 없으면 캐릭터가 움직이지 않고 첫 장면 그림으로만 보입니다.

## 그림 읽기와 대사 쓰기 (Gemini) 연결

`ANALYZER=gemini`로 바꾸면 올린 그림과 설명을 Gemini가 함께 읽어서 소개, 색, 말투, 상황별 대사를 씁니다.
프로필 화면의 "이 말투로 대사 바꾸기"도 적어 준 말투 그대로 새로 씁니다. ("츤데레 선배", "말끝에 냥"처럼 자유롭게 적어도 됩니다)

```
ANALYZER=gemini
GEMINI_API_KEY=...             # Google AI Studio > API keys
GEMINI_MODEL=gemini-3.5-flash  # 바꾸고 싶을 때만
DAILY_LINE_REWRITE_LIMIT=20    # 사용자마다 하루에 대사를 다시 쓸 수 있는 횟수
```

- **막히지 않게**: 키가 없거나, 한도를 넘었거나, 답이 이상하면 색과 낱말만 보는 기본 방식(`heuristic`)으로 대신합니다. 만들기가 실패하지는 않습니다.
- **횟수 제한**: 대사 다시 쓰기는 하루 횟수를 넘으면 정해 둔 대사로 바꿔 줍니다.
- **보내는 것**: 올린 그림(긴 쪽 1024px로 줄인 사본), 캐릭터 이름, 적어 준 성격과 말투. 그 밖의 정보는 보내지 않습니다.
- **실패한 이유 보기**: 응답 코드와 내용을 로그에 남깁니다. 분석은 `worker`, 대사 다시 쓰기는 `api`에서 일어납니다.

  ```bash
  kubectl -n study-with-me logs deploy/worker --tail=50 | grep -i gemini
  kubectl -n study-with-me logs deploy/api --tail=50 | grep -i -E "gemini|line rewrite"
  ```

### 이미 만든 캐릭터의 책상선 다시 정리하기

배경을 빼는 방식이 바뀌면 새로 만드는 캐릭터에만 적용됩니다. 이미 만든 무대 캐릭터는 아래 명령으로 지금 방식을 다시 적용할 수 있습니다. 영상을 새로 만들지 않아서 돈이 들지 않고, 고친 영상은 새 이름으로 올린 뒤 옛 파일을 지웁니다.

- **원본 영상이 남아 있으면** 원본에서 배경을 처음부터 다시 뺍니다. 영상을 만들 때 배경을 빼기 전의 원본을 비공개로 남겨 둡니다. (캐릭터 하나에 영상 두 개, 합쳐서 10MB쯤)
- **원본이 없으면**(원본을 남기기 전에 만든 캐릭터) 저장된 영상의 책상선 근처(손, 소매, 몸의 아랫선)만 다시 정리합니다.

```bash
# 고칠 캐릭터 보기
kubectl -n study-with-me exec deploy/api -- python -m app.tools.restage --all --dry-run
# 전부 고치기 (캐릭터 하나에 수십 초)
kubectl -n study-with-me exec deploy/api -- python -m app.tools.restage --all
# 한 캐릭터만
kubectl -n study-with-me exec deploy/api -- python -m app.tools.restage <캐릭터 id>
```

이미 고친 캐릭터는 건너뜁니다. 배경 빼기를 또 고쳐서 이미 고친 캐릭터에도 다시 적용하려면 `--force`를 붙입니다. 화면은 고친 영상인지 표시를 보고, 고치지 않은 영상만 화면에서 따로 손봅니다.

### 공부하는 동안 쓰는 기능

같은 키와 모델로 공부 화면과 공부 기록 화면에서도 다섯 가지를 합니다. 모두 로그인한 사용자만 쓸 수 있고, `api`에서 일어납니다.

| 기능 | 하는 일 | 쓸 수 없을 때 |
| --- | --- | --- |
| 말 걸기 | 대화 기록에서 말을 걸면 캐릭터가 자기 말투로 한두 문장 답합니다. | 입력창이 보이지 않습니다. |
| 할 일 나누기 | 할 일 하나를 작은 단계 2~5개로 나눠서 보여 주고, 누르면 그 단계들로 바꿉니다. | 단추가 보이지 않습니다. |
| 하루의 첫 인사 | 공부 화면을 열 때 남은 할 일과 최근 기록을 보고 그날의 첫 인사를 미리 받아 둡니다. 캐릭터마다 하루에 한 번입니다. | 미리 써 둔 대사를 씁니다. |
| 마칠 때 한마디 | 그날 공부한 시간과 끝낸 일에 맞춰 마무리 인사를 씁니다. | 미리 써 둔 대사를 씁니다. |
| 지난 일주일 돌아보기 | 공부 기록 화면에서, 지난 7일 동안 가장 오래 같이 공부한 캐릭터의 말투로 기록을 두세 문장으로 돌아봅니다. 하루에 한 번 받고 브라우저에 남깁니다. | 칸이 보이지 않습니다. |

```
DAILY_TALK_LIMIT=40     # 사용자마다 하루에 말을 걸 수 있는 횟수
DAILY_ASSIST_LIMIT=30   # 사용자마다 하루에 할 일 나누기, 첫 인사, 마칠 때 한마디, 돌아보기를 쓸 수 있는 횟수 (합쳐서)
```

- **보내는 것**: 캐릭터의 이름, 소개, 성격, 말투, 대사 몇 개와, 사용자가 건 말, 최근에 주고받은 말 8개까지, 지금이 집중 시간인지, 오늘 공부한 시간, 지금 하는 일. 첫 인사는 어제와 오늘 공부한 시간, 목표, 연속 일수, 남은 할 일 8개까지. 마칠 때는 오늘 공부한 시간, 목표, 연속 일수, 끝낸 일 8개까지. 할 일 나누기는 그 할 일의 글만 보냅니다. 돌아보기는 지난 7일의 날짜별 공부 시간, 그 전 7일의 합계, 연속 일수를 보냅니다.
- **대화 기록이 있는 곳**: 주고받은 말은 서버에 저장하지 않습니다. 사용자의 브라우저에만 캐릭터마다 80개까지 남습니다.
- **빨리 받기**: 한두 마디를 받는 일(말 걸기, 첫 인사, 마칠 때 한마디)은 생각하는 단계를 가장 낮게(`thinkingLevel: MINIMAL`), 할 일 나누기와 돌아보기는 한 단계 위로(`LOW`) 잡아서 보냅니다. 모델이 이 설정을 받지 않으면 설정 없이 다시 보내고, 그 뒤로는 붙이지 않습니다.
- **캐릭터가 지키는 것**: 공부 친구로서 짧게 말합니다. 연인 역할을 하지 않고, 사용자가 많이 힘들어 보이면 가까운 사람이나 자살예방상담전화 109를 권하도록 요청 문구에 적어 두었습니다. (`backend/app/generators/buddy.py`)
- **실패한 이유 보기**

  ```bash
  kubectl -n study-with-me logs deploy/api --tail=50 | grep -i -E "talk failed|task split failed|remark failed|week review failed"
  ```

## 보안과 남용 막기

| 무엇을 막나 | 어떻게 | 바꾸는 곳 |
| --- | --- | --- |
| 계정을 여러 개 만들어 비용이 드는 작업 몰아 쓰기 | 모든 사용자를 합친 하루 한도. 넘으면 캐릭터 만들기는 내일 다시 하라고 알리고, 글 모델 기능은 정해 둔 대사로 바꿉니다. | `SERVICE_DAILY_CHARACTER_LIMIT=30`, `SERVICE_DAILY_MODEL_LIMIT=2000` (0이면 제한 없음) |
| 비밀번호 무작위 대입, 계정 대량 생성 | 로그인과 가입은 IP마다 1분에 10번, 그 밖의 요청은 초당 50번 | `k8s/overlays/k3s/middlewares.yaml` |
| 아주 큰 요청 | 요청 하나에 32MB까지 | `body-limit` 미들웨어, nginx `client_max_body_size` |
| 압축 폭탄 그림 | 펼쳤을 때 3600만 픽셀(약 6000x6000)이 넘으면 받지 않습니다. | `backend/app/images.py` |
| 다른 곳의 스크립트 실행 | 화면은 우리 사이트와 파일 저장소에서만 불러옵니다. (Content-Security-Policy) | nginx 설정, 웹 이미지의 `ASSET_ORIGINS` (기본 `https://*.amazonaws.com`) |
| 검색 수집 | 첫 화면만 검색에 나오고, 메신저 미리보기 봇은 초대 링크를 열 수 있습니다. | `frontend/public/robots.txt` |

파일 저장소 주소를 바꾸면(예: CloudFront) 웹 배포에 `ASSET_ORIGINS` 환경 변수를 그 주소로 넣어야 그림과 영상이 보입니다.
정책을 바꾼 뒤에는 `python scripts/qa/csp.py`로 주요 화면에서 막히는 것이 없는지 확인합니다.

## 영상 생성 서버(ComfyUI) 연결

`GENERATOR=comfyui`로 바꾸면 피규어와 루프 영상을 ComfyUI로 만듭니다.
GPU가 있는 컴퓨터에서 ComfyUI를 실행하고, 워커가 그 주소에 접근할 수 있어야 합니다.

```
GENERATOR=comfyui
COMFYUI_URL=http://192.168.0.10:8188
```

워크플로 파일 준비 방법은 [backend/app/generators/workflows/README.md](../backend/app/generators/workflows/README.md)에 있습니다.

## 문제 해결

| 증상 | 확인할 것 |
| --- | --- |
| `api`가 계속 재시작됨 | `docker compose ... logs migrate` 에서 마이그레이션 오류 확인 |
| 영상이 안 보임 | `PUBLIC_ORIGIN`이 실제 접속 주소와 같은지, `/storage/` 경로가 열리는지 |
| 업로드가 413 오류 | nginx `client_max_body_size`(32MB)와 `MAX_UPLOAD_MB` 값 |
| 생성이 멈춰 있음 | `worker` 로그, `redis` 상태, ComfyUI 주소 |
| 이메일 로그인이 429 오류 | 한 계정에서 15분 안에 비밀번호를 10번 틀리면 15분쯤 막힙니다. (`LOGIN_FAIL_LIMIT`, `LOGIN_FAIL_WINDOW_MIN`) |
