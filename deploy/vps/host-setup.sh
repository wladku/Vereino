#!/bin/sh
# host-setup.sh — makes a fresh Debian (or Ubuntu LTS) VPS a host of Vereino's own, and keeps it that way (VPS spec
# `.ai/specs/2026-11-29-vereino-own-vps.md`, phase 3: REQ-H07, REQ-H08, DD-H11, DD-H14, DD-H17, DD-H18; runbook
# `docs/ops/vps.md`). Idempotent: every run converges the host to this file and changes nothing that is already right,
# so it is re-run after every change to it (from the serving release: /opt/vereino/releases/<digest>/host-setup.sh).
#
#   sudo sh host-setup.sh            apply, then run the checks
#   sudo sh host-setup.sh --check    only the checks (sshd, firewall, listening ports, Docker, time, swap, updates)
#
# It reads (all placed by a maintainer before the first run; `docs/ops/vps.md` → Host setup):
#   /etc/vereino/host.conf                       environment=staging|production, ghcr_user=<GitHub login of the
#                                                token>, and optionally hostname=, strategy=, swap_size=, warm_paths=
#   /etc/vereino/ssh/maintainers/<login>.pub     one file per maintainer: the account <login>, keys only, sudo
#   /etc/vereino/ssh/deploy.pub                  the public half of the CI deploy key of this host's environment
#   /etc/vereino/ghcr.token                      read-only GHCR token (`read:packages`): image pulls, attestations
#   /etc/vereino/tailscale.authkey               first run only: joins the tailnet, then it is deleted
# and does, in this order: packages and time sync; journald caps; swap; unattended security updates without reboot;
# Docker Engine from Docker's apt repository (held) with the `local` log driver; the GitHub CLI (attestations);
# Tailscale; the accounts (maintainers, `deploy` with its forced command) and sudo rules; `vereino-deploy`, its
# settings and the modes of the secrets files; the GHCR login; the systemd units; sshd (keys only, no root); the
# firewall (80 and 443 from the internet, SSH only over the tailnet). It refuses the sshd step without a maintainer key
# and the firewall step before the host is on the tailnet, so a run never locks the maintainers out.
# POSIX sh; shellcheck runs on it in CI (`ops-lint`). Needs root.
set -eu
umask 022

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
ETC_DIR=/etc/vereino
CONF="$ETC_DIR/host.conf"
MAINTAINER_KEYS="$ETC_DIR/ssh/maintainers"
DEPLOY_KEY="$ETC_DIR/ssh/deploy.pub"
GHCR_TOKEN="$ETC_DIR/ghcr.token"
TAILSCALE_KEY="$ETC_DIR/tailscale.authkey"
SECRETS_FILES="app vault backup postgres redis caddy"
DOCKER_PACKAGES="docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin"
# Docker's release signing key (docs.docker.com/engine/install/debian): the downloaded key must have this fingerprint.
DOCKER_KEY_FINGERPRINT=9DC858229FC7DD38854AE2D88D81803C0EBFCD88
SSHD_DROPIN=/etc/ssh/sshd_config.d/10-vereino.conf
SUDOERS=/etc/sudoers.d/vereino
FORCED_COMMAND="sudo /usr/local/sbin/vereino-deploy --from-ci"
export DEBIAN_FRONTEND=noninteractive

log() { printf '[host-setup] %s\n' "$*"; }
warn() { printf '[host-setup] WARNING: %s\n' "$*" >&2; }
die() {
  printf '[host-setup] ERROR: %s\n' "$*" >&2
  exit 1
}

