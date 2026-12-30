#!/usr/bin/env bash
# Self-hosted CI runners on the factory server (#834). Runbook: docs/ops/ci-runners.md.
#
#   sudo scripts/ci-runner-setup.sh install   # user, rootless Docker, Node, browser libraries, runner, systemd units
#   sudo scripts/ci-runner-setup.sh start     # start the runner slots (needs the GitHub token file, below)
#   sudo scripts/ci-runner-setup.sh stop      # stop and disable every slot (CI falls back once CI_SELF_HOSTED is unset)
#   sudo scripts/ci-runner-setup.sh status    # slots, resource caps, rootless Docker, isolation audit
#   scripts/ci-runner-setup.sh config         # print the names and versions the settings below resolve to (no root)
#
# Run it as root from a checkout of the repository; `install` is idempotent and is rerun after a change to this
# script, `.nvmrc` or the Playwright version. It never registers a runner by itself: each slot asks GitHub for a
# just-in-time (JIT) runner configuration when it starts, with the token the owner puts in $TOKEN_FILE, runs exactly
# one job and exits; systemd then starts it again with a fresh registration. The token never reaches the runner user.
#
# What it builds, for one runner instance named $INSTANCE (one instance per repository; several can share a machine):
#   - the system user $CI_USER (no sudo, not in the docker group, home 0750) with rootless Docker and its own range of
#     subordinate IDs, so Testcontainers and `docker build` never touch the system Docker socket;
#   - $SLOTS slots `$INSTANCE-runner@<n>.service`, each an ephemeral runner with the labels self-hosted, Linux, X64 and
#     $INSTANCE, in the slice of $CI_USER together with its rootless Docker, capped by $CPU_QUOTA and $MEMORY_MAX;
#   - before every job, as root: a fresh slot directory with its own copy of Node and an empty HOME (`reset-slot`), so
#     nothing a job writes reaches a later job's toolchain or caches; the HOME holds only a copy of the corepack cache
#     with the target repository's pinned package manager, so no job downloads it (#1336);
#   - each slot sees no home but its user's, and no runtime directory under /run/user but its user's, which holds the
#     rootless Docker socket (#1336);
#   - a job-started hook (`job-started.sh`, root-owned, outside any checkout) that refuses every job unless its event is
#     a push to $REPO or a pull request whose head repository is $REPO. The `runs-on` expression in the workflow is not
#     a security boundary: a pull request runs its own copy of the workflow file. The runner runs a hook only from a
#     path ending in .sh, .ps1 or .js, so both hooks keep the .sh (#1336);
#   - a job-completed hook (`job-completed.sh`, root-owned) that, after a job of a dependency-bot branch (`renovate/*`,
#     `dependabot/*`), removes the Docker state that job left in the shared rootless daemon (#1238);
#   - a daily `$INSTANCE-prune.timer` that removes Docker images, containers and build cache older than two days.
#
# Settings (environment variables; the defaults are the values the runbook explains, and build the Vereino instance):
INSTANCE="${INSTANCE:-vereino-ci}"
CI_USER="${CI_USER:-$INSTANCE}"
REPO_GIVEN="${REPO:+yes}"   # another instance must name its repository (check_settings)
REPO="${REPO:-wladku/Vereino}"
SLOTS="${SLOTS:-12}"
CPU_QUOTA="${CPU_QUOTA:-1600%}"
MEMORY_HIGH="${MEMORY_HIGH:-56G}"
MEMORY_MAX="${MEMORY_MAX:-64G}"
TASKS_MAX="${TASKS_MAX:-16384}"
TOKEN_FILE="${TOKEN_FILE:-/etc/$INSTANCE/github-token}"
# The first of the 65536 subordinate user and group IDs of a new $CI_USER; empty picks the first free block at or
# above 1000000 in /etc/subuid and /etc/subgid, so every instance gets its own range.
SUBID_START="${SUBID_START:-}"
# The checkout the toolchain versions come from: Node from $REPO_ROOT/.nvmrc unless NODE_MAJOR is set, Playwright's
# browser libraries from @playwright/test in $REPO_ROOT/packages/app/package.json unless PLAYWRIGHT_VERSION is set
# (skipped when neither exists).
REPO_ROOT="${REPO_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
NODE_MAJOR="${NODE_MAJOR:-}"
PLAYWRIGHT_VERSION="${PLAYWRIGHT_VERSION:-}"
# The package manager corepack provisions in the root-owned cache every slot gets a copy of: the `packageManager` of
# $REPO_ROOT/package.json unless PACKAGE_MANAGER is set (skipped when neither exists). 12 slots that each downloaded it
# at the start of every job failed with connect timeouts (#1336).
PACKAGE_MANAGER="${PACKAGE_MANAGER:-}"
# The PATH the job-completed hook runs with (where `docker` and `ps` live). It is written into the hook, so a job cannot
# put its own `docker` in front of it.
HOOK_PATH="${HOOK_PATH:-/usr/bin:/bin}"

# The PATH of every job, relative to its slot directory: the slot's own Node first. `run-slot` exports it (the runner's
# run.sh ignores the slot's `.path`, #1336) and `reset-slot` writes it to `.path` for the runner's own tools.
SLOT_PATH=".node/bin:/usr/local/bin:/usr/bin:/bin"

# Yarn's network settings for every job (#1336): 12 slots installing at once with Yarn's default of 50 parallel
# requests each timed out connecting to the registry. Fewer requests per job, a longer timeout and more retries.
JOB_YARN_ENV=(YARN_NETWORK_CONCURRENCY=16 YARN_HTTP_TIMEOUT=120000 YARN_HTTP_RETRY=5)

RUNNER_VERSION="${RUNNER_VERSION:-2.338.2}"
RUNNER_SHA256="${RUNNER_SHA256:-baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40}"

set -euo pipefail

RUNNER_LABELS="[\"self-hosted\",\"Linux\",\"X64\",\"$INSTANCE\"]"
OPT_DIR="/opt/$INSTANCE"
LIBEXEC_DIR="/usr/local/libexec/$INSTANCE"
RUN_DIR="/run/$INSTANCE"
UNIT_DIR=/etc/systemd/system
APPARMOR_DIR=/etc/apparmor.d
HOMES_DIR=/home
SUBID_FLOOR=1000000
SUBID_COUNT=65536
# The name the unit descriptions use.
if [ "$INSTANCE" = vereino-ci ]; then TITLE="Vereino CI"; else TITLE="$INSTANCE"; fi

