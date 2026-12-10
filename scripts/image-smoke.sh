#!/usr/bin/env bash
# Smoke test of the deployed Docker image (#727). Builds the `runner` stage of the root `Dockerfile` and runs it the
# way Railway does (`railway.toml`, `docs/ops/deploy.md`) against throwaway PostgreSQL and Redis containers:
#   1. pre-deploy  `sh ./scripts/railway-predeploy.sh` on an empty database (migrations, role-ACL sync);
#   2. first setup `yarn initialize --no-examples` (the one-time runbook step);
#   3. app         `sh ./scripts/railway-start.sh` with its default `CACHE_STRATEGY=redis`;
#   4. worker      `sh ./scripts/railway-worker.sh`;
#   5. offline     the pre-deploy, first setup and worker run on a network with no route out, and one more app start
#                  there must answer `/api/healthz`: the image prepares Yarn at build time, so no start downloads it
#                  (#961);
#   6. cli         `yarn mercato foundation club-jobs status` (without egress) loads every generated registry: no
#                  "Failed to load generated registry" line (#1374); the worker's log is checked for it too;
#   7. checks      `node scripts/smoke.mjs` (health incl. the Redis probe, sign-in page, headers, an authenticated
#                  call), one more authenticated call behind an RBAC feature check, and the worker still running.
# The smoke account is the super-admin, who signs in with an e-mailed code (staff second factor, #736). The app alone
# runs with `OM_TEST_MODE=1`, which only writes every e-mail to a capture file (a directory of this run, mounted into
# the container) that `smoke.mjs` reads the code from; the auth limits stay on (no `OM_TEST_AUTH_RATE_LIMIT_MODE`).
# Exits 0 when every step passes; otherwise prints the containers' logs and exits 1. Every container, the network and
# the published port are this run's own (random names, a random host port); nothing outlives the run.
#
#   scripts/image-smoke.sh                     build the image, then run the checks
#   IMAGE=<tag> SKIP_BUILD=1 scripts/image-smoke.sh   check an image built before
#
# Needs Docker and Node. Never point it at a real or dev database: it creates its own.
set -euo pipefail

cd "$(dirname "$0")/.."

RUN_ID="vereino-image-smoke-$$-$(date +%s)"
IMAGE="${IMAGE:-$RUN_ID:runner}"
POSTGRES_IMAGE="${POSTGRES_IMAGE:-pgvector/pgvector:pg17-trixie}"
REDIS_IMAGE="${REDIS_IMAGE:-redis:7.4-alpine}"
NETWORK="$RUN_ID-net"
# No route out (`--internal`): the containers that must start without egress (#961). It cannot publish a port, so the
# app that `smoke.mjs` checks runs on `$NETWORK` and its offline start is checked from inside the container.
INTERNAL="$RUN_ID-internal"
DB="$RUN_ID-db"
REDIS="$RUN_ID-redis"
APP="$RUN_ID-app"
WORKER="$RUN_ID-worker"
APP_OFFLINE="$RUN_ID-app-offline"
SMOKE_EMAIL="smoke@vereino.test"
SMOKE_PASSWORD="Smoke-1-$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"
STARTED=()
# The capture directory is bind-mounted into the app container, so the Docker daemon must see it at the same path. On
# the self-hosted runners every job has a private /tmp (`PrivateTmp=yes`) and the rootless daemon runs outside it: a
# directory under /tmp would not exist for the daemon, which would mount an empty one the container user cannot write,
# and every sign-in would fail with 503 (#1351). `RUNNER_TEMP` lies in the runner's work directory, which both see.
SCRATCH_ROOT="${RUNNER_TEMP:-${TMPDIR:-/tmp}}"
CAPTURE_DIR="$(mktemp -d -p "$SCRATCH_ROOT")"
CAPTURE_FILE="$CAPTURE_DIR/email-capture.jsonl"
# The output of `docker build` and of the app's `docker run`, read to decide whether a failure is worth one more try.
STEP_LOG="$(mktemp -p "$SCRATCH_ROOT")"
# Yarn 4's HTTP client (got 11) crashes with this instead of retrying a failed download; it happens inside the image
# build when several jobs download at once through the rootless Docker network (#1351).
YARN_RETRY_CRASH='The `onCancel` handler was attached after the promise settled'
# A published host port that the shared rootless Docker handed out while the host already used it (#1351).
PORT_BIND_ERROR='failed programming external connectivity|PortManager\.AddPort\(\)|address already in use|port is already allocated'
ATTEMPTS=3

log() { printf '[image-smoke] %s\n' "$*"; }

cleanup() {
  local code=$?
  if [ "$code" -ne 0 ]; then
    for name in "${STARTED[@]}"; do
      printf '\n----- logs of %s -----\n' "$name"
      docker logs --tail 200 "$name" 2>&1 || true
    done
  fi
  for name in "${STARTED[@]}"; do docker rm -f "$name" >/dev/null 2>&1 || true; done
  docker network rm "$NETWORK" "$INTERNAL" >/dev/null 2>&1 || true
  if [ "${SKIP_BUILD:-0}" != "1" ]; then docker image rm "$IMAGE" >/dev/null 2>&1 || true; fi
  rm -rf "$CAPTURE_DIR" "$STEP_LOG" 2>/dev/null || true
  exit "$code"
}
trap cleanup EXIT

