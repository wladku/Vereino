#!/usr/bin/env bash
# System test of the stack of a host of Vereino's own and its deploy script (VPS spec
# `.ai/specs/2026-11-29-vereino-own-vps.md`, phase 2, *Integration Coverage* → `vps-smoke`; #945). It runs
# `deploy/vps/bin/vereino-deploy` exactly as CI will call it on a host (`--from-ci` with $SSH_ORIGINAL_COMMAND), with
# `deploy/vps/compose.yml` and the Caddyfile extracted from the image, against a throwaway registry:
#   1. builds the `runner` stage once, the Vault and backup images, and derives three releases from the runner image:
#      `a`, then `b` (built later, so newer), and `c`, whose pre-deploy step fails; pushes them to a registry container
#      on a random loopback port and keeps them only there (so "refused before any pull" is visible);
#   2. `environment=staging`: `deploy a` is refused before any pull (no build attestation), and so it is when `gh`
#      holds an attestation of `deploy.yml` built on another branch or on a self-hosted runner (#1058);
#   3. `environment=ci` (the only value that skips the attestation): `deploy a`; first setup and one club;
#   4. HTTPS through Caddy (internal issuer, `local_certs`): a club host and the instance host answer 200, an unknown
#      host fails the TLS handshake, the TLS gate is 404 from outside even with the right secret header;
#   5. TCP to 5432, 6379 and 8200 from the runner is refused (only Caddy publishes ports);
#   6. `deploy b` with strategy `overlap` while a loop requests /api/healthz: zero failed requests;
#   7. `deploy a` again from CI is refused (older than current), and so is an unknown option; the owner's restage
#      `deploy a --allow-older` (#967) is refused on `environment=production` and deploys a on `ci`; `deploy b` again;
#   8. `deploy c` fails at `migrate` and the old slot keeps serving;
#   9. `rollback` serves `previous` (a) without a migration.
# Exits 0 when every check passes; otherwise prints the containers' logs and exits 1. Every container, volume, network,
# image and port is this run's own (random names, random loopback ports); nothing outlives the run.
#
#   scripts/vps-smoke.sh                               build the runner image, then run the checks
#   IMAGE=<tag> SKIP_BUILD=1 scripts/vps-smoke.sh      use a runner image built before
#
# Needs Docker with Compose and buildx, curl and Node. Never point it at a real or dev database: it creates its own.
set -euo pipefail

cd "$(dirname "$0")/.."

RUN_ID="vereino-vps-smoke-$$-$(date +%s)"
PROJECT="vpssmoke$$$(date +%s)"
IMAGE="${IMAGE:-$RUN_ID:runner}"
REGISTRY_IMAGE="registry:2@sha256:a3d8aaa63ed8681a604f1dea0aa03f100d5895b6a58ace528858a7b332415373"
REGISTRY_CONTAINER="$RUN_ID-registry"
WORK="$(mktemp -d)"
PREFIX="$WORK/root"
ETC="$PREFIX/etc/vereino"
DEPLOY_SCRIPT="$PWD/deploy/vps/bin/vereino-deploy"
CLUB_DOMAIN="clubs.test"
APP_HOST="app.$CLUB_DOMAIN"
CLUB_SLUG="smoke"
CLUB_HOST="$CLUB_SLUG.$CLUB_DOMAIN"
SECRET() { od -An -N16 -tx1 /dev/urandom | tr -d ' \n'; }
TLS_SECRET="$(SECRET)"
POSTGRES_PASSWORD="$(SECRET)"
REDIS_PASSWORD="$(SECRET)"
ADMIN_PASSWORD="Smoke-1-$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
LOOP_PID=""
REGISTRY=""
FREE_PORTS=""

log() { printf '[vps-smoke] %s\n' "$*"; }
fail() {
  log "FAIL: $*"
  exit 1
}

project_containers() { docker ps -a -q --filter "label=com.docker.compose.project=$PROJECT"; }

