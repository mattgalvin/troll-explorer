#!/usr/bin/env bash
# Create a self-signed certificate for https://localhost. Browsers will warn about it.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p certs
if [[ -f certs/localhost.pem && -f certs/localhost-key.pem && "${1:-}" != "--force" ]]; then
  echo "Certificate already exists in certs/ (use --force to replace it)"
  exit 0
fi
(umask 077 && openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj /CN=localhost \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -keyout certs/localhost-key.pem -out certs/localhost.pem 2>/dev/null)
echo "Created certs/localhost.pem, valid for one year"