log() { printf '[ci-runner-setup] %s\n' "$*"; }
fail() { printf '[ci-runner-setup] ERROR: %s\n' "$*" >&2; exit 1; }

require_root() { [ "$(id -u)" -eq 0 ] || fail "run as root (sudo $0 $*)"; }

ci_uid() { id -u "$CI_USER"; }
ci_home() { getent passwd "$CI_USER" | cut -d: -f6; }

# Runs a command as $CI_USER inside its systemd user session (rootless Docker needs XDG_RUNTIME_DIR and the user bus).
as_ci() {
  local uid
  uid="$(ci_uid)"
  runuser -u "$CI_USER" -- env HOME="$(ci_home)" XDG_RUNTIME_DIR="/run/user/$uid" \
    DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$uid/bus" PATH="/usr/local/bin:/usr/bin:/bin" "$@"
}

check_host() {
  command -v systemctl >/dev/null || fail "systemd is required"
  [ -f /sys/fs/cgroup/cgroup.controllers ] || fail "cgroup v2 is required for the resource caps"
  [ "$(uname -m)" = x86_64 ] || fail "only x86_64 is supported (the runner and Node downloads are x64)"
  command -v dockerd-rootless-setuptool.sh >/dev/null \
    || fail "dockerd-rootless-setuptool.sh not found: install the package docker-ce-rootless-extras"
  check_settings
}

