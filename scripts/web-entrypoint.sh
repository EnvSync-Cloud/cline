#!/bin/sh
# Docker injects HOSTNAME as the container id. Next's standalone server binds
# that name, so a 127.0.0.1 healthcheck never reaches it. Bind every interface.
set -e
export HOSTNAME=0.0.0.0
export PORT="${PORT:-3000}"
if [ -n "${LOCAL_UPLOAD_DIR:-}" ]; then
  mkdir -p "$LOCAL_UPLOAD_DIR"
fi
if [ "$#" -gt 0 ]; then
  exec "$@"
fi
exec node apps/web/server.js
