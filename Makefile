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
	cd src/simulation && ruff check .
	cd src/frontend && npm run lint
	cd src/gateway && npm run lint
	cd src/integrations && npm run lint
format:
	cd src/integrations && npm run format
	cd src/frontend && npm run format
	cd src/gateway && npm run format
	cd src/simulation && ruff format .