# The settings every command relies on: names that become user, unit, path and AppArmor names.
check_settings() {
  [[ "$INSTANCE" =~ ^[a-z][a-z0-9-]{0,29}$ ]] \
    || fail "INSTANCE must be 1-30 characters of a-z, 0-9 and -, starting with a letter"
  [[ "$CI_USER" =~ ^[a-z][a-z0-9-]{0,31}$ ]] || fail "CI_USER must be a valid user name (a-z, 0-9, -)"
  [ "$INSTANCE" = vereino-ci ] || [ -n "$REPO_GIVEN" ] || fail "INSTANCE=$INSTANCE needs REPO=<owner>/<name>"
  [[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail "REPO must be <owner>/<name>"
  [[ "$SLOTS" =~ ^[1-9][0-9]*$ ]] || fail "SLOTS must be a positive number"
  [ -z "$SUBID_START" ] || [[ "$SUBID_START" =~ ^[1-9][0-9]*$ ]] || fail "SUBID_START must be a positive number"
  [ -z "$NODE_MAJOR" ] || [[ "$NODE_MAJOR" =~ ^[1-9][0-9]*$ ]] || fail "NODE_MAJOR must be a major version (e.g. 24)"
  [ -z "$PLAYWRIGHT_VERSION" ] || [[ "$PLAYWRIGHT_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] \
    || fail "PLAYWRIGHT_VERSION must be a version like 1.58.2"
  [[ "$HOOK_PATH" =~ ^/[A-Za-z0-9_./-]*(:/[A-Za-z0-9_./-]*)*$ ]] \
    || fail "HOOK_PATH must be a list of absolute directories separated by :"
}

# The first free block of $SUBID_COUNT subordinate IDs at or above $SUBID_FLOOR in the given subuid/subgid files
# (`name:start:count` lines; missing files count as empty).
next_subid_start() {
  local file
  for file in "$@"; do [ -r "$file" ] && cat -- "$file"; done | awk -F: -v floor="$SUBID_FLOOR" -v size="$SUBID_COUNT" '
    $2 ~ /^[0-9]+$/ && $3 ~ /^[0-9]+$/ { n++; s[n] = $2 + 0; e[n] = $2 + $3 }
    END {
      start = floor
      do { moved = 0; for (i = 1; i <= n; i++) if (s[i] < start + size && e[i] > start) { start = e[i]; moved = 1 } } while (moved)
      printf "%d\n", start
    }'
}

# The users whose subordinate IDs in the given file overlap a range of $1: a shared range would let one instance's
# containers own another instance's files.
subid_overlaps() {
  local user="$1" file="$2"
  [ -r "$file" ] || return 0
  awk -F: -v user="$user" '
    $2 ~ /^[0-9]+$/ && $3 ~ /^[0-9]+$/ { n++; name[n] = $1; s[n] = $2 + 0; e[n] = $2 + $3 }
    END {
      for (i = 1; i <= n; i++) if (name[i] == user)
        for (j = 1; j <= n; j++) if (name[j] != user && s[j] < e[i] && e[j] > s[i]) print name[j]
    }' "$file" | sort -u
}

# Node's major version: NODE_MAJOR, else the target repository's .nvmrc.
node_major() {
  if [ -n "$NODE_MAJOR" ]; then echo "$NODE_MAJOR"; return 0; fi
  [ -f "$REPO_ROOT/.nvmrc" ] || fail "no $REPO_ROOT/.nvmrc: set NODE_MAJOR"
  local major
  major="$(tr -d 'v \n' < "$REPO_ROOT/.nvmrc")"
  [[ "$major" =~ ^[1-9][0-9]*$ ]] || fail "$REPO_ROOT/.nvmrc must hold a major version: set NODE_MAJOR"
  echo "$major"
}

# Playwright's version: PLAYWRIGHT_VERSION, else @playwright/test of the target repository's app; empty when neither
# is there (the browser libraries are then skipped).
playwright_version() {
  if [ -n "$PLAYWRIGHT_VERSION" ]; then echo "$PLAYWRIGHT_VERSION"; return 0; fi
  local manifest="$REPO_ROOT/packages/app/package.json" version
  [ -f "$manifest" ] || return 0
  version="$(grep -oE '"@playwright/test": *"[^"]+"' "$manifest" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' || true)"
  [ -n "$version" ] || fail "no @playwright/test version in $manifest: set PLAYWRIGHT_VERSION"
  echo "$version"
}

# The package manager to provision: PACKAGE_MANAGER, else `packageManager` of the target repository's package.json
# (name@version, optionally +sha<n>.<hex>, which corepack verifies); empty when neither is there.
package_manager() {
  local manager="$PACKAGE_MANAGER" manifest="$REPO_ROOT/package.json"
  if [ -z "$manager" ]; then
    [ -f "$manifest" ] || return 0
    manager="$(grep -oE '"packageManager": *"[^"]*"' "$manifest" | head -n1 | sed -E 's/.*"([^"]*)"$/\1/' || true)"
    [ -n "$manager" ] || return 0
  fi
  [[ "$manager" =~ ^[a-z]+@[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?(\+sha[0-9]+\.[0-9a-f]+)?$ ]] \
    || fail "packageManager $manager is not name@x.y.z[+sha<n>.<hex>]: set PACKAGE_MANAGER"
  echo "$manager"
}

install_packages() {
  log "installing the packages rootless Docker and the builds need"
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    uidmap dbus-user-session slirp4netns curl jq git ca-certificates xz-utils build-essential python3 >/dev/null
}

create_user() {
  if ! id "$CI_USER" >/dev/null 2>&1; then
    log "creating the user $CI_USER"
    useradd --system --create-home --home-dir "/home/$CI_USER" --shell /usr/sbin/nologin "$CI_USER"
  fi
  local home
  home="$(ci_home)"
  chmod 0750 "$home"
  # The runner user must not reach the system Docker daemon or any other user's files through a group.
  local groups
  groups="$(id -nG "$CI_USER")"
  for group in $groups; do
    [ "$group" = "$CI_USER" ] || fail "$CI_USER is in the group $group; remove it (gpasswd -d $CI_USER $group)"
  done
  # One range for both files, free in both, so no two instances share subordinate IDs.
  local start
  start="${SUBID_START:-$(next_subid_start /etc/subuid /etc/subgid)}"
  grep -q "^$CI_USER:" /etc/subuid || usermod --add-subuids "$start-$((start + SUBID_COUNT - 1))" "$CI_USER"
  grep -q "^$CI_USER:" /etc/subgid || usermod --add-subgids "$start-$((start + SUBID_COUNT - 1))" "$CI_USER"
  loginctl enable-linger "$CI_USER"
  for _ in $(seq 1 30); do [ -S "/run/user/$(ci_uid)/bus" ] && break; sleep 1; done
  [ -S "/run/user/$(ci_uid)/bus" ] || fail "the user session of $CI_USER did not start (is dbus-user-session installed?)"
}

# Ubuntu 23.10+ denies unprivileged user namespaces to unconfined programs. Rootless Docker (rootlesskit) and the
# Chromium sandbox of the browser tests need them, so they get a profile that allows them and nothing else changes.
install_apparmor() {
  local restrict=/proc/sys/kernel/apparmor_restrict_unprivileged_userns
  if [ ! -r "$restrict" ] || [ "$(cat "$restrict")" != 1 ]; then return 0; fi
  log "allowing user namespaces for rootlesskit and $CI_USER's browsers (AppArmor)"
  local profiles
  profiles="$(write_apparmor_profiles)"
  # shellcheck disable=SC2086 # one path per word
  apparmor_parser -r $profiles
}

# Writes this instance's profiles into $APPARMOR_DIR and prints their paths. rootlesskit is one binary for the whole
# machine, and two profiles attached to the same path conflict, so its profile is written only while no other profile
# (the distribution's or another instance's) attaches to it already.
write_apparmor_profiles() {
  local rootlesskit="$APPARMOR_DIR/$INSTANCE-rootlesskit" browsers="$APPARMOR_DIR/$INSTANCE-browsers"
  if rootlesskit_profile_elsewhere; then
    log "rootlesskit already has an AppArmor profile; $INSTANCE-rootlesskit is not needed" >&2
    if [ -f "$rootlesskit" ]; then
      apparmor_parser -R "$rootlesskit" >/dev/null 2>&1 || true
      rm -f "$rootlesskit"
    fi
  else
    cat > "$rootlesskit" <<EOF
abi <abi/4.0>,
include <tunables/global>

profile $INSTANCE-rootlesskit /usr/bin/rootlesskit flags=(unconfined) {
  userns,
  include if exists <local/$INSTANCE-rootlesskit>
}
EOF
    echo "$rootlesskit"
  fi
  cat > "$browsers" <<EOF
abi <abi/4.0>,
include <tunables/global>

# Chromium builds that Playwright, agent-browser and Lighthouse use, installed under $CI_USER's home.
profile $INSTANCE-browsers /home/$CI_USER/**/{chrome,chromium,chrome-headless-shell,headless_shell} flags=(unconfined) {
  userns,
  include if exists <local/$INSTANCE-browsers>
}
EOF
  echo "$browsers"
}

# True when a profile file other than this instance's own attaches to /usr/bin/rootlesskit.
rootlesskit_profile_elsewhere() {
  local file
  for file in "$APPARMOR_DIR"/*; do
    if [ ! -f "$file" ] || [ "$file" = "$APPARMOR_DIR/$INSTANCE-rootlesskit" ]; then continue; fi
    grep -qE '^[[:space:]]*profile[[:space:]]+[^[:space:]]+[[:space:]]+/usr/bin/rootlesskit[[:space:]]' "$file" && return 0
  done
  return 1
}

install_rootless_docker() {
  local home
  home="$(ci_home)"
  if [ ! -f "$home/.config/systemd/user/docker.service" ]; then
    log "installing rootless Docker for $CI_USER"
    as_ci dockerd-rootless-setuptool.sh install >/dev/null
  fi
  as_ci systemctl --user enable --now docker.service
  as_ci env DOCKER_HOST="unix:///run/user/$(ci_uid)/docker.sock" docker info --format '{{.SecurityOptions}}' \
    | grep -q rootless || fail "the Docker daemon of $CI_USER is not rootless"
}

# Node from .nvmrc (or NODE_MAJOR), checked against nodejs.org's SHASUMS256.txt, as a root-owned copy. Each slot gets a
# fresh copy of it before every job (`reset-slot`), because `corepack enable` (the first CI step, before setup-node)
# writes into Node's bin dir.
install_node() {
  local major index tarball sum tmp
  major="$(node_major)"
  index="https://nodejs.org/dist/latest-v${major}.x"
  tmp="$(mktemp -d)"
  curl --proto "=https" -fsSL "$index/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  tarball="$(grep -oE "node-v[0-9.]+-linux-x64\.tar\.xz" "$tmp/SHASUMS256.txt" | head -n1)"
  [ -n "$tarball" ] || fail "no linux-x64 Node $major release in $index"
  if [ "$(cat "$OPT_DIR/node/.tarball" 2>/dev/null)" != "$tarball" ]; then
    log "installing $tarball"
    curl --proto "=https" -fsSL "$index/$tarball" -o "$tmp/$tarball"
    sum="$(grep " $tarball\$" "$tmp/SHASUMS256.txt" | cut -d' ' -f1)"
    echo "$sum  $tmp/$tarball" | sha256sum --check --quiet
    rm -rf "$OPT_DIR/node"
    mkdir -p "$OPT_DIR/node"
    tar -xJf "$tmp/$tarball" -C "$OPT_DIR/node" --strip-components=1
    echo "$tarball" > "$OPT_DIR/node/.tarball"
  fi
  rm -rf "$tmp"
  # Jobs get their own copy of this Node in their slot before each job (`reset-slot`); the persistent copy under the
  # runner user's home that earlier versions kept (and every job could rewrite) is removed.
  rm -rf "$(ci_home)/.local/node"
}

# The pinned package manager in a root-owned corepack cache ($OPT_DIR/corepack). `reset-slot` copies it into each
# slot's empty HOME (corepack's default cache, ~/.cache/node/corepack), so `corepack enable` and setup-node's
# `yarn --version` find it there and never download it; 12 slots fetching it at once failed with connect timeouts
# (#1336). A repository that changes its packageManager reruns install; until then its jobs download the new one.
install_package_manager() {
  local manager tmp
  manager="$(package_manager)"
  if [ -z "$manager" ]; then
    log "no PACKAGE_MANAGER and no packageManager in $REPO_ROOT/package.json: skipping the corepack cache"
    rm -rf "${OPT_DIR:?}/corepack"
    return 0
  fi
  [ "$(cat "$OPT_DIR/corepack/.package-manager" 2>/dev/null)" != "$manager" ] || return 0
  log "provisioning ${manager%%+*} in $OPT_DIR/corepack"
  tmp="$(mktemp -d)"
  jq -n --arg manager "$manager" '{packageManager: $manager}' > "$tmp/package.json"
  # corepack starts with `#!/usr/bin/env node`, and sudo's secure_path has no Node: the provisioned Node goes first on
  # PATH, as for npx below, or install stops with `env: 'node': No such file or directory` (#1336).
  (cd "$tmp" && PATH="$OPT_DIR/node/bin:$PATH" COREPACK_HOME="$tmp/corepack" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    "$OPT_DIR/node/bin/corepack" install) >/dev/null
  echo "$manager" > "$tmp/corepack/.package-manager"
  chmod -R a+rX,go-w "$tmp/corepack"
  rm -rf "${OPT_DIR:?}/corepack"
  mv "$tmp/corepack" "$OPT_DIR/corepack"
  rm -rf "$tmp"
}

# The system libraries of Playwright's Chromium (the hosted runner gets them from `--with-deps`, which needs sudo).
install_browser_libraries() {
  local version
  version="$(playwright_version)"
  if [ -z "$version" ]; then
    log "no PLAYWRIGHT_VERSION and no $REPO_ROOT/packages/app/package.json: skipping the browser libraries"
    return 0
  fi
  log "installing the system libraries of Playwright $version's Chromium"
  PATH="$OPT_DIR/node/bin:$PATH" npx --yes "playwright@$version" install-deps chromium >/dev/null
}

install_runner() {
  local release="$OPT_DIR/actions-runner-$RUNNER_VERSION"
  if [ ! -x "$release/run.sh" ]; then
    log "installing the GitHub Actions runner $RUNNER_VERSION"
    local tmp
    tmp="$(mktemp -d)"
    curl --proto "=https" -fsSL -o "$tmp/runner.tar.gz" \
      "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/actions-runner-linux-x64-$RUNNER_VERSION.tar.gz"
    echo "$RUNNER_SHA256  $tmp/runner.tar.gz" | sha256sum --check --quiet
    mkdir -p "$release"
    tar -xzf "$tmp/runner.tar.gz" -C "$release"
    rm -rf "$tmp"
  fi
  ln -sfn "$release" "$OPT_DIR/actions-runner"
  local home
  home="$(ci_home)"
  mkdir -p "$home/runners"
  chown "$CI_USER:$CI_USER" "$home/runners"
  chmod 0750 "$home/runners"
  create_slot_dirs "$home"
}

# One directory per slot under <home>/runners, owned by the runner user, mode 0750. `reset-slot` rebuilds a slot's
# directory before every job; creating them here too means a unit never depends on an earlier start for its working
# directory (#1336).
create_slot_dirs() {
  local home="$1" slot
  for slot in $(seq 1 "$SLOTS"); do
    install -d -m 0750 -o "$CI_USER" -g "$CI_USER" "$home/runners/$slot"
  done
}

# The directory of the GitHub token: root only.
install_token_dir() {
  mkdir -p "$(dirname "$TOKEN_FILE")"
  chmod 0700 "$(dirname "$TOKEN_FILE")"
}

# The job hooks of an install before #1336 had no extension, which the runner refuses: it fails every job before its
# first step. The new hooks end in .sh; the old files go, so nothing can name them any more.
LEGACY_HOOKS=(job-started job-completed)

install_helpers() {
  mkdir -p "$LIBEXEC_DIR"
  local legacy
  for legacy in "${LEGACY_HOOKS[@]}"; do rm -f "${LIBEXEC_DIR:?}/$legacy"; done
  # Runs as root before each slot starts: one JIT runner configuration from GitHub, readable by the runner user only.
  cat > "$LIBEXEC_DIR/jit-config" <<EOF
#!/usr/bin/env bash
set -euo pipefail
slot="\$1"
[ -s "$TOKEN_FILE" ] || { echo "no GitHub token in $TOKEN_FILE (docs/ops/ci-runners.md)" >&2; exit 1; }
umask 077
install -d -m 0700 -o "$CI_USER" -g "$CI_USER" "$RUN_DIR"
headers="\$(mktemp)"
trap 'rm -f "\$headers"' EXIT
printf 'Authorization: Bearer %s\nAccept: application/vnd.github+json\nX-GitHub-Api-Version: 2022-11-28\n' \\
  "\$(tr -d ' \n' < "$TOKEN_FILE")" > "\$headers"
body="\$(jq -n --arg name "\$(hostname -s)-\$slot-\$(date +%s)" --argjson labels '$RUNNER_LABELS' \\
  '{name: \$name, runner_group_id: 1, labels: \$labels, work_folder: "_work"}')"
curl -fsS -X POST -H @"\$headers" -d "\$body" \\
  "https://api.github.com/repos/$REPO/actions/runners/generate-jitconfig" \\
  | jq -er .encoded_jit_config > "$RUN_DIR/slot-\$slot.jit"
chown "$CI_USER:$CI_USER" "$RUN_DIR/slot-\$slot.jit"
EOF
  # Runs as the runner user: takes the configuration (single use), deletes it, runs one job from its slot directory.
  # The job's PATH is set here: `run.sh` never reads the slot's `.path` (only the runner's own service wrapper
  # `bin/runsvc.sh` does), so without this export every step ran with systemd's default PATH, which lacks the slot's
  # Node, and the first step failed with `corepack: command not found` (#1336).
  cat > "$LIBEXEC_DIR/run-slot" <<EOF
#!/usr/bin/env bash
set -euo pipefail
cd "$(ci_home)/runners/\$1"
export PATH="\$PWD/$SLOT_PATH"
file="$RUN_DIR/slot-\$1.jit"
config="\$(cat "\$file")"
rm -f "\$file"
exec ./run.sh --jitconfig "\$config"
EOF
  # Runs as root before each job: a fresh slot from the root-owned runner release and Node, an empty HOME, and the job
  # environment. A job can change anything in its slot, but the next job starts from this again. systemd starts it in
  # the slot directory it deletes, so it leaves that directory first: a process whose working directory was removed
  # cannot start Node (`uv_cwd` ENOENT, #1336).
  cat > "$LIBEXEC_DIR/reset-slot" <<EOF
#!/usr/bin/env bash
set -euo pipefail
cd /
slot="\$1"
[[ "\$slot" =~ ^[1-9][0-9]*$ ]] || { echo "bad slot \$slot" >&2; exit 1; }
home="\$(getent passwd "$CI_USER" | cut -d: -f6)"
uid="\$(id -u "$CI_USER")"
dir="\$home/runners/\$slot"
rm -rf --one-file-system "\$dir"
install -d -m 0750 -o "$CI_USER" -g "$CI_USER" "\$dir"
cp -a "$OPT_DIR/actions-runner/." "\$dir/"
cp -a "$OPT_DIR/node" "\$dir/.node"
install -d -m 0700 "\$dir/home"
if [ -d "$OPT_DIR/corepack" ]; then
  install -d -m 0700 "\$dir/home/.cache" "\$dir/home/.cache/node"
  cp -a "$OPT_DIR/corepack" "\$dir/home/.cache/node/corepack"
fi
cat > "\$dir/.env" <<ENV
DOCKER_HOST=unix:///run/user/\$uid/docker.sock
XDG_RUNTIME_DIR=/run/user/\$uid
HOME=\$dir/home
CI_RUNNER_SLOT=\$slot
$(printf '%s\n' "${JOB_YARN_ENV[@]}")
ACTIONS_RUNNER_HOOK_JOB_STARTED=$LIBEXEC_DIR/job-started.sh
ACTIONS_RUNNER_HOOK_JOB_COMPLETED=$LIBEXEC_DIR/job-completed.sh
ENV
echo "\$dir/$SLOT_PATH" > "\$dir/.path"
chown -R "$CI_USER:$CI_USER" "\$dir"
cd "\$dir"
runuser -u "$CI_USER" -- env HOME="\$dir/home" PATH="\$dir/.node/bin:/usr/bin:/bin" "\$dir/.node/bin/corepack" enable
EOF
  # Runs as the runner user at the start of every job (ACTIONS_RUNNER_HOOK_JOB_STARTED). It is root-owned and lives
  # outside any checkout, so a pull request cannot change it: only a push to $REPO, or a pull request whose head
  # repository is $REPO, may run here. Anything else fails the job before its first step.
  cat > "$LIBEXEC_DIR/job-started.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
deny() { echo "::error::self-hosted runner refused this job: \$1 (docs/ops/ci-runners.md)" >&2; exit 1; }
[ "\${GITHUB_REPOSITORY:-}" = "$REPO" ] || deny "repository \${GITHUB_REPOSITORY:-unset}"
[ -r "\${GITHUB_EVENT_PATH:-}" ] || deny "no event payload"
case "\${GITHUB_EVENT_NAME:-}" in
  push) ;;
  pull_request)
    head="\$(jq -r '.pull_request.head.repo.full_name // empty' "\$GITHUB_EVENT_PATH")"
    [ "\$head" = "$REPO" ] || deny "pull request from \${head:-an unknown repository}"
    ;;
  *) deny "event \${GITHUB_EVENT_NAME:-unset}" ;;
esac
EOF
  # Runs as the runner user at the end of every job (ACTIONS_RUNNER_HOOK_JOB_COMPLETED), root-owned like job-started.
  # All slots share one rootless Docker daemon, and only the slot directory is rebuilt before a job. A dependency-bot
  # branch runs newly published third-party code, so after its job this removes what the job left in that daemon, then
  # every unused image, tag, volume and network and the build cache, so no later job (a push to the base branch
  # included) uses an image or a cache layer that job planted (#1238). Other jobs keep their images for the next one.
  # The jobs of the other slots run in the same daemon at the same time (the integration shards of a run start within
  # seconds), so a container is removed only when this job owns it or no job still running can (#1593): the job's own
  # containers carry the label ci-runner.slot=<its slot> (the integration harness sets it from CI_RUNNER_SLOT); a
  # container that carries another slot, or none, stays while a job still running could have created it (that job
  # started before it and runs on the slot it names, or it names none). Every other container created since this job
  # started goes, and so does every container whose slot label names no job still running (left by an ended job).
  # PATH and DOCKER_HOST are written here, not taken from the job, and the branch, actor and slot come from the
  # runner's environment, which a job step cannot change.
  cat > "$LIBEXEC_DIR/job-completed.sh" <<EOF
#!/usr/bin/env bash
set -uo pipefail
export PATH="$HOOK_PATH"
export DOCKER_HOST="unix:///run/user/\$(id -u)/docker.sock"
bot=
case "\${GITHUB_HEAD_REF:-}" in renovate/*|dependabot/*) bot=yes ;; esac
case " \${GITHUB_ACTOR:-} \${GITHUB_TRIGGERING_ACTOR:-} " in *" renovate[bot] "*|*" dependabot[bot] "*) bot=yes ;; esac
[ -n "\$bot" ] || exit 0
failed=0
warn() { echo "::warning::Docker clean-up after this bot-branch job: \$1 (docs/ops/ci-runners.md)" >&2; failed=1; }
slot="\${CI_RUNNER_SLOT:-}"
[[ "\$slot" =~ ^[1-9][0-9]*$ ]] || slot=
now=\$(date +%s)
# The job started with the runner's Runner.Worker process; when it is not found, every container counts as the job's.
since=0
self=
pid=\$\$
while [[ "\$pid" =~ ^[0-9]+$ ]] && [ "\$pid" -gt 1 ]; do
  if [ "\$(ps -o comm= -p "\$pid" | tr -d ' ')" = Runner.Worker ]; then
    self="\$pid"
    age="\$(ps -o etimes= -p "\$pid" | tr -d ' ')"
    [[ "\$age" =~ ^[0-9]+$ ]] && since=\$(( now - age - 5 ))
    break
  fi
  pid="\$(ps -o ppid= -p "\$pid" | tr -d ' ')"
done
# The other jobs still running, as "<start> <slot>": every other Runner.Worker of this user. The slot comes from the
# worker's path (runners/<slot>/bin/Runner.Worker); a worker whose slot is unknown may own any container.
others=()
workers="\$(ps -u "\$(id -u)" -o pid=,etimes=,comm=)" || warn "cannot list the running jobs"
while read -r wpid wage wcomm; do
  [ "\$wcomm" = Runner.Worker ] && [ "\$wpid" != "\$self" ] && [[ "\$wage" =~ ^[0-9]+$ ]] || continue
  wslot=
  [[ "\$(readlink "/proc/\$wpid/exe" 2>/dev/null)" =~ /runners/([1-9][0-9]*)/bin/Runner\.Worker$ ]] && wslot="\${BASH_REMATCH[1]}"
  others+=("\$(( now - wage - 5 )) \$wslot")
done <<< "\$workers"
ids=()
kept=0
containers="\$(docker ps --all --quiet --no-trunc)" || warn "cannot list the containers"
for id in \$containers; do
  info="\$(docker inspect --format '{{.Created}} {{index .Config.Labels "ci-runner.slot"}}' "\$id")" || { warn "cannot inspect container \$id"; continue; }
  owner=
  [[ "\$info" != *" "* ]] || owner="\${info#* }"
  [ "\$owner" != "<no value>" ] || owner=
  at="\$(date -d "\${info%% *}" +%s 2>/dev/null)" || at=0
  # Older than this job and not marked by a slot: another job's, or the daemon's own; the daily prune handles it.
  [ "\$at" -ge "\$since" ] || [ -n "\$owner" ] || continue
  if [ -z "\$slot" ] || [ "\$owner" != "\$slot" ]; then
    theirs=
    for other in "\${others[@]}"; do
      ostart="\${other%% *}"
      oslot="\${other#* }"
      if [ "\$at" -ge "\$ostart" ] && { [ -z "\$owner" ] || [ -z "\$oslot" ] || [ "\$owner" = "\$oslot" ]; }; then
        theirs=yes
        break
      fi
    done
    if [ -n "\$theirs" ]; then kept=\$(( kept + 1 )); continue; fi
  fi
  ids+=("\$id")
done
if [ "\${#ids[@]}" -gt 0 ]; then
  docker rm --force --volumes "\${ids[@]}" >/dev/null || warn "cannot remove the job's containers"
fi
docker image prune --all --force >/dev/null || warn "cannot remove the unused images"
docker volume prune --all --force >/dev/null || warn "cannot remove the unused volumes"
docker network prune --force >/dev/null || warn "cannot remove the unused networks"
docker builder prune --all --force >/dev/null || warn "cannot remove the build cache"
echo "Docker state of this bot-branch job removed: \${#ids[@]} container(s), unused images, volumes, networks, build cache; kept \${kept} container(s) of other running jobs"
exit "\$failed"
EOF
  chmod 0755 "$LIBEXEC_DIR/jit-config" "$LIBEXEC_DIR/run-slot" "$LIBEXEC_DIR/reset-slot" "$LIBEXEC_DIR/job-started.sh" \
    "$LIBEXEC_DIR/job-completed.sh"
}

install_units() {
  local uid home
  uid="$(ci_uid)"
  home="$(ci_home)"
  log "writing the systemd units ($SLOTS slots, CPUQuota=$CPU_QUOTA, MemoryMax=$MEMORY_MAX)"
  # The slots run in the user's slice, next to its rootless Docker and the containers the jobs start, so one cap
  # covers everything a CI job uses.
  mkdir -p "$UNIT_DIR/user-$uid.slice.d"
  cat > "$UNIT_DIR/user-$uid.slice.d/50-$INSTANCE.conf" <<EOF
# Written by scripts/ci-runner-setup.sh (#834): every CI job and its containers share these caps.
[Slice]
CPUQuota=$CPU_QUOTA
MemoryHigh=$MEMORY_HIGH
MemoryMax=$MEMORY_MAX
TasksMax=$TASKS_MAX
EOF
  cat > "$UNIT_DIR/$INSTANCE-runner@.service" <<EOF
# Written by scripts/ci-runner-setup.sh (#834). One ephemeral GitHub Actions runner: one job, then a fresh registration.
[Unit]
Description=$TITLE runner slot %i (ephemeral, one job per registration)
Wants=network-online.target user@$uid.service
After=network-online.target user@$uid.service
StartLimitIntervalSec=600
StartLimitBurst=10

[Service]
Type=simple
User=$CI_USER
Group=$CI_USER
Slice=user-$uid.slice
# The leading "-": systemd changes to this directory before every ExecStartPre, also the "+" ones, and a slot whose
# directory is missing (deleted by hand, or a disk clean-up) must still reach reset-slot, which rebuilds it (#1336).
WorkingDirectory=-$home/runners/%i
Environment=HOME=$home/runners/%i/home
Environment=XDG_RUNTIME_DIR=/run/user/$uid
Environment=DOCKER_HOST=unix:///run/user/$uid/docker.sock
# The slot that marks this job's containers (ci-runner.slot), so the job-completed hook tells them apart (#1593).
Environment=CI_RUNNER_SLOT=%i
Environment=ACTIONS_RUNNER_HOOK_JOB_STARTED=$LIBEXEC_DIR/job-started.sh
Environment=ACTIONS_RUNNER_HOOK_JOB_COMPLETED=$LIBEXEC_DIR/job-completed.sh
$(printf 'Environment=%s\n' "${JOB_YARN_ENV[@]}")
ExecStartPre=+$LIBEXEC_DIR/reset-slot %i
ExecStartPre=+$LIBEXEC_DIR/jit-config %i
ExecStart=$LIBEXEC_DIR/run-slot %i
Restart=always
RestartSec=10
TimeoutStopSec=120
# The job sees its own home only: the other homes (the owner's, the sandboxes, the Cezar state) are hidden.
# ProtectHome=tmpfs also hides /run/user (and /root), so the runner user's own runtime directory, which holds its
# rootless Docker socket (DOCKER_HOST), is bound back in; the other users' runtime directories stay hidden (#1336).
ProtectHome=tmpfs
BindPaths=$home
BindPaths=/run/user/$uid
PrivateTmp=yes
ProtectSystem=full
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes

[Install]
WantedBy=multi-user.target
EOF
  cat > "$UNIT_DIR/$INSTANCE-prune.service" <<EOF
# Written by scripts/ci-runner-setup.sh (#834).
[Unit]
Description=Remove Docker data of the $TITLE runners older than two days

[Service]
Type=oneshot
User=$CI_USER
Slice=user-$uid.slice
Environment=XDG_RUNTIME_DIR=/run/user/$uid
Environment=DOCKER_HOST=unix:///run/user/$uid/docker.sock
ExecStart=/usr/bin/docker system prune --all --force --filter until=48h
EOF
  cat > "$UNIT_DIR/$INSTANCE-prune.timer" <<EOF
# Written by scripts/ci-runner-setup.sh (#834).
[Unit]
Description=Daily clean-up of the $TITLE runners' Docker data

[Timer]
OnCalendar=*-*-* 04:30
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now "$INSTANCE-prune.timer" >/dev/null
}

# Rootless Docker runs outside the slots' namespaces, so a job could mount any path its user can read into a
# container. Every home must therefore be closed to "others": the people's homes (uid 1000 and above) and the homes
# under /home of system users, which include every runner instance's home with its runner work directories, so no
# instance reads another one's checkouts, caches or Docker data. Takes the passwd file (default /etc/passwd; the unit
# tests pass their own).
# shellcheck disable=SC2120
audit_homes() {
  local passwd="${1:-/etc/passwd}" open=0
  while IFS=: read -r name _ uid _ _ home _; do
    [[ "$uid" =~ ^[0-9]+$ ]] || continue
    [ "$uid" -ge 1000 ] || [[ "$home" == "$HOMES_DIR"/* ]] || continue
    if [ "$name" = nobody ] || [ ! -d "$home" ]; then continue; fi
    if [ $(( 0$(stat -c '%a' "$home") & 07 )) -ne 0 ]; then
      log "WARNING: $home is open to other users ($(stat -c '%a' "$home")); run: chmod o-rwx $home"
      open=1
    fi
  done < "$passwd"
  [ "$open" -eq 0 ] && log "home directories: none open to other users"
  return 0
}

# Every instance has its own subordinate ID range (create_user); warns when $CI_USER's overlaps another user's.
audit_subids() {
  local file others
  for file in /etc/subuid /etc/subgid; do
    others="$(subid_overlaps "$CI_USER" "$file" | tr '\n' ' ')"
    if [ -n "$others" ]; then
      log "WARNING: the range of $CI_USER in $file overlaps the range of: $others(give each user its own range)"
    fi
  done
  return 0
}

# The runner runs ACTIONS_RUNNER_HOOK_JOB_STARTED and _COMPLETED only from a path ending in .sh, .ps1 or .js, and fails
# every job before its first step otherwise (#1336). Warns about each file that still names another hook path (the
# runner unit, a slot's .env written before the last install) and about an extensionless hook left in LIBEXEC_DIR.
# Takes the runner unit (default the installed one) and the runners directory (default none: no slot is checked).
audit_hooks() {
  local unit="${1:-$UNIT_DIR/$INSTANCE-runner@.service}" runners="${2:-}" file legacy bad=0
  local files=("$unit")
  [ -z "$runners" ] || files+=("$runners"/*/.env)
  for file in "${files[@]}"; do
    [ -f "$file" ] || continue
    if awk -F= '/^(Environment=)?ACTIONS_RUNNER_HOOK_JOB_(STARTED|COMPLETED)=/ && $NF !~ /\.(sh|ps1|js)$/ { bad = 1 }
        END { exit !bad }' "$file"; then
      log "WARNING: $file names a job hook without .sh, .ps1 or .js (every job fails); rerun install, restart the slots"
      bad=1
    fi
  done
  for legacy in "${LEGACY_HOOKS[@]}"; do
    if [ -e "$LIBEXEC_DIR/$legacy" ]; then
      log "WARNING: $LIBEXEC_DIR/$legacy is the hook of an older install; rerun install"
      bad=1
    fi
  done
  return "$bad"
}

# ProtectHome=tmpfs hides /run/user: a runner unit without `BindPaths=/run/user/<uid>` leaves every job without the
# rootless Docker socket (`dial unix /run/user/<uid>/docker.sock: no such file or directory`, #1336). Warns when the
# runner unit (default the installed one; a missing unit is no finding) lacks that line for uid (default $CI_USER's).
audit_runtime_dir() {
  local unit="${1:-$UNIT_DIR/$INSTANCE-runner@.service}" uid="${2:-}"
  [ -f "$unit" ] || return 0
  [ -n "$uid" ] || uid="$(ci_uid)"
  grep -qx "BindPaths=/run/user/$uid" "$unit" && return 0
  log "WARNING: $unit does not bind /run/user/$uid (jobs see no Docker socket); rerun install, restart the slots"
  return 1
}

# Looks into the mount namespace of every running slot for the rootless Docker socket and names each slot that does
# not see it. Takes the uid (default $CI_USER's).
audit_slot_sockets() {
  local uid="${1:-}" unit pid bad=0 seen=0
  [ -n "$uid" ] || uid="$(ci_uid)"
  for unit in $(systemctl list-units --plain --no-legend --state=active "$INSTANCE-runner@*.service" | awk '{print $1}'); do
    pid="$(systemctl show -p MainPID --value "$unit")"
    [[ "$pid" =~ ^[1-9][0-9]*$ ]] || continue
    seen=$((seen + 1))
    if ! nsenter -t "$pid" -m test -S "/run/user/$uid/docker.sock"; then
      log "WARNING: $unit sees no /run/user/$uid/docker.sock; rerun install, then stop, reset-failed and start"
      bad=1
    fi
  done
  [ "$bad" -ne 0 ] || [ "$seen" -eq 0 ] || log "Docker socket: seen by all $seen running slot(s)"
  return "$bad"
}

cmd_install() {
  check_host
  install_packages
  create_user
  install_apparmor
  install_rootless_docker
  install_node
  install_package_manager
  install_browser_libraries
  install_runner
  install_token_dir
  install_helpers
  install_units
  audit_homes
  audit_subids
  audit_hooks || true
  audit_runtime_dir || true
  if [ -s "$TOKEN_FILE" ]; then
    log "installed; start the slots with: sudo $0 start"
  else
    log "installed; put the GitHub token in $TOKEN_FILE (root, 0600), then: sudo $0 start (docs/ops/ci-runners.md)"
  fi
}

cmd_start() {
  [ -s "$TOKEN_FILE" ] || fail "no GitHub token in $TOKEN_FILE (docs/ops/ci-runners.md)"
  [ "$(stat -c '%U %a' "$TOKEN_FILE")" = "root 600" ] || fail "$TOKEN_FILE must be owned by root with mode 0600"
  local slot failed=()
  # One slot that cannot start does not stop the others; each failed one is named with where to read why (#1336).
  for slot in $(seq 1 "$SLOTS"); do
    if ! systemctl enable --now "$INSTANCE-runner@$slot.service" >/dev/null; then
      log "WARNING: slot $slot did not start; see: journalctl -u $INSTANCE-runner@$slot -n 50"
      failed+=("$slot")
    fi
  done
  if [ "${#failed[@]}" -gt 0 ]; then
    fail "$(( SLOTS - ${#failed[@]} )) of $SLOTS slot(s) started; failed: ${failed[*]} (docs/ops/ci-runners.md, Start the runners)"
  fi
  log "started $SLOTS slot(s); they appear in GitHub under Settings > Actions > Runners while they wait for a job"
}

cmd_stop() {
  local units
  units="$(systemctl list-units --all --plain --no-legend "$INSTANCE-runner@*.service" | awk '{print $1}')"
  for unit in $units; do systemctl disable --now "$unit" >/dev/null; done
  rm -f "$RUN_DIR"/slot-*.jit
  log "stopped every slot; unset the repository variable CI_SELF_HOSTED so no job waits for them"
}

cmd_status() {
  systemctl list-units --all --plain --no-legend "$INSTANCE-runner@*.service" || true
  if id "$CI_USER" >/dev/null 2>&1; then
    systemctl show "user-$(ci_uid).slice" -p CPUQuotaPerSecUSec -p MemoryHigh -p MemoryMax -p MemoryCurrent -p TasksMax
    as_ci env DOCKER_HOST="unix:///run/user/$(ci_uid)/docker.sock" docker info --format 'rootless docker: {{.SecurityOptions}}' || true
    audit_hooks "$UNIT_DIR/$INSTANCE-runner@.service" "$(ci_home)/runners" || true
    audit_runtime_dir || true
    audit_slot_sockets || true
  else
    audit_hooks || true
  fi
  audit_homes
  audit_subids
}

# The names and versions this instance resolves to, one `key=value` per line (no root, changes nothing).
cmd_config() {
  local subids=""
  if id "$CI_USER" >/dev/null 2>&1 && grep -q "^$CI_USER:" /etc/subuid 2>/dev/null; then
    subids="$(grep "^$CI_USER:" /etc/subuid | head -n1 | awk -F: '{ printf "%d-%d", $2, $2 + $3 - 1 }')"
  else
    local start
    start="${SUBID_START:-$(next_subid_start /etc/subuid /etc/subgid)}"
    subids="$start-$((start + SUBID_COUNT - 1))"
  fi
  cat <<EOF
instance=$INSTANCE
user=$CI_USER
home=/home/$CI_USER
repo=$REPO
labels=$RUNNER_LABELS
slots=$SLOTS
subids=$subids
token_file=$TOKEN_FILE
opt_dir=$OPT_DIR
libexec_dir=$LIBEXEC_DIR
run_dir=$RUN_DIR
runner_unit=$INSTANCE-runner@.service
prune_timer=$INSTANCE-prune.timer
slice_dropin=user-<uid>.slice.d/50-$INSTANCE.conf
caps=CPUQuota=$CPU_QUOTA MemoryHigh=$MEMORY_HIGH MemoryMax=$MEMORY_MAX TasksMax=$TASKS_MAX
apparmor_profiles=$INSTANCE-rootlesskit $INSTANCE-browsers
node_major=$(node_major)
playwright_version=$(playwright_version)
package_manager=$(package_manager)
hook_path=$HOOK_PATH
EOF
}

main() {
  local command="${1:-}"
  case "$command" in
    install) require_root "$@"; cmd_install ;;
    start) require_root "$@"; check_settings; cmd_start ;;
    stop) require_root "$@"; check_settings; cmd_stop ;;
    status) require_root "$@"; check_settings; cmd_status ;;
    config) check_settings; cmd_config ;;
    *) sed -n '2,9p' "$0"; exit 2 ;;
  esac
}

# Sourcing the script (the unit tests do) defines the functions without running a command.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  main "$@"
fi
