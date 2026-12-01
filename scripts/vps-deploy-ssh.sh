#!/usr/bin/env bash
# CI's only way into a host of Vereino's own (VPS spec DD-H11; `.github/workflows/deploy.yml`, `docs/ops/vps.md`): one
# SSH call as the user `deploy`, whose forced command (`vereino-deploy --from-ci`, written by `deploy/vps/host-setup.sh`)
# accepts only `deploy <sha256 digest> [--allow-older]`, `rollback` and `status` (`--allow-older` only on a staging host:
# the owner's restage of a release commit, #967). The host's progress (stderr) streams into the job log; the last line
# of its stdout (the JSON result) goes to the log and the job summary. Exits with the remote exit code (0 deployed).
#
#   scripts/vps-deploy-ssh.sh deploy sha256:<64 hex> [--allow-older] | rollback | status
#
# Environment (environment secrets of the job, never echoed): VPS_SSH_HOST (the host's tailnet name or address),
# VPS_SSH_KNOWN_HOSTS (its host key line(s), so the first connection is verified too), VPS_SSH_KEY (the private deploy
# key). The key and known_hosts live in a private directory under $RUNNER_TEMP that is removed on exit.
set -euo pipefail

case "${1:-}:$#" in
  deploy:2) printf '%s' "$2" | grep -Eq '^sha256:[0-9a-f]{64}$' || { echo "not a sha256 digest" >&2; exit 2; } ;;
  deploy:3)
    printf '%s' "$2" | grep -Eq '^sha256:[0-9a-f]{64}$' || { echo "not a sha256 digest" >&2; exit 2; }
    [ "$3" = --allow-older ] || { echo "the only deploy option is --allow-older" >&2; exit 2; }
    ;;
  rollback:1 | status:1) ;;
  *) echo "usage: vps-deploy-ssh.sh deploy <sha256:digest> [--allow-older] | rollback | status" >&2; exit 2 ;;
esac
for name in VPS_SSH_HOST VPS_SSH_KNOWN_HOSTS VPS_SSH_KEY; do
  if [ -z "${!name:-}" ]; then
    echo "$name is not set: add it to the GitHub environment (docs/ops/github-settings.md, section 10)" >&2
    exit 2
  fi
done

umask 077
dir="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/vps-ssh.XXXXXX")"
trap 'rm -rf "$dir"' EXIT
printf '%s\n' "$VPS_SSH_KEY" >"$dir/key"
printf '%s\n' "$VPS_SSH_KNOWN_HOSTS" >"$dir/known_hosts"

code=0
ssh -T -i "$dir/key" \
  -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$dir/known_hosts" -o GlobalKnownHostsFile=/dev/null \
  -o ConnectTimeout=30 -o ServerAliveInterval=30 -o ServerAliveCountMax=6 \
  "deploy@$VPS_SSH_HOST" "$*" >"$dir/result" || code=$?

result="$(tail -n 1 "$dir/result")"
echo "vereino-deploy $1 → ${result:-no result} (exit $code)"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  # shellcheck disable=SC2016 # Markdown backticks
  printf 'vereino-deploy `%s` → `%s` (exit %s)\n' "$1" "${result:-no result}" "$code" >>"$GITHUB_STEP_SUMMARY"
fi
exit "$code"
