#!/bin/sh
# Pre-deploy step of every release (ADR-013, S14.5): the `migrate` job of `deploy/vps/compose.yml`, which `vereino-deploy`
# runs before the new app slot starts (VPS spec DD-H12), and Railway's pre-deploy command through the alias
# `railway-predeploy.sh` (railway.toml) until the Railway project is deleted. Runs once per deploy, before the new
# release takes traffic: checks the required variables, applies pending migrations and syncs the role ACLs of every
# club's tenant only when the role-feature defaults (or the installed platform version) changed since the last
# successful sync (DD-M11 of the many clubs spec; `docs/ops/deploy.md`), then gives every existing tenant the encryption
# maps the modules declare and encrypts every plain value a declared field still holds, also where something other than
# the sync completed the map (#1433, `--reencrypt` since #1523). Any failure of these fails the deploy and the previous release keeps serving. It never runs
# `yarn initialize`: an empty or wrong database URL fails here instead of setting up a new database.
# Last, on an instance with the pilot register (`VEREINO_OPERATOR_*` set), it writes every counted club's access state
# from its register row (club access state spec DD-AS07, #1580), so no club waits for the next daily run for its banner;
# idempotent (an unchanged state writes nothing, a sent notice is never sent again). A failure here only warns: the
# migrations are in and the next `pilot_register:daily` run repairs each club's state.
set -euo pipefail

# Same rate-limit store default as the start scripts, so the boot check sees what the app will run with (#738).
export RATE_LIMIT_STRATEGY="${RATE_LIMIT_STRATEGY:-redis}"
node ./packages/app/scripts/vereino-boot-env.mjs
yarn db:migrate
yarn mercato foundation sync-role-acls-if-changed
yarn mercato foundation encryption-keys sync-maps --all --reencrypt
if [ -n "${VEREINO_OPERATOR_TENANT_ID:-}" ]; then
  yarn mercato pilot_register access-state sync \
    || echo "[predeploy] club access state sync failed; the next pilot_register:daily run repairs it" >&2
else
  echo "[predeploy] VEREINO_OPERATOR_* unset (no pilot register): club access state sync skipped"
fi
