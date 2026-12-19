#!/bin/sh
# Start the web dev server (live reload off) with the API proxied to a running apiserver, see README.md.
cd "$(dirname "$0")/.." || exit 1
PORT=${CLEARML_WEB_DEV_PORT:-4210}
exec npx ng serve --port "$PORT" --host 127.0.0.1 --proxy-config dev/web-proxy.config.mjs --live-reload false
