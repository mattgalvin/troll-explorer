#!/usr/bin/env bash
# Run everything that CI runs.
set -euo pipefail
cd "$(dirname "$0")/.."
(cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest -q)
(cd frontend && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build && npm run build:site &&
  npm run test:e2e)
