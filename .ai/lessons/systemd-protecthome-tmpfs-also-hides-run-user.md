---
title: "systemd ProtectHome=tmpfs also hides /run/user: bind the service user's runtime directory back"
modules: ["platform"]
areas: ["debugging", "architecture"]
topics: ["systemd", "ci-runners", "self-hosted", "rootless-docker"]
---

# systemd ProtectHome=tmpfs also hides /run/user: bind the service user's runtime directory back

**Context**: #1336, fifth failure. The self-hosted runner slot unit (`scripts/ci-runner-setup.sh`) set
`ProtectHome=tmpfs` and `BindPaths=$home`. The runner user's rootless Docker ran and its socket existed on the host
(`/run/user/999/docker.sock`), yet every job failed with `dial unix /run/user/999/docker.sock: no such file or
directory` and Testcontainers' `Could not find a working container runtime strategy`.

**Problem**: `ProtectHome=` covers three directories, `/home`, `/root` and `/run/user`, not just the homes. Binding the
home back leaves `XDG_RUNTIME_DIR` empty inside the unit, and with it every per-user socket (rootless Docker, D-Bus,
`systemctl --user`). Unit tests that render the unit cannot see it, and a check from the host (`ls` as root or as the
user) shows the socket because it runs outside the unit's mount namespace.

**Rule**: A unit with `ProtectHome=tmpfs` (or `yes`/`read-only`) that needs its user's runtime directory binds exactly
that one back (`BindPaths=/run/user/<uid>`), never `/run/user` as a whole, and orders itself after `user@<uid>.service`
so the directory exists. Check what a running unit sees from inside its namespace:
`sudo nsenter -t "$(systemctl show -p MainPID --value <unit>)" -m ls -l /run/user/<uid>/docker.sock`.
`ci-runners:check` requires the bind in the setup script; `ci-runner-setup.sh status` runs the nsenter check per slot.

**Applies to**: `scripts/ci-runner-setup.sh` (runner unit, `audit_runtime_dir`, `audit_slot_sockets`),
`scripts/check-ci-runners.mjs`, any future hardened systemd unit the repository writes (VPS scripts, alert jobs).
