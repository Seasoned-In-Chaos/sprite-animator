.PHONY: dev backend-dev frontend-dev build up down test lint clean download-models

# Development (both servers)
dev: backend-dev frontend-dev

# Backend development server
backend-dev:
	cd backend && venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000

# Frontend development server
frontend-dev:
	npm run dev

# Docker build & run
build:
	docker compose build

up:
	docker compose up -d

down:
	docker compose down

# Testing
test-backend:
	cd backend && venv/Scripts/python.exe -m pytest tests/ -v

test-frontend:
	npm test

test: test-backend test-frontend

# Linting
lint-backend:
	cd backend && venv/Scripts/python.exe -m ruff check app/ tests/

lint-frontend:
	npm run lint

lint: lint-backend lint-frontend

# Clean
clean:
	rm -rf backend/data/sprite-animator.db
	rm -rf backend/data/uploads/*
	rm -rf backend/data/exports/*
	rm -rf backend/test_data/
	rm -rf backend/.pytest_cache/
	rm -rf backend/__pycache__/

# Download ML models (run once)
download-models:
	cd backend && venv/Scripts/python.exe scripts/download_models.py

# Install backend dependencies
install-backend:
	cd backend && python -m venv venv
	cd backend && venv/Scripts/pip.exe install -r requirements.txt

# Install frontend dependencies
install-frontend:
	npm install

# Full install
install: install-backend install-frontend
	@echo "Installation complete. Run 'make dev' to start development."
