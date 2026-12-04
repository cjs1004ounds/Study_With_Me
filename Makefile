# 자주 쓰는 명령 모음. `make help`로 목록을 볼 수 있다.

COMPOSE_PROD = docker compose -f docker-compose.prod.yml --env-file .env.production

.PHONY: help install dev-api dev-web test lint format qa qa-friends qa-csp migrate migration up down prod-up prod-down prod-logs prod-migrate k8s-images k8s-local k8s-check k3s-deploy

help:
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  %-14s %s\n", $$1, $$2}'

install: ## 백엔드, 프론트엔드 의존성 설치
	cd backend && pip install -r requirements.txt -r requirements-dev.txt
	cd frontend && npm ci

dev-api: ## API 개발 서버 (http://localhost:8000)
	cd backend && uvicorn app.main:app --reload

dev-web: ## 프론트엔드 개발 서버 (http://localhost:5173)
	cd frontend && npm run dev

test: ## 백엔드, 프론트엔드 테스트
	cd backend && python -m pytest -q
	cd frontend && npm test

lint: ## 린트와 타입 검사
	cd backend && ruff check . && ruff format --check .
	cd frontend && npm run lint && npm run build

format: ## 코드 정리
	cd backend && ruff format . && ruff check . --fix

migrate: ## DB를 최신 버전으로 올리기
	cd backend && alembic upgrade head

migration: ## 모델 변경으로 새 마이그레이션 만들기 (make migration m="설명")
	cd backend && alembic revision --autogenerate -m "$(m)"

up: ## Docker Compose로 개발 환경 전체 실행
	docker compose up --build

down: ## 개발 환경 종료
	docker compose down

prod-up: ## 운영 구성 실행 (.env.production 필요)
	$(COMPOSE_PROD) up -d --build

prod-down: ## 운영 구성 종료
	$(COMPOSE_PROD) down

prod-logs: ## 운영 구성 로그 보기
	$(COMPOSE_PROD) logs -f --tail=100

prod-migrate: ## 운영 DB 마이그레이션만 다시 실행
	$(COMPOSE_PROD) run --rm migrate

qa: ## 주요 화면을 브라우저로 한 바퀴 돌면서 문제 찾기 (넓은 화면, 휴대폰)
	python scripts/qa/walkthrough.py --tag desktop --width 1440 --height 900
	python scripts/qa/walkthrough.py --tag phone --width 390 --height 844

qa-csp: ## 운영용 Content-Security-Policy를 걸고 주요 화면에서 막히는 것이 있는지 보기
	python scripts/qa/csp.py

qa-friends: ## 친구 기능을 두 사람이 쓰듯이 브라우저 두 개로 돌려 보기 (넓은 화면, 휴대폰)
	python scripts/qa/friends.py --tag desktop --width 1440 --height 900
	python scripts/qa/friends.py --tag phone --width 390 --height 844

k8s-images: ## 쿠버네티스 로컬 배포용 이미지 빌드
	docker build -t study-with-me-api:dev backend
	docker build -t study-with-me-web:dev --target prod frontend

k8s-local: ## 내 컴퓨터의 k3d 클러스터에 배포
	kubectl apply -k k8s/overlays/local

k8s-check: ## 매니페스트가 잘 만들어지는지 확인
	kubectl kustomize k8s/overlays/local > /dev/null && echo "local ok"

k3s-deploy: ## EC2(k3s)에 배포하고 새 이미지로 다시 시작 (서버에서 실행)
	kubectl apply -k k8s/overlays/k3s
	kubectl -n study-with-me rollout restart deploy/api deploy/worker deploy/web
