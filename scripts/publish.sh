#!/usr/bin/env bash
# Build the static site, show what will change and, once confirmed, publish it to the
# gh-pages branch. To look at the site first, run scripts/build-site.sh --preview.
#   --refresh-images  fetch every photo from Lightroom again
#   --allow-empty     publish even if no visits are published
set -euo pipefail
cd "$(dirname "$0")/.."
for argument in "$@"; do
  case "$argument" in
    --refresh-images | --allow-empty) ;;
    *)
      echo "Unknown option: $argument" >&2
      exit 2
      ;;
  esac
done
scripts/build-site.sh "$@"
cd backend && exec uv run python -m app.export.publish
