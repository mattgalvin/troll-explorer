#!/usr/bin/env bash
# Run the API on port 8000 and the front end on https://localhost:8443. Ctrl+C stops both.
set -euo pipefail
cd "$(dirname "$0")/.."
(cd backend && uv run alembic upgrade head)
trap 'trap - EXIT INT TERM; kill 0' EXIT INT TERM
(cd backend && exec uv run uvicorn app.main:create_app --factory --reload --host 127.0.0.1 --port 8000) &
(cd frontend && exec npm run dev) &
wait -n
