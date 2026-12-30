#!/usr/bin/env bash
# Prepare apt on a GitHub-hosted runner for `yarn playwright install --with-deps` (.github/workflows/ci.yml).
#
#   scripts/ci-apt-sources.sh      # needs passwordless sudo; never run it on a self-hosted runner (no sudo there)
#
# 1. The image's Microsoft apt source sometimes answers 403, which fails `apt-get update` (exit 100) before any test
#    runs (#889). Playwright needs nothing from it, so it is dropped.
# 2. Hosted Compute Agent 20261207.648 (image ubuntu-26.04 20261207.23.1) starts with no Ubuntu package source at all:
#    `apt-get update` reads nothing and Playwright's font packages are "Unable to locate" (#1414). When the archive
#    does not offer a package Playwright installs, this writes a deb822 source for the image's own release (the Azure
#    mirror and the security archive GitHub's images use) and updates again. On a healthy runner it changes nothing.
#
# It prints the apt sources it found, so a failing run shows what the agent left behind.
set -euo pipefail

PROBE_PACKAGE=fonts-unifont # one of the packages `playwright install --with-deps chromium` asks for
SOURCES_FILE=/etc/apt/sources.list.d/vereino-ubuntu.sources
KEYRING=/usr/share/keyrings/ubuntu-archive-keyring.gpg

sudo rm -f /etc/apt/sources.list.d/microsoft-prod.*

echo "::group::apt sources on this runner"
ls -la /etc/apt/sources.list /etc/apt/sources.list.d/ 2>&1 || true
for f in /etc/apt/sources.list /etc/apt/sources.list.d/* /etc/apt/apt-mirrors.txt; do
  if [ -f "$f" ]; then echo "--- $f"; grep -vE '^\s*(#|$)' "$f" || true; fi
done
echo "::endgroup::"

offers_probe() {
  sudo apt-get update -q || return 1
  local policy
  policy=$(apt-cache policy "$PROBE_PACKAGE") # not piped into `grep -q`: under pipefail its early exit fails the pipe
  grep -qE 'Candidate: [^(]' <<<"$policy"
}

if offers_probe; then
  echo "apt offers $PROBE_PACKAGE; sources unchanged"
  exit 0
fi

# shellcheck disable=SC1091 # present on every Ubuntu image
. /etc/os-release
codename=${VERSION_CODENAME:-${UBUNTU_CODENAME:-}}
if [ -z "$codename" ]; then
  echo "::error::no Ubuntu release codename in /etc/os-release; cannot restore the apt sources (#1414)"
  exit 1
fi
signed_by=""
if [ -f "$KEYRING" ]; then signed_by="Signed-By: $KEYRING"; fi # else apt falls back to /etc/apt/trusted.gpg.d
echo "::warning::apt offers no $PROBE_PACKAGE: restoring the Ubuntu $codename sources in $SOURCES_FILE (#1414)"
sudo tee "$SOURCES_FILE" >/dev/null <<EOF
Types: deb
URIs: http://azure.archive.ubuntu.com/ubuntu/
Suites: $codename $codename-updates $codename-backports
Components: main restricted universe multiverse
$signed_by

Types: deb
URIs: http://security.ubuntu.com/ubuntu/
Suites: $codename-security
Components: main restricted universe multiverse
$signed_by
EOF

if offers_probe; then
  echo "apt offers $PROBE_PACKAGE after restoring the sources"
else
  echo "::error::apt still offers no $PROBE_PACKAGE after restoring the Ubuntu $codename sources (#1414)"
  exit 1
fi
