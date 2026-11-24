#!/bin/sh
set -eu
origin=${PUBLIC_ORIGIN:-http://localhost:8080}
curl --fail --retry 20 --retry-connrefused --retry-delay 1 "$origin/api/health" | python3 -c 'import json,sys; assert json.load(sys.stdin)["database"]=="ok"'
curl -fsS "$origin/" | grep -q 'ResilioLab'
