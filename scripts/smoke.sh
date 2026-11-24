#!/bin/sh
set -eu
origin=${PUBLIC_ORIGIN:-http://localhost:8080}
response=$(mktemp)
trap 'rm -f "$response"' EXIT

fetch() {
  url=$1
  attempt=1
  while ! curl --fail --silent --show-error --connect-timeout 2 --max-time 4 \
      --output "$response" "$url"; do
    if [ "$attempt" -ge 20 ]; then
      echo "Sin respuesta válida en $url tras $attempt intentos. Consulta docker compose logs --tail=80 gateway simulation." >&2
      return 1
    fi
    attempt=$((attempt + 1))
    sleep 1
  done
}

fetch "$origin/api/health"
python3 - "$response" <<'PY'
import json
import sys

with open(sys.argv[1]) as response:
    try:
        health = json.load(response)
    except ValueError:
        sys.exit("La ruta /api/health respondió con un cuerpo JSON inválido")
if not isinstance(health, dict) or health.get("database") != "ok":
    sys.exit("La ruta /api/health no confirmó la conexión a PostgreSQL")
PY
fetch "$origin/"
grep -q 'ResilioLab' "$response" || { echo "La portada no contiene ResilioLab" >&2; exit 1; }
echo "Smoke final OK"
