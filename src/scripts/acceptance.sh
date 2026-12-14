#!/usr/bin/env bash
# Each invocation creates its own project, database volume and ephemeral host port.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p test-results
logfile=$(mktemp "test-results/acceptance-$(date +%Y%m%dT%H%M%S)-XXXXXX.log")
exec > >(tee "$logfile") 2>&1
echo "Registro de aceptación: $logfile"
export COMPOSE_PROJECT_NAME="resiliolab-check-$(openssl rand -hex 6)"
export POSTGRES_PASSWORD="$(openssl rand -hex 32)"
export E2E_PASSWORD="$(openssl rand -hex 16)"
export GATEWAY_PORT=0 PUBLIC_ORIGIN=http://localhost:8080 COOKIE_SECURE=false
dc() { docker compose -f compose.yaml -f compose.e2e.yaml "$@"; }
cleanup() { dc down --volumes --remove-orphans; }
docker info >/dev/null
trap cleanup EXIT
dc up --build -d gateway
dc build browser
# The normal simulation entrypoint owns migrations. Wait for its HTTP server.
dc exec -T simulation python - <<'PYREADY'
import time
from urllib.request import urlopen

for attempt in range(60):
    try:
        with urlopen("http://localhost:8000/api/health", timeout=2) as response:
            if response.status == 200:
                break
    except OSError:
        pass
    time.sleep(.5)
else:
    raise SystemExit("FastAPI no respondió después de las migraciones")
PYREADY
dc exec -T -e RESILIOLAB_TEST_DATABASE=1 simulation python -m unittest discover -v
dc exec -T integrations node --test
dc exec -T gateway npm run lint
dc exec -T gateway npm test
dc run --rm browser node run.mjs first
dc run --rm browser node run.mjs architectures
dc stop simulation
dc restart db
dc up -d --wait db
dc start simulation
dc run --rm browser node run.mjs reopened