cleanup() {
  local code=$?
  if [ -n "$LOOP_PID" ]; then kill "$LOOP_PID" >/dev/null 2>&1 || true; fi
  if [ "$code" -ne 0 ]; then
    for cid in $(project_containers); do
      printf '\n----- logs of %s -----\n' "$(docker inspect -f '{{.Name}}' "$cid" 2>/dev/null)"
      docker logs --tail 120 "$cid" 2>&1 || true
    done
  fi
  for cid in $(project_containers); do docker rm -f "$cid" >/dev/null 2>&1 || true; done
  for volume in $(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT"); do
    docker volume rm -f "$volume" >/dev/null 2>&1 || true
  done
  for network in $(docker network ls -q --filter "label=com.docker.compose.project=$PROJECT"); do
    docker network rm "$network" >/dev/null 2>&1 || true
  done
  docker rm -f "$REGISTRY_CONTAINER" >/dev/null 2>&1 || true
  if [ -n "$REGISTRY" ]; then
    for id in $(docker images --format '{{.Repository}} {{.ID}}' | awk -v r="${REGISTRY%%/*}" 'index($1, r) == 1 { print $2 }' | sort -u); do
      docker image rm -f "$id" >/dev/null 2>&1 || true
    done
  fi
  if [ "${SKIP_BUILD:-0}" != "1" ]; then docker image rm "$IMAGE" >/dev/null 2>&1 || true; fi
  rm -rf "$WORK" 2>/dev/null || true
  exit "$code"
}
trap cleanup EXIT

# The deploy script as CI calls it on a host: the forced command with the original SSH command. GH_PATH puts the stub
# `gh` of step 2 first on the PATH.
deploy_ci() {
  SSH_ORIGINAL_COMMAND="$*" VEREINO_PREFIX="$PREFIX" GH_CONFIG_DIR="$WORK/gh" PATH="${GH_PATH:-}$PATH" \
    sh "$DEPLOY_SCRIPT" --from-ci
}

# Runs deploy_ci, keeps stderr in $WORK/<name>.log and stdout's JSON in $RESULT; returns the script's exit code.
run_deploy() {
  local name=$1
  shift
  local code=0
  RESULT="$(deploy_ci "$@" 2>"$WORK/$name.log")" || code=$?
  sed 's/^/    /' "$WORK/$name.log"
  log "$name → $RESULT"
  return "$code"
}

json_field() { node -e 'const v = JSON.parse(process.argv[1])[process.argv[2]]; process.stdout.write(v === null || v === undefined ? "" : String(v))' "$1" "$2"; }

set_conf() {
  cat >"$ETC/deploy.conf" <<EOF
environment=$1
strategy=overlap
project=$PROJECT
registry=$REGISTRY
health_timeout=180
warm_paths=/login
http_publish=127.0.0.1:
https_publish=127.0.0.1:
EOF
}

push_digest() {
  docker push -q "$1" >/dev/null
  docker image inspect -f '{{range .RepoDigests}}{{println .}}{{end}}' "$1" | grep "^${1%:*}@" | head -n 1 | sed 's/.*@//'
}

port_refused() { ! timeout 3 bash -c "exec 3<>/dev/tcp/127.0.0.1/$1" 2>/dev/null; }

https_code() {
  # https_code <host> <path> [curl args…]: the status code over HTTPS through Caddy, or 000 when TLS fails.
  local host=$1 path=$2
  shift 2
  curl -s -o /dev/null -w '%{http_code}' --max-time 15 --cacert "$WORK/caddy-root.crt" \
    --resolve "$host:$HTTPS_PORT:127.0.0.1" -H "Host: $host" "$@" "https://$host:$HTTPS_PORT$path" || true
}

for port in 5432 6379 8200; do
  if port_refused "$port"; then FREE_PORTS="$FREE_PORTS $port"; fi
done

# ---- 1. images and registry ------------------------------------------------------------------------------------------

if [ "${SKIP_BUILD:-0}" != "1" ]; then
  log "building the runner stage as $IMAGE"
  docker build --target runner -t "$IMAGE" .
fi

docker run -d --name "$REGISTRY_CONTAINER" -p 127.0.0.1::5000 "$REGISTRY_IMAGE" >/dev/null
REGISTRY_PORT="$(docker port "$REGISTRY_CONTAINER" 5000/tcp | head -n 1 | sed 's/.*://')"
# `localhost` (not 127.0.0.1): Docker and buildx speak plain HTTP to a registry on localhost.
REGISTRY="localhost:$REGISTRY_PORT/vereino"
for _ in $(seq 1 30); do curl -fs "http://localhost:$REGISTRY_PORT/v2/" >/dev/null && break; sleep 1; done

log "building the Vault and backup images"
docker build -q -f docker/vault/Dockerfile -t "$REGISTRY/vereino-vault:smoke" . >/dev/null
docker build -q -f docker/backup/Dockerfile -t "$REGISTRY/vereino-backup:smoke" . >/dev/null
VAULT_DIGEST="$(push_digest "$REGISTRY/vereino-vault:smoke")"
BACKUP_DIGEST="$(push_digest "$REGISTRY/vereino-backup:smoke")"

release() {
  # release <name> [extra Dockerfile line]: a release of the runner image with its own creation time and digest.
  local name=$1 extra=${2:-}
  printf 'FROM %s\n%s\nLABEL org.opencontainers.image.created="%s" org.vereino.vault-image="%s" org.vereino.backup-image="%s" org.vereino.smoke-release="%s"\n' \
    "$IMAGE" "$extra" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$VAULT_DIGEST" "$BACKUP_DIGEST" "$name" \
    | docker build -q -t "$REGISTRY/vereino-app:$name" - >/dev/null
  push_digest "$REGISTRY/vereino-app:$name"
}
log "deriving releases a, b and c"
A="$(release a)"
sleep 1
B="$(release b)"
sleep 1
C="$(release c 'RUN printf "#!/bin/sh\necho \"[vps-smoke] this release fails its migration\" >&2\nexit 1\n" > /app/scripts/vereino-predeploy.sh')"
log "a=$A b=$B c=$C"
# The releases now exist only in the registry: a deploy has to pull them.
docker image rm "$REGISTRY/vereino-app:a" "$REGISTRY/vereino-app:b" "$REGISTRY/vereino-app:c" >/dev/null
pulled() { docker image inspect "$REGISTRY/vereino-app@$1" >/dev/null 2>&1; }
pulled "$A" && fail "release a is still in the local image store"

# ---- the host's files ------------------------------------------------------------------------------------------------

mkdir -p "$ETC" "$WORK/gh"
cat >"$ETC/app.env" <<EOF
DATABASE_URL=postgres://vereino:$POSTGRES_PASSWORD@postgres:5432/vereino
REDIS_URL=redis://:$REDIS_PASSWORD@redis:6379
APP_URL=https://$APP_HOST
NEXT_PUBLIC_APP_URL=https://$APP_HOST
VEREINO_CLUB_DOMAIN=$CLUB_DOMAIN
JWT_SECRET=$(SECRET)$(SECRET)
TENANT_DATA_ENCRYPTION_FALLBACK_KEY=$(SECRET)$(SECRET)
VEREINO_TLS_ASK_SECRET=$TLS_SECRET
RATE_LIMIT_TRUST_PROXY_DEPTH=1
OM_ENABLE_ENTERPRISE_MODULES=false
OM_DISABLE_EMAIL_DELIVERY=1
AUTO_SPAWN_SCHEDULER=false
EOF
printf 'POSTGRES_DB=vereino\nPOSTGRES_USER=vereino\nPOSTGRES_PASSWORD=%s\n' "$POSTGRES_PASSWORD" >"$ETC/postgres.env"
printf 'REDIS_PASSWORD=%s\n' "$REDIS_PASSWORD" >"$ETC/redis.env"
printf 'VEREINO_ACME_EMAIL=ops@example.org\nVEREINO_TLS_ASK_SECRET=%s\nVEREINO_CADDY_ISSUER_OVERRIDE=local_certs\n' "$TLS_SECRET" >"$ETC/caddy.env"
: >"$ETC/vault.env"
: >"$ETC/backup.env"

# ---- 2. staging: an unattested digest is refused before any pull ---------------------------------------------------

set_conf staging
if run_deploy staging-a deploy "$A"; then fail "staging deployed an unattested digest"; fi
[ "$(json_field "$RESULT" step)" = verify ] || fail "the refusal was not at the verify step"
pulled "$A" && fail "the unattested digest was pulled"
[ -z "$(project_containers)" ] || fail "the refused deploy started containers"
if run_deploy refused-command "sh -c id"; then fail "the forced command accepted an arbitrary command"; fi

# A stub `gh` holding one attestation of every digest: signed by deploy.yml of wladku/Vereino, built on $STUB_REF by a
# $STUB_RUNNER runner. It applies the checks of `gh attestation verify` to the flags it gets and records them, so a
# deploy script that stops pinning the source ref or allowing only GitHub-hosted runners deploys these digests.
mkdir -p "$WORK/bin"
cat >"$WORK/bin/gh" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >>"$STUB_ARGS"
[ "$1 $2" = "attestation verify" ] || exit 1
shift 2
owner="" workflow="" ref="" deny=0
while [ $# -gt 0 ]; do
  case "$1" in
    --owner) owner=$2; shift ;;
    --signer-workflow) workflow=$2; shift ;;
    --source-ref) ref=$2; shift ;;
    --deny-self-hosted-runners | --deny-self-hosted-runners=true) deny=1 ;;
  esac
  shift