conf_get() {
  value=""
  if [ -f "$CONF" ]; then
    value=$(sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$CONF" | tail -n 1 | sed 's/[[:space:]]*$//')
  fi
  if [ -n "$value" ]; then printf '%s' "$value"; else printf '%s' "$2"; fi
}

matches() { printf '%s' "$1" | grep -Eq "$2"; }

# write_file <path> <mode>: content from stdin; replaces the file only when it differs. Sets WROTE=1 when it did.
write_file() {
  tmp=$(mktemp "$1.XXXXXX")
  cat >"$tmp"
  chmod "$2" "$tmp"
  if [ -f "$1" ] && cmp -s "$tmp" "$1"; then
    rm -f "$tmp"
    WROTE=0
  else
    mv "$tmp" "$1"
    log "wrote $1"
    WROTE=1
  fi
}

installed() { dpkg-query -W -f '${Status}' "$1" 2>/dev/null | grep -q 'install ok installed'; }

APT_UPDATED=0
apt_install() {
  missing=""
  for package in "$@"; do installed "$package" || missing="$missing $package"; done
  [ -n "$missing" ] || return 0
  if [ "$APT_UPDATED" = 0 ]; then
    apt-get update -q
    APT_UPDATED=1
  fi
  log "installing$missing"
  # shellcheck disable=SC2086 # a list of package names
  apt-get install -y -q --no-install-recommends -o Dpkg::Options::=--force-confold $missing
}

# add_apt_repo <name> <key URL> <deb line without signed-by> [fingerprint]: the key in /etc/apt/keyrings/<name>.gpg.
add_apt_repo() {
  keyring="/etc/apt/keyrings/$1.gpg"
  if [ ! -s "$keyring" ]; then
    log "adding the apt key of $1"
    tmp=$(mktemp)
    curl -fsSL --retry 3 "$2" -o "$tmp"
    if [ -n "${4:-}" ]; then
      fingerprint=$(gpg --show-keys --with-colons "$tmp" 2>/dev/null | awk -F: '/^fpr:/ { print $10; exit }')
      [ "$fingerprint" = "$4" ] || { rm -f "$tmp"; die "the apt key of $1 has fingerprint '$fingerprint', expected $4"; }
    fi
    # Store a binary keyring whatever the download's format (armored or not).
    if grep -q 'BEGIN PGP PUBLIC KEY BLOCK' "$tmp"; then gpg --dearmor <"$tmp" >"$keyring.tmp"; else cp "$tmp" "$keyring.tmp"; fi
    rm -f "$tmp"
    chmod 0644 "$keyring.tmp"
    mv "$keyring.tmp" "$keyring"
  fi
  printf 'deb [arch=%s signed-by=%s] %s\n' "$(dpkg --print-architecture)" "$keyring" "$3" \
    | write_file "/etc/apt/sources.list.d/$1.list" 0644
  if [ "$WROTE" = 1 ]; then APT_UPDATED=0; fi
}

# ---- settings -------------------------------------------------------------------------------------------------------

load_settings() {
  [ -f "$CONF" ] || die "missing $CONF (docs/ops/vps.md → Host setup)"
  ENVIRONMENT=$(conf_get environment "")
  case "$ENVIRONMENT" in staging | production) ;; *) die "host.conf: environment must be staging or production" ;; esac
  if [ "$ENVIRONMENT" = production ]; then default_strategy=overlap; else default_strategy=restart; fi
  STRATEGY=$(conf_get strategy "$default_strategy")
  case "$STRATEGY" in overlap | restart) ;; *) die "host.conf: strategy must be overlap or restart" ;; esac
  HOST_NAME=$(conf_get hostname "vereino-$ENVIRONMENT")
  matches "$HOST_NAME" '^[a-z0-9][a-z0-9-]{0,62}$' || die "host.conf: invalid hostname"
  SWAP_SIZE=$(conf_get swap_size 2G)
  matches "$SWAP_SIZE" '^[0-9]+[MG]$' || die "host.conf: swap_size must look like 2G or 512M"
  GHCR_USER=$(conf_get ghcr_user "")
  matches "$GHCR_USER" '^[A-Za-z0-9][A-Za-z0-9-]{0,38}$' || die "host.conf: ghcr_user must be the GitHub login of the token"
  WARM_PATHS=$(conf_get warm_paths "")
  for path in $WARM_PATHS; do matches "$path" '^/[A-Za-z0-9/_.-]*$' || die "host.conf: invalid warm path"; done
  # shellcheck source=/dev/null
  . /etc/os-release
  OS_ID=$ID
  OS_CODENAME=${VERSION_CODENAME:-}
  case "$OS_ID" in debian | ubuntu) ;; *) die "only Debian and Ubuntu are supported (found $OS_ID)" ;; esac
  [ -n "$OS_CODENAME" ] || die "/etc/os-release has no VERSION_CODENAME"
}

