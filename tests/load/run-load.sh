#!/usr/bin/env bash
# Run a k6 script against the local Cline stack.
# Usage: bash tests/load/run-load.sh [--rabbit] [tests/load/full-suite.js]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

RABBIT=0
SCRIPT="tests/load/full-suite.js"
for arg in "$@"; do
  if [[ "$arg" == "--rabbit" ]]; then
    RABBIT=1
  else
    SCRIPT="$arg"
  fi
done

if ! command -v k6 >/dev/null 2>&1; then
  echo "k6 is not on PATH (expected /opt/homebrew/bin/k6)" >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "node is not on PATH" >&2
  exit 1
fi

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source ./.env
  set +a
fi

code_of() {
  curl -s -o /dev/null -w "%{http_code}" --max-time 5 "$1" || true
}

web_code="$(code_of "http://localhost:3000/api/auth/whoami")"
if [[ "$web_code" != "200" && "$web_code" != "401" ]]; then
  echo "next dev is not healthy on :3000 (whoami HTTP ${web_code:-000})" >&2
  exit 1
fi

if ! node -e 'const n=require("net"); const s=n.connect(1234,"127.0.0.1",()=>{s.end(); process.exit(0)}); s.on("error",()=>process.exit(1)); setTimeout(()=>process.exit(1),3000)'; then
  echo "Hocuspocus is not accepting TCP on :1234" >&2
  exit 1
fi

remove_rabbit() {
  if [[ "$RABBIT" == "1" ]] && command -v docker >/dev/null 2>&1; then
    docker rm -f cline-load-rabbit >/dev/null 2>&1 || true
  fi
}

if [[ "$RABBIT" == "1" ]]; then
  if ! command -v docker >/dev/null 2>&1; then
    echo "docker is required for --rabbit" >&2
    exit 1
  fi
  docker rm -f cline-load-rabbit >/dev/null 2>&1 || true
  docker run -d --name cline-load-rabbit --tmpfs /var/lib/rabbitmq -p 5672:5672 rabbitmq:3-management
  echo "Temporary RabbitMQ is on amqp://guest:guest@127.0.0.1:5672 (container cline-load-rabbit)."
  echo "Restart the sync service with AMQP_URL=amqp://guest:guest@127.0.0.1:5672 so inbound webhooks drain through it."
fi

mkdir -p tests/load/results
status=0
cleanup() {
  purge_args=""
  if [ "${LOAD_PURGE:-}" = "1" ]; then purge_args="--purge"; fi
  node packages/config/with-root-env.mjs node tests/load/cleanup.mjs $purge_args || true
  remove_rabbit
}
trap cleanup EXIT

node packages/config/with-root-env.mjs node tests/load/setup.mjs
set +e
k6 run "$SCRIPT"
status=$?
set -e
exit "$status"