done
[ "$owner" = wladku ] && [ "$workflow" = wladku/Vereino/.github/workflows/deploy.yml ] || exit 1
if [ -n "$ref" ] && [ "$ref" != "$STUB_REF" ]; then echo "source ref $STUB_REF is not $ref" >&2; exit 1; fi
if [ "$deny" = 1 ] && [ "$STUB_RUNNER" != github-hosted ]; then echo "built on a $STUB_RUNNER runner" >&2; exit 1; fi
exit 0
STUB
chmod 0755 "$WORK/bin/gh"
export STUB_ARGS="$WORK/gh-args"
refused_with_stub() {
  # refused_with_stub <name> <ref> <runner>: deploy a must be refused at verify, before any pull.
  : >"$STUB_ARGS"
  if STUB_REF=$2 STUB_RUNNER=$3 GH_PATH="$WORK/bin:" run_deploy "$1" deploy "$A"; then
    fail "staging deployed a digest attested on $2 by a $3 runner"
  fi
  [ "$(json_field "$RESULT" step)" = verify ] || fail "$1: the refusal was not at the verify step"
  [ -s "$STUB_ARGS" ] || fail "$1: the deploy script did not ask gh to verify the attestation"
  pulled "$A" && fail "$1: the refused digest was pulled"
  [ -z "$(project_containers)" ] || fail "$1: the refused deploy started containers"
  # The stub itself accepts the same request for an attestation of main from a GitHub-hosted runner.
  STUB_REF=refs/heads/main STUB_RUNNER=github-hosted sh -c '"$0" $(head -n 1 "$STUB_ARGS")' "$WORK/bin/gh" \
    || fail "$1: the stub gh refuses an attestation of main, so this check proves nothing"
}
refused_with_stub other-branch refs/heads/feature github-hosted
refused_with_stub other-tag refs/tags/v9.9.9 github-hosted
refused_with_stub self-hosted refs/heads/main self-hosted