fail() { log "FAIL: $*"; exit 1; }

# Builds the runner stage; builds again (the cached layers make it short) only when Yarn crashed on a download.
build_image() {
  local attempt
  for attempt in $(seq 1 "$ATTEMPTS"); do
    if docker build --target runner -t "$IMAGE" . 2>&1 | tee "$STEP_LOG"; then return 0; fi
    if [ "$attempt" -ge "$ATTEMPTS" ] || ! grep -qF "$YARN_RETRY_CRASH" "$STEP_LOG"; then return 1; fi
    log "Yarn crashed on a download inside the build (#1351); building again ($((attempt + 1)) of $ATTEMPTS)"
    sleep $((attempt * 10))
  done
}

if [ "${SKIP_BUILD:-0}" != "1" ]; then
  log "building the runner stage as $IMAGE"
  build_image || fail "docker build failed"
fi

docker network create "$NETWORK" >/dev/null
docker network create --internal "$INTERNAL" >/dev/null
docker run -d --name "$DB" --network "$NETWORK" \
  -e POSTGRES_DB=vereino -e POSTGRES_USER=vereino -e POSTGRES_PASSWORD=smoke "$POSTGRES_IMAGE" >/dev/null
STARTED+=("$DB")
docker run -d --name "$REDIS" --network "$NETWORK" "$REDIS_IMAGE" >/dev/null
STARTED+=("$REDIS")
docker network connect "$INTERNAL" "$DB"
docker network connect "$INTERNAL" "$REDIS"

log "offline: the internal network has no route to the Yarn registry"
if docker run --rm --network "$INTERNAL" "$IMAGE" \
  node -e "fetch('https://repo.yarnpkg.com/').then(() => process.exit(0), () => process.exit(1))"; then
  fail "a container on $INTERNAL reached repo.yarnpkg.com, so the offline steps prove nothing"
fi

log "waiting for PostgreSQL"
for _ in $(seq 1 60); do
  if docker exec "$DB" pg_isready -U vereino -d vereino -h 127.0.0.1 >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$DB" pg_isready -U vereino -d vereino -h 127.0.0.1 >/dev/null || fail "PostgreSQL did not start"
docker exec "$DB" psql -q -U vereino -d vereino \
  -c 'CREATE EXTENSION IF NOT EXISTS vector;' -c 'CREATE EXTENSION IF NOT EXISTS pgcrypto;'

APP_URL="http://127.0.0.1:3000"
ENV_ARGS=(
  -e "DATABASE_URL=postgres://vereino:smoke@$DB:5432/vereino"
  -e "REDIS_URL=redis://$REDIS:6379"
  -e "JWT_SECRET=$RUN_ID-jwt"
  -e "APP_URL=$APP_URL"
  -e "NEXT_PUBLIC_APP_URL=$APP_URL"
  -e "TENANT_DATA_ENCRYPTION_FALLBACK_KEY=$RUN_ID-encryption"
  -e "OM_ENABLE_ENTERPRISE_MODULES=false"
  -e "OM_DISABLE_EMAIL_DELIVERY=1"
  -e "AUTO_SPAWN_SCHEDULER=false"
)

log "pre-deploy: railway-predeploy.sh on the empty database"
docker run --rm --network "$INTERNAL" "${ENV_ARGS[@]}" "$IMAGE" sh ./scripts/railway-predeploy.sh \
  || fail "the pre-deploy script failed (without egress)"

log "first setup: yarn initialize --no-examples"
docker run --rm --network "$INTERNAL" "${ENV_ARGS[@]}" \
  -e "OM_INIT_SUPERADMIN_EMAIL=$SMOKE_EMAIL" -e "OM_INIT_SUPERADMIN_PASSWORD=$SMOKE_PASSWORD" \
  "$IMAGE" yarn initialize --no-examples || fail "yarn initialize failed (without egress)"

# A CLI process that could not load a generated registry logs this and runs on without the registry's entries (#1374:
# the bootstrap registry reached `.tsx` sources, and the worker ran without the notification delivery strategies).
BOOTSTRAP_FAILURE='Failed to load generated registry|Failed to load the app-level DI module'

log "cli: yarn mercato foundation club-jobs status loads every generated registry"
CLI_LOG="$(mktemp -p "$SCRATCH_ROOT")"
docker run --rm --network "$INTERNAL" "${ENV_ARGS[@]}" "$IMAGE" yarn mercato foundation club-jobs status \
  >"$CLI_LOG" 2>&1 || { cat "$CLI_LOG"; rm -f "$CLI_LOG"; fail "yarn mercato foundation club-jobs status failed"; }
if grep -qE "$BOOTSTRAP_FAILURE" "$CLI_LOG"; then
  grep -E "$BOOTSTRAP_FAILURE" "$CLI_LOG" | head -n 5
  rm -f "$CLI_LOG"
  fail "the CLI started without a generated registry"
