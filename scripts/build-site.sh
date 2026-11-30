#!/usr/bin/env bash
# Build the static site into data/site. Nothing is published.
#   --preview         then serve it on this computer
#   --refresh-images  fetch every photo from Lightroom again
#   --allow-empty     build even if no visits are published
set -euo pipefail
cd "$(dirname "$0")/.."
preview=false
options=()
for argument in "$@"; do
  case "$argument" in
    --preview) preview=true ;;
    --refresh-images | --allow-empty) options+=("$argument") ;;
    *)
      echo "Unknown option: $argument" >&2
      exit 2
      ;;
  esac
done
(cd backend && uv run python -m app.export "${options[@]}")
(cd frontend && npm run build:site)
(cd backend && uv run python -m app.export.pages)
if "$preview"; then
  cd backend && exec uv run python -m app.export.preview
fi