# A public key file: only key lines (type, base64, optional comment) and comments; no options, which only this script
# writes. ssh-keygen must read every key.
check_key_file() {
  if grep -Ev '^[[:space:]]*(#|$)' "$1" \
    | grep -Evq '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com) [A-Za-z0-9+/=]+( .*)?$'; then
    die "$1: every line must be a plain public key (no options)"
  fi
  ssh-keygen -l -f "$1" >/dev/null 2>&1 || die "$1: ssh-keygen cannot read it"
}

# ---- steps ----------------------------------------------------------------------------------------------------------

step_base() {
  apt_install ca-certificates curl gnupg nftables sudo openssh-server unattended-upgrades apt-listchanges
  if [ "$(hostname)" != "$HOST_NAME" ]; then
    log "hostname → $HOST_NAME"
    hostnamectl set-hostname "$HOST_NAME"
  fi
  # Time sync (REQ-H08): systemd-timesyncd unless the image already runs chrony.
  if ! installed chrony; then apt_install systemd-timesyncd; fi
  timedatectl set-ntp true
  # Logs (DD-H17): the journal keeps at most 1 GB and 30 days.
  mkdir -p /etc/systemd/journald.conf.d
  write_file /etc/systemd/journald.conf.d/10-vereino.conf 0644 <<'EOF'
# Written by deploy/vps/host-setup.sh (VPS spec DD-H17): at most 1 GB and 30 days of logs on the host.
[Journal]
SystemMaxUse=1G
MaxRetentionSec=30day
EOF
  if [ "$WROTE" = 1 ]; then systemctl restart systemd-journald; fi
}

step_swap() {
  if [ -z "$(swapon --show=NAME --noheadings)" ]; then
    if [ ! -f /swapfile ]; then
      log "creating a $SWAP_SIZE swap file"
      fallocate -l "$SWAP_SIZE" /swapfile
      chmod 0600 /swapfile
      mkswap /swapfile >/dev/null
    fi
    swapon /swapfile
  fi
  if [ -f /swapfile ] && ! grep -Eq '^/swapfile[[:space:]]' /etc/fstab; then
    printf '/swapfile none swap sw 0 0\n' >>/etc/fstab
    log "added /swapfile to /etc/fstab"
  fi
  # Swap is a cushion, not working memory (*Memory and plan sizing*).
  write_file /etc/sysctl.d/90-vereino.conf 0644 <<'EOF'
# Written by deploy/vps/host-setup.sh: swap only as a cushion before the out-of-memory killer.
vm.swappiness = 10
EOF
  if [ "$WROTE" = 1 ]; then sysctl -q -p /etc/sysctl.d/90-vereino.conf; fi
}

step_updates() {
  # Security updates every day, never an automatic reboot, never Docker (DD-H18: updated by hand in the release window).
  write_file /etc/apt/apt.conf.d/20auto-upgrades 0644 <<'EOF'
// Written by deploy/vps/host-setup.sh (VPS spec DD-H18).
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
  write_file /etc/apt/apt.conf.d/52vereino-unattended-upgrades 0644 <<'EOF'
// Written by deploy/vps/host-setup.sh (VPS spec DD-H18): a reboot or a Docker update restarts every container, so
// both are done by hand; the host check reports reboot-required.
Unattended-Upgrade::Automatic-Reboot "false";
Unattended-Upgrade::Package-Blacklist {
    "docker-ce";
    "docker-ce-cli";
    "containerd.io";
    "docker-buildx-plugin";
    "docker-compose-plugin";
};
EOF
  systemctl enable --now unattended-upgrades.service >/dev/null 2>&1 || true
}

