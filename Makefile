SHELL := /bin/sh
.PHONY: up stop check smoke format lint acceptance
up:
	./scripts/setup.sh
	docker compose up --build -d
stop:
	docker compose down
smoke:
	./scripts/smoke.sh
check:
	docker compose config --quiet
	docker compose exec -T simulation python -m unittest discover -v
	docker compose exec -T integrations node --test
	docker compose exec -T gateway npm run lint
	docker compose exec -T gateway npm test
	docker compose build frontend
acceptance:
	./scripts/acceptance.sh
lint:
	cd apps/simulation && ruff check .
	cd apps/frontend && npm run lint
	cd apps/gateway && npm run lint
	cd apps/integrations && npm run lint
format:
	cd apps/integrations && npm run format
	cd apps/frontend && npm run format
	cd apps/gateway && npm run format
	cd apps/simulation && ruff format .