# ---- 3. ci: deploy a, first setup, one club ---------------------------------------------------------------------------

set_conf ci
run_deploy deploy-a deploy "$A" || fail "deploy a failed"
[ "$(json_field "$RESULT" status)" = deployed ] || fail "deploy a did not report deployed"
# Vault here is never initialised (no key-store setup), so the deploy reports it as such (#1089).
[ "$(json_field "$RESULT" vault)" = uninitialized ] || fail "deploy a did not report Vault's state (got: $(json_field "$RESULT" vault))"

# A one-off container of the app image on the `internal` network alone (PostgreSQL, Redis; no route out): the image
# prepares Yarn at build time, so `yarn` runs without egress (#961).
in_app() {
  local cid code=0
  cid="$(docker create --network "${PROJECT}_internal" --env-file "$ETC/app.env" -e VEREINO_ENVIRONMENT=staging "$@")"
  docker start -a "$cid" || code=$?
  docker rm -f "$cid" >/dev/null 2>&1 || true
  return "$code"
}
log "first setup: yarn initialize --no-examples"
in_app -e "OM_INIT_SUPERADMIN_EMAIL=smoke@vereino.test" -e "OM_INIT_SUPERADMIN_PASSWORD=$ADMIN_PASSWORD" \
  "$REGISTRY/vereino-app@$A" yarn initialize --no-examples >"$WORK/initialize.log" 2>&1 \
  || { tail -n 60 "$WORK/initialize.log"; fail "yarn initialize failed"; }
