#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
# Both entry points operate on the same Compose project and database volume.
if [ ! -e .env ] && [ -f ../src/compose.yaml ] && [ -f ../.env ] && [ -f simulation/Dockerfile ]; then
  ln -s ../.env .env
elif [ ! -e .env ] && [ -f src/.env ] && [ -f src/compose.yaml ]; then
  ln -s src/.env .env
fi
if [ ! -e .env ]; then
  (umask 077; set -C; sed "s/^POSTGRES_PASSWORD=$/POSTGRES_PASSWORD=$(openssl rand -hex 32)/" .env.example > .env)
fi
