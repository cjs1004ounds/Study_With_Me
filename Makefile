# 자주 쓰는 명령 모음. `make help`로 목록을 볼 수 있다.

COMPOSE_PROD = docker compose -f docker-compose.prod.yml --env-file .env.production

.PHONY: help install dev-api dev-web test lint format migrate migration up down prod-up prod-down prod-logs prod-migrate

help:
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  %-14s %s\n", $$1, $$2}'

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
