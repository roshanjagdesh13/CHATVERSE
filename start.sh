#!/bin/sh
set -eu
cd "$(dirname "$0")"
command -v node >/dev/null && command -v npm >/dev/null || { echo "Install Node 24 and npm first." >&2; exit 1; }
exec npm run bootstrap