step_docker() {
  install -d -m 0755 /etc/apt/keyrings
  add_apt_repo docker "https://download.docker.com/linux/$OS_ID/gpg" \
    "https://download.docker.com/linux/$OS_ID $OS_CODENAME stable" "$DOCKER_KEY_FINGERPRINT"
  # shellcheck disable=SC2086 # a list of package names
  apt_install $DOCKER_PACKAGES
  # shellcheck disable=SC2086
  apt-mark hold $DOCKER_PACKAGES >/dev/null
  mkdir -p /etc/docker
  write_file /etc/docker/daemon.json 0644 <<'EOF'
{
  "log-driver": "local",
  "log-opts": {
    "max-size": "20m",
    "max-file": "5"
  }
}
EOF
  systemctl enable docker.service >/dev/null 2>&1
  if [ "$WROTE" = 1 ]; then
    if [ -n "$(docker ps -q 2>/dev/null)" ]; then
      warn "daemon.json changed while containers run: restart Docker in the release window (systemctl restart docker)"
    else
      systemctl restart docker
    fi
  fi
  systemctl start docker
}

step_gh() {
  # `vereino-deploy` verifies the build attestation of every digest with `gh attestation verify` (DD-H12).
  add_apt_repo githubcli https://cli.github.com/packages/githubcli-archive-keyring.gpg \
    "https://cli.github.com/packages stable main"
  apt_install gh
}

tailnet_up() { tailscale status --peers=false >/dev/null 2>&1; }

step_tailscale() {
  # Q-H02 (a): maintainers and CI reach SSH only through Tailscale.
  add_apt_repo tailscale "https://pkgs.tailscale.com/stable/$OS_ID/$OS_CODENAME.noarmor.gpg" \
    "https://pkgs.tailscale.com/stable/$OS_ID $OS_CODENAME main"
  apt_install tailscale
  systemctl enable --now tailscaled.service >/dev/null 2>&1
  if ! tailnet_up && [ -s "$TAILSCALE_KEY" ]; then
    log "joining the tailnet as $HOST_NAME"
    tailscale up --auth-key="file:$TAILSCALE_KEY" --hostname="$HOST_NAME"
  fi
  if tailnet_up && [ -e "$TAILSCALE_KEY" ]; then
    rm -f "$TAILSCALE_KEY"
    log "deleted $TAILSCALE_KEY (used once)"
  fi
  tailnet_up || warn "not on the tailnet yet: put a tagged auth key into $TAILSCALE_KEY and run again"
}