log "creating the club $CLUB_SLUG"
in_app "$REGISTRY/vereino-app@$A" yarn mercato club_core create-club --slug "$CLUB_SLUG" --name "Smoke Club" \
  --admin-email admin@smoke.test --admin-first-name Smoke --admin-last-name Admin >"$WORK/create-club.log" 2>&1 \
  || { tail -n 60 "$WORK/create-club.log"; fail "create-club failed"; }

# ---- 4. HTTPS through Caddy -----------------------------------------------------------------------------------------

CADDY="$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=caddy")"
HTTPS_PORT="$(docker port "$CADDY" 443/tcp | head -n 1 | sed 's/.*://')"
[ -n "$HTTPS_PORT" ] || fail "Caddy publishes no HTTPS port"
# The first handshake makes Caddy's internal CA issue a certificate; then every check verifies against that CA.
curl -sk -o /dev/null --max-time 30 --resolve "$APP_HOST:$HTTPS_PORT:127.0.0.1" "https://$APP_HOST:$HTTPS_PORT/api/healthz" || true
docker exec "$CADDY" cat /data/caddy/pki/authorities/local/root.crt >"$WORK/caddy-root.crt" \
  || fail "Caddy's internal CA has no root certificate"

code="$(https_code "$APP_HOST" /login)"
[ "$code" = 200 ] || fail "HTTPS to the instance host answered $code"
# On a club's address the sign-in page first adds that club's tenant (`/login?tenant=…`, same host), which proves the
# app recognised the club; the page it leads to answers 200.
location="$(curl -s -o /dev/null -w '%{redirect_url}' --max-time 15 --cacert "$WORK/caddy-root.crt" \
  --resolve "$CLUB_HOST:$HTTPS_PORT:127.0.0.1" -H "Host: $CLUB_HOST" "https://$CLUB_HOST:$HTTPS_PORT/login" || true)"
case "$location" in
  *"://$CLUB_HOST"*"/login?tenant="*) ;;
  *) fail "the club host's sign-in page did not add the club's tenant (redirect: ${location:-none})" ;;
esac
code="$(https_code "$CLUB_HOST" "/login?${location#*\?}")"
[ "$code" = 200 ] || fail "HTTPS to the club host answered $code"
code="$(https_code "nowhere.$CLUB_DOMAIN" /)"
[ "$code" = 000 ] || fail "HTTPS to an unknown host answered $code instead of failing the TLS handshake"
code="$(https_code "$APP_HOST" "/api/club_core/tls-ask?domain=$CLUB_HOST" -H "X-Vereino-Tls-Ask: $TLS_SECRET")"
[ "$code" = 404 ] || fail "the TLS gate answered $code from outside with the secret header"
log "PASS: club host and instance host 200, unknown host fails TLS, the TLS gate is closed from outside"

# ---- 5. only Caddy publishes ports ------------------------------------------------------------------------------------

for service in postgres redis vault app-blue app-green worker; do
  cid="$(docker ps -a -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$service")"
  [ -z "$cid" ] || [ -z "$(docker port "$cid")" ] || fail "$service publishes a port"
done
for port in 5432 6379 8200; do
  case " $FREE_PORTS " in
    *" $port "*) port_refused "$port" || fail "TCP to 127.0.0.1:$port is not refused" ;;
    *) log "port $port was in use before the run on this machine; checked through docker port only" ;;
  esac
done
log "PASS: PostgreSQL, Redis and Vault are not reachable from the runner"

# ---- 6. overlap deploy of b loses no request ---------------------------------------------------------------------------

: >"$WORK/loop.codes"
(
  while [ ! -f "$WORK/loop.stop" ]; do
    https_code "$APP_HOST" /api/healthz >>"$WORK/loop.codes"
    printf '\n' >>"$WORK/loop.codes"
    sleep 0.2
  done
) &
LOOP_PID=$!
run_deploy deploy-b deploy "$B" || fail "deploy b failed"
touch "$WORK/loop.stop"
wait "$LOOP_PID" || true
LOOP_PID=""
total="$(grep -c . "$WORK/loop.codes" || true)"
failed="$(grep -vc '^200$' "$WORK/loop.codes" || true)"
log "requests during the overlap deploy: $total, failed: $failed"
[ "$total" -ge 20 ] || fail "too few requests during the overlap deploy ($total)"
[ "$failed" = 0 ] || fail "$failed request(s) failed during the overlap deploy: $(sort "$WORK/loop.codes" | uniq -c | tr '\n' ' ')"
[ "$(json_field "$RESULT" previous)" = "$A" ] || fail "deploy b did not record a as previous"
log "PASS: zero failed requests during the overlap deploy"

