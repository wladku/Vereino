#!/bin/sh
# Start command of the app (the `app-blue` / `app-green` slots of `deploy/vps/compose.yml`, VPS spec DD-H07; Railway's
# app service through the alias `railway-start.sh`). It only starts the server (ADR-013, S14.5): migrations and
# the role-ACL sync run once per deploy in the pre-deploy step (`vereino-predeploy.sh`), and `yarn initialize` never runs here — with
# an empty or wrong database URL a start must fail, not set up a new database. First-time setup of an environment is
# a manual runbook step (docs/ops/deploy.md).
set -euo pipefail

export CACHE_STRATEGY="${CACHE_STRATEGY:-redis}"
export CACHE_REDIS_URL="${CACHE_REDIS_URL:-${REDIS_URL:-}}"
# Rate-limit counters in Redis, shared by instances and kept across deploys (#738); the limiter reads REDIS_URL.
export RATE_LIMIT_STRATEGY="${RATE_LIMIT_STRATEGY:-redis}"
export QUEUE_STRATEGY="${QUEUE_STRATEGY:-async}"
export NEXT_PUBLIC_QUEUE_STRATEGY="${NEXT_PUBLIC_QUEUE_STRATEGY:-async}"

# Refuse to start, naming the missing variables, before anything else runs (S8.10).
node ./packages/app/scripts/vereino-boot-env.mjs

if [ ! -d "packages/app/.mercato/generated" ]; then
  yarn generate
fi

# A stop requested by the platform ends the script with 0. Railway, and `docker compose stop` on the VPS, send SIGTERM
# when a release is replaced. Open Mercato's `server start` 0.10.1 then reports the Next.js server's exit code 143 as
# "exited unexpectedly" and exits non-zero, so every replaced Railway deployment was reported as crashed. Upstream
# treats 143 during a stop as expected since 2026-11-29 (`isExpectedManagedExit` with `stopping`); this wrapper can go
# once we run a release with that fix. Any other exit keeps its own status, so a real crash still fails and restarts.
stopping=0
child=''
trap 'stopping=1; [ -n "$child" ] && kill -TERM "$child" 2>/dev/null || true' TERM INT
yarn start &
child=$!
status=0
wait "$child" || status=$?
if [ "$stopping" = 1 ]; then
  # `wait` returns as soon as the trap runs; let the server finish its own shutdown first.
  while kill -0 "$child" 2>/dev/null; do wait "$child" || true; done
  echo '[vereino] Stopped on request (SIGTERM); exiting with 0.'
  exit 0
fi
exit "$status"