step_accounts() {
  getent group vereino-ssh >/dev/null || groupadd --system vereino-ssh
  getent group vereino-maint >/dev/null || groupadd --system vereino-maint
  [ -d "$MAINTAINER_KEYS" ] || die "missing $MAINTAINER_KEYS (one <login>.pub per maintainer)"
  maintainers=""
  for file in "$MAINTAINER_KEYS"/*.pub; do
    [ -f "$file" ] || continue
    login=$(basename "$file" .pub)
    matches "$login" '^[a-z][a-z0-9-]{0,31}$' || die "$file: the login must match [a-z][a-z0-9-]*"
    case "$login" in deploy | root) die "$file: reserved login" ;; esac
    check_key_file "$file"
    if ! id "$login" >/dev/null 2>&1; then
      log "adding the maintainer $login"
      useradd --create-home --shell /bin/bash "$login"
    fi
    # No password at all ('*': none can match), which is not the locked state sshd refuses without PAM.
    usermod -p '*' "$login"
    usermod -a -G vereino-ssh,vereino-maint "$login"
    home=$(getent passwd "$login" | cut -d: -f6)
    install -d -m 0700 -o "$login" -g "$login" "$home/.ssh"
    write_file "$home/.ssh/authorized_keys" 0600 <"$file"
    chown "$login:$login" "$home/.ssh/authorized_keys"
    maintainers="$maintainers $login"
  done
  [ -n "$maintainers" ] || die "no maintainer key in $MAINTAINER_KEYS: the sshd step would lock everyone out"
  # A login whose key file is gone loses SSH and sudo (its account and home stay for the record).
  for member in $(getent group vereino-maint | cut -d: -f4 | tr ',' ' '); do
    case " $maintainers " in *" $member "*) continue ;; esac
    log "removing $member from the maintainers (no key file)"
    gpasswd -d "$member" vereino-maint >/dev/null
    gpasswd -d "$member" vereino-ssh >/dev/null 2>&1 || true
  done

  # `deploy`: CI's account (DD-H11). No password, not in the docker group; its only key runs the forced command, and its
  # home and key file belong to root, so the account cannot change them.
  [ -f "$DEPLOY_KEY" ] || die "missing $DEPLOY_KEY (the public CI deploy key of this environment)"
  check_key_file "$DEPLOY_KEY"
  [ "$(grep -Evc '^[[:space:]]*(#|$)' "$DEPLOY_KEY")" = 1 ] || die "$DEPLOY_KEY must hold exactly one key"
  if ! id deploy >/dev/null 2>&1; then
    log "adding the account deploy"
    useradd --system --home-dir /home/deploy --no-create-home --shell /bin/sh deploy
  fi
  usermod -p '*' deploy
  usermod -a -G vereino-ssh deploy
  install -d -m 0755 -o root -g root /home/deploy /home/deploy/.ssh
  key=$(grep -Ev '^[[:space:]]*(#|$)' "$DEPLOY_KEY")
  printf 'restrict,command="%s" %s\n' "$FORCED_COMMAND" "$key" | write_file /home/deploy/.ssh/authorized_keys 0644

  tmp=$(mktemp)
  cat >"$tmp" <<EOF
# Written by deploy/vps/host-setup.sh (VPS spec DD-H11). CI may run only the forced command, which reads the original
# SSH command; maintainers sign in with keys only and have no password, so their sudo needs none.
Defaults:deploy env_keep += "SSH_ORIGINAL_COMMAND"
deploy ALL=(root) NOPASSWD: /usr/local/sbin/vereino-deploy --from-ci
%vereino-maint ALL=(ALL:ALL) NOPASSWD: ALL
EOF
  visudo -c -q -f "$tmp" || { rm -f "$tmp"; die "the sudoers rules do not parse"; }
  write_file "$SUDOERS" 0440 <"$tmp"
  rm -f "$tmp"
}

step_vereino() {
  install -m 0755 "$SCRIPT_DIR/bin/vereino-deploy" /usr/local/sbin/vereino-deploy.new
  if cmp -s /usr/local/sbin/vereino-deploy.new /usr/local/sbin/vereino-deploy; then
    rm -f /usr/local/sbin/vereino-deploy.new
  else
    mv /usr/local/sbin/vereino-deploy.new /usr/local/sbin/vereino-deploy
    log "installed /usr/local/sbin/vereino-deploy"
  fi
  install -d -m 0755 "$ETC_DIR" /opt/vereino /opt/vereino/releases
  install -d -m 0700 /var/lib/vereino
  {
    printf '# Written by deploy/vps/host-setup.sh from %s; edit host.conf and run host-setup.sh again.\n' "$CONF"
    printf 'environment=%s\nstrategy=%s\n' "$ENVIRONMENT" "$STRATEGY"
    if [ -n "$WARM_PATHS" ]; then printf 'warm_paths=%s\n' "$WARM_PATHS"; fi
  } | write_file "$ETC_DIR/deploy.conf" 0644

  # Secrets files (DD-H14): root only. Missing ones are reported, never invented.
  missing=""
  for name in $SECRETS_FILES; do
    file="$ETC_DIR/$name.env"
    if [ -f "$file" ]; then
      chown root:root "$file"
      chmod 0600 "$file"
    else
      missing="$missing $name.env"
    fi
  done
  [ -z "$missing" ] || warn "secrets files still missing in $ETC_DIR:$missing (docs/ops/vps.md → Secrets)"

  if [ -s "$GHCR_TOKEN" ]; then
    chown root:root "$GHCR_TOKEN"
    chmod 0600 "$GHCR_TOKEN"
    docker login ghcr.io --username "$GHCR_USER" --password-stdin <"$GHCR_TOKEN" >/dev/null 2>&1 \
      || die "docker login ghcr.io refused the token in $GHCR_TOKEN"
    log "logged in to ghcr.io as $GHCR_USER"
  else
    warn "no $GHCR_TOKEN: vereino-deploy cannot pull images or verify attestations yet"
  fi
}

step_units() {
  reload=0
  for unit in "$SCRIPT_DIR"/systemd/*.service "$SCRIPT_DIR"/systemd/*.timer; do
    [ -f "$unit" ] || continue
    # shellcheck disable=SC2094 # reads the repository's unit, writes the one under /etc/systemd/system
    write_file "/etc/systemd/system/$(basename "$unit")" 0644 <"$unit"
    if [ "$WROTE" = 1 ]; then reload=1; fi
  done
  if [ "$reload" = 1 ]; then systemctl daemon-reload; fi
  # The nightly backup only once its secrets exist (spec phase 4); until then a run would only fail.
  if [ -s "$ETC_DIR/backup.env" ]; then
    systemctl enable --now vereino-backup.timer >/dev/null 2>&1
  else
    systemctl disable --now vereino-backup.timer >/dev/null 2>&1 || true
    warn "vereino-backup.timer stays off until $ETC_DIR/backup.env is filled (docs/ops/backups.md)"
  fi
}

step_sshd() {
  grep -Eq '^[[:space:]]*Include[[:space:]]+/etc/ssh/sshd_config\.d/\*\.conf' /etc/ssh/sshd_config \
    || die "/etc/ssh/sshd_config does not include sshd_config.d/*.conf"
  # The first value sshd reads wins, and 10- sorts before the images' own drop-ins (such as 50-cloud-init.conf).
  write_file "$SSHD_DROPIN" 0644 <<'EOF'
# Written by deploy/vps/host-setup.sh (VPS spec REQ-H08, DD-H11): keys only, no root, no forwarding; only the
# maintainers and `deploy` (group vereino-ssh). The firewall admits SSH on the tailnet interface only.
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitEmptyPasswords no
PubkeyAuthentication yes
AuthenticationMethods publickey
AllowGroups vereino-ssh
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
AllowStreamLocalForwarding no
PermitTunnel no
GatewayPorts no
MaxAuthTries 3
LoginGraceTime 30
ClientAliveInterval 300
EOF
  /usr/sbin/sshd -t || die "sshd refuses the configuration"
  if [ "$WROTE" = 1 ] && systemctl is-active --quiet ssh.service; then
    systemctl reload ssh.service
    log "sshd reloaded (open sessions stay)"
  fi
}

step_firewall() {
  write_file "$ETC_DIR/firewall.nft" 0644 <<'EOF'
#!/usr/sbin/nft -f
# Written by deploy/vps/host-setup.sh (VPS spec REQ-H08, Q-H02 (a)); loaded by vereino-firewall.service. Only this
# table is replaced (create, delete, create), so Docker's and Tailscale's own rules stay.
table inet vereino_filter
delete table inet vereino_filter
table inet vereino_filter {
  chain input {
    type filter hook input priority filter; policy drop;
    iif "lo" accept
    ct state established,related accept
    ct state invalid drop
    meta l4proto icmp accept
    meta l4proto ipv6-icmp accept
    # DHCP and DHCPv6 replies to the host's own address lease.
    udp sport 67 udp dport 68 accept
    udp sport 547 udp dport 546 accept
    # The internet: HTTP and HTTPS (Caddy). Nothing else.
    tcp dport { 80, 443 } accept
    # SSH: only over the tailnet.
    iifname "tailscale0" tcp dport 22 accept
  }
}
EOF
  nft -c -f "$ETC_DIR/firewall.nft" || die "nft refuses $ETC_DIR/firewall.nft"
  if ! tailnet_up; then
    warn "the firewall is NOT applied: the host is not on the tailnet, and SSH would close to everyone"
    return 0
  fi
  systemctl enable vereino-firewall.service >/dev/null 2>&1
  if [ "$WROTE" = 1 ] || ! nft list table inet vereino_filter >/dev/null 2>&1; then
    systemctl restart vereino-firewall.service
    log "firewall applied: 80 and 443 from the internet, SSH over the tailnet only"
  fi
}

# ---- checks ---------------------------------------------------------------------------------------------------------

CHECK_FAILED=0
# check <description> <command…>: runs the command quietly and reports ok or FAILED.
check() {
  description=$1
  shift
  if "$@" >/dev/null 2>&1; then
    log "ok      $description"
  else
    log "FAILED  $description"
    CHECK_FAILED=1
  fi
}

sshd_has() { printf '%s\n' "$SSHD_SETTINGS" | grep -qx "$1"; }
docker_logs_local() { [ "$(docker info --format '{{.LoggingDriver}}')" = local ]; }
docker_held() { apt-mark showhold | grep -qx docker-ce; }
time_synced() { [ "$(timedatectl show -p NTPSynchronized --value)" = yes ]; }
swap_active() { [ -n "$(swapon --show=NAME --noheadings)" ]; }
deploy_forced() { grep -q "^restrict,command=\"$FORCED_COMMAND\" " /home/deploy/.ssh/authorized_keys; }
deploy_not_docker() { ! id -nG deploy | tr ' ' '\n' | grep -qx docker; }

run_checks() {
  log "checks:"
  SSHD_SETTINGS=$(/usr/sbin/sshd -T 2>/dev/null || true)
  check "sshd: passwordauthentication no" sshd_has 'passwordauthentication no'
  check "sshd: permitrootlogin no" sshd_has 'permitrootlogin no'
  check "sshd: kbdinteractiveauthentication no" sshd_has 'kbdinteractiveauthentication no'
  check "firewall table inet vereino_filter loaded" nft list table inet vereino_filter
  check "on the tailnet" tailnet_up
  check "Docker log driver local" docker_logs_local
  check "Docker packages held" docker_held
  check "time synchronised" time_synced
  check "swap active" swap_active
  check "unattended-upgrades without reboot" grep -q 'Automatic-Reboot "false"' /etc/apt/apt.conf.d/52vereino-unattended-upgrades
  check "vereino-deploy installed" test -x /usr/local/sbin/vereino-deploy
  check "deploy key runs the forced command only" deploy_forced
  check "deploy is not in the docker group" deploy_not_docker
  log "nftables:"
  nft list table inet vereino_filter 2>/dev/null | sed 's/^/    /' || true
  log "listening TCP sockets (only sshd, Caddy's 80/443 through Docker, Tailscale and local services expected):"
  ss -Htlnp 2>/dev/null | awk '{ print "    " $4 "  " $6 }' || true
  if [ "$CHECK_FAILED" = 1 ]; then die "some checks failed (above)"; fi
  log "all checks passed; from outside the tailnet, a port scan must show only 80 and 443 (docs/ops/vps.md → Checks)"
}

# ---- main -----------------------------------------------------------------------------------------------------------

[ "$(id -u)" = 0 ] || die "run as root (sudo sh host-setup.sh)"
case "${1:-}" in
  --check)
    run_checks
    exit 0
    ;;
  "") ;;
  *) die "usage: host-setup.sh [--check]" ;;
esac

load_settings
log "host $HOST_NAME, environment $ENVIRONMENT, strategy $STRATEGY ($OS_ID $OS_CODENAME)"
step_base
step_swap
step_updates
step_docker
step_gh
step_tailscale
step_accounts
step_vereino
step_units
step_sshd
step_firewall
run_checks