# ---- 7. an older digest is refused from CI -----------------------------------------------------------------------------

if run_deploy deploy-a-again deploy "$A"; then fail "CI redeployed the older a"; fi
[ "$(json_field "$RESULT" step)" = verify ] || fail "the downgrade was not refused at the verify step"
if run_deploy deploy-a-unknown-option deploy "$A" --force; then fail "the forced command accepted an unknown option"; fi
[ "$(json_field "$RESULT" step)" = usage ] || fail "the unknown option was not refused as usage"

# The owner's restage of a release commit (#967): `--allow-older` from CI, refused on production, accepted on staging.
set_conf production
if run_deploy restage-a-production deploy "$A" --allow-older; then fail "production accepted a downgrade from CI"; fi
[ "$(json_field "$RESULT" step)" = verify ] || fail "the downgrade on production was not refused at the verify step"
set_conf ci
run_deploy restage-a deploy "$A" --allow-older || fail "the restage of a failed"
[ "$(json_field "$RESULT" status)" = deployed ] && [ "$(json_field "$RESULT" previous)" = "$B" ] \
  || fail "the restage of a did not report a deployed over b"
run_deploy deploy-b-again deploy "$B" || fail "deploy b after the restage failed"
[ "$(json_field "$RESULT" previous)" = "$A" ] || fail "deploy b after the restage did not record a as previous"
log "PASS: CI's --allow-older restages an older release on staging only"

# ---- 8. a failing migration leaves the old slot serving ----------------------------------------------------------------

migrate_runs() {
  docker events --since "$1" --until "$(($(date +%s) + 2))" --filter event=create \
    --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=migrate" \
    --format '{{.Actor.ID}}' | grep -c . || true
}
deploy_c_since="$(date +%s)"
if run_deploy deploy-c deploy "$C"; then fail "a release whose migration fails was deployed"; fi
[ "$(json_field "$RESULT" step)" = migrate ] || fail "release c did not fail at migrate"
# The control for step 9: a deploy's migrate job is visible in Docker's events.
[ "$(migrate_runs "$deploy_c_since")" -ge 1 ] || fail "the migrate job of release c left no create event"
run_deploy status-after-c status || fail "status failed"
[ "$(json_field "$RESULT" current)" = "$B" ] || fail "current is not b after the failed deploy"
[ "$(json_field "$RESULT" healthy)" = true ] || fail "the serving slot is not healthy after the failed deploy"
code="$(https_code "$APP_HOST" /api/healthz)"
[ "$code" = 200 ] || fail "the old slot does not serve after the failed migration ($code)"
log "PASS: the failed migration left b serving"

# ---- 9. rollback serves previous without migrating ---------------------------------------------------------------------

rollback_since="$(date +%s)"
run_deploy rollback rollback || fail "rollback failed"
[ "$(json_field "$RESULT" status)" = rolled_back ] && [ "$(json_field "$RESULT" digest)" = "$A" ] \
  || fail "rollback did not report a"
if grep -i migrat "$WORK/rollback.log" | grep -vq '(no migration, no role-ACL sync)'; then
  fail "rollback logged a migration"
fi
[ "$(migrate_runs "$rollback_since")" = 0 ] || fail "rollback started the migrate job"
run_deploy status-after-rollback status || fail "status failed"
[ "$(json_field "$RESULT" current)" = "$A" ] && [ "$(json_field "$RESULT" previous)" = "$B" ] \
  || fail "rollback did not swap current and previous"
slot="$(json_field "$RESULT" slot)"
serving="$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=$slot")"
case "$(docker inspect -f '{{.Config.Image}}' "$serving")" in *"$A") ;; *) fail "the serving slot does not run a" ;; esac
code="$(https_code "$APP_HOST" /api/healthz)"
[ "$code" = 200 ] || fail "nothing serves after the rollback ($code)"
log "PASS: rollback serves a without a migration"

log "PASS: the VPS stack and vereino-deploy work end to end"
