#!/bin/sh
# Start command of the worker (the `worker` service of `deploy/vps/compose.yml`, VPS spec DD-H07; Railway's worker
# service through the alias `railway-worker.sh`). It never migrates or initialises: the pre-deploy step
# (`vereino-predeploy.sh`) migrates once per deploy (ADR-013).
set -euo pipefail

export CACHE_STRATEGY="${CACHE_STRATEGY:-redis}"
export CACHE_REDIS_URL="${CACHE_REDIS_URL:-${REDIS_URL:-}}"
# Rate-limit counters in Redis, shared by instances and kept across deploys (#738); the limiter reads REDIS_URL.
export RATE_LIMIT_STRATEGY="${RATE_LIMIT_STRATEGY:-redis}"
export QUEUE_STRATEGY=async
export NEXT_PUBLIC_QUEUE_STRATEGY=async
export AUTO_SPAWN_WORKERS=false
export OM_AUTO_SPAWN_WORKERS=false

# Refuse to start, naming the missing variables, before anything else runs (S8.10).
node ./packages/app/scripts/vereino-boot-env.mjs

if [ ! -d "packages/app/.mercato/generated" ]; then
  yarn generate
fi

# The nightly pilot club refresh (pilot club refresh spec phase 3, Q-PF07; #1608): while staging lists clubs in
# VEREINO_PILOT_REFRESH_SLUGS, register its 04:00 Europe/Warsaw schedule (the scheduler runs inside this worker). A
# failure never stops the worker; once the variable is emptied, the next 04:00 run removes the schedule itself.
if [ -n "${VEREINO_PILOT_REFRESH_SLUGS:-}" ]; then
  yarn mercato club_core pilot-refresh-nightly schedule ||
    echo "[vereino-worker] the nightly pilot refresh was not scheduled; the worker starts anyway" >&2
fi

exec yarn mercato queue worker --all