fi
rm -f "$CLI_LOG"

running() { [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = "true" ]; }

log "offline: railway-start.sh without egress answers /api/healthz"
docker run -d --name "$APP_OFFLINE" --network "$INTERNAL" "${ENV_ARGS[@]}" \
  "$IMAGE" sh ./scripts/railway-start.sh >/dev/null
STARTED+=("$APP_OFFLINE")
healthy=0
for _ in $(seq 1 90); do
  running "$APP_OFFLINE" || fail "the app exited without egress"
  if docker exec "$APP_OFFLINE" node -e \
    "fetch('http://127.0.0.1:3000/api/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" \
    >/dev/null 2>&1; then healthy=1; break; fi
  sleep 2
done
[ "$healthy" = "1" ] || fail "the app without egress did not answer /api/healthz within 180 s"
docker rm -f "$APP_OFFLINE" >/dev/null

log "app: railway-start.sh (CACHE_STRATEGY defaults to redis)"
# The container user (uid 1001) writes the capture into this run's directory.
chmod 0777 "$CAPTURE_DIR"
# Starts the app on a random host port; starts it again only when that port was taken on the host.
start_app() {
  local attempt
  for attempt in $(seq 1 "$ATTEMPTS"); do
    if docker run -d --name "$APP" --network "$NETWORK" "${ENV_ARGS[@]}" -p 127.0.0.1::3000 \
      -v "$CAPTURE_DIR:/smoke-capture" -e "OM_TEST_MODE=1" \
      -e "OM_TEST_EMAIL_CAPTURE_PATH=/smoke-capture/email-capture.jsonl" \
      "$IMAGE" sh ./scripts/railway-start.sh >/dev/null 2>"$STEP_LOG"; then return 0; fi
    cat "$STEP_LOG" >&2
    docker rm -f "$APP" >/dev/null 2>&1 || true
    if [ "$attempt" -ge "$ATTEMPTS" ] || ! grep -qE "$PORT_BIND_ERROR" "$STEP_LOG"; then return 1; fi
    log "the app's host port was taken (#1351); starting it again ($((attempt + 1)) of $ATTEMPTS)"
    sleep "$attempt"
  done
}
start_app || fail "the app container did not start"
STARTED+=("$APP")

log "worker: railway-worker.sh (without egress)"
docker run -d --name "$WORKER" --network "$INTERNAL" "${ENV_ARGS[@]}" \
  "$IMAGE" sh ./scripts/railway-worker.sh >/dev/null
STARTED+=("$WORKER")

PORT="$(docker port "$APP" 3000/tcp | head -n1 | sed 's/.*://')"
BASE_URL="http://127.0.0.1:$PORT"

log "waiting for $BASE_URL/api/healthz"
healthy=0
for _ in $(seq 1 90); do
  running "$APP" || fail "the app container exited"
  if [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/healthz" || true)" = "200" ]; then healthy=1; break; fi
  sleep 2
done
[ "$healthy" = "1" ] || fail "/api/healthz did not answer 200 within 180 s"

log "smoke checks (scripts/smoke.mjs)"
export VEREINO_SMOKE_EMAIL="$SMOKE_EMAIL" VEREINO_SMOKE_PASSWORD="$SMOKE_PASSWORD" VEREINO_SMOKE_EMAIL_CAPTURE="$CAPTURE_FILE"
node scripts/smoke.mjs "$BASE_URL" || fail "scripts/smoke.mjs reported a failed check"

log "authenticated call behind a feature check (GET /api/auth/users)"
# The same sign-in as `smoke.mjs` (the second factor included); prints the token, or the failure on stderr.
TOKEN="$(BASE_URL="$BASE_URL" node --input-type=module -e '
import { captureReader, signIn } from "./scripts/smoke.mjs"
const env = process.env
const result = await signIn({
  baseUrl: env.BASE_URL, fetchImpl: fetch, email: env.VEREINO_SMOKE_EMAIL, password: env.VEREINO_SMOKE_PASSWORD,
  readCapture: captureReader(env),
})
if ("error" in result) { console.error(result.error); process.exitCode = 1 } else process.stdout.write(result.token)
')" || true
[ -n "$TOKEN" ] || fail "sign-in returned no token"
status="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TOKEN" "$BASE_URL/api/auth/users?page=1&pageSize=1")"
[ "$status" = "200" ] || fail "GET /api/auth/users answered $status"
if docker logs "$APP" 2>&1 | grep -q "cannot be invoked without 'new'"; then
  fail "the app logged the Redis client construction error"
fi

running "$WORKER" || fail "the worker container exited"
if docker logs "$WORKER" 2>&1 | grep -q "Cannot find package"; then fail "the worker could not resolve a package"; fi
if docker logs "$WORKER" 2>&1 | grep -qE "$BOOTSTRAP_FAILURE"; then fail "the worker started without a generated registry"; fi

log "PASS: pre-deploy, initialize, app (Redis cache) and worker run from the runner image, without egress but the checked app"
