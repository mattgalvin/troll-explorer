#!/usr/bin/env bash
# Prepare a checkout for development. Needs uv, Node.js and openssl on the PATH.
set -euo pipefail
cd "$(dirname "$0")/.."
for tool in uv node npm openssl; do
  command -v "$tool" >/dev/null || { echo "Missing: $tool (see README.md)" >&2; exit 1; }
done
[[ -f .env ]] || cp .env.example .env
(cd backend && uv sync --locked)
(cd frontend && npm ci)
scripts/dev-cert.sh
(cd backend && uv run alembic upgrade head)
echo "Ready. Start the application with scripts/dev.sh"
