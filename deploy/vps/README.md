# deploy/vps — the stack of a host of Vereino's own

Spec: `.ai/specs/2026-11-29-vereino-own-vps.md` (D-047). This directory is copied into the app image
(`/app/deploy/vps`, DD-H02), so every release carries the stack it runs with. A host never checks out the repository.

| Path | What it is |
|---|---|
| `compose.yml` | The Compose project: `caddy`, `app-blue`, `app-green`, `worker`, `postgres`, `redis`, `vault`, and the one-shot `migrate` and `backup` (profile `jobs`). Rules checked by `yarn vps-compose:check` (in `yarn verify`). |
| `Caddyfile` | HTTPS with on-demand certificates gated by the app's TLS gate (`GET /api/club_core/tls-ask`, DD-H04); traffic goes to the slot named in `<state>/caddy/upstreams.caddy`. |
| `bin/vereino-deploy` | `deploy <digest>`, `rollback`, `status`, `backup`, `host-check`, and CI's forced SSH command `--from-ci` (DD-H11–DD-H13; `deploy <digest> --allow-older` from CI only on a staging host, #967). POSIX sh; one JSON line on stdout. Installed as `/usr/local/sbin/vereino-deploy`. |
| `host-setup.sh` | Makes a fresh Debian VPS a host and keeps it so (idempotent): accounts and keys, sshd, firewall, updates, time, swap, Docker, Tailscale, `vereino-deploy`, the `deploy` user's forced command; `--check` only checks. Runbook: `docs/ops/vps.md`. |
| `systemd/` | `vereino-firewall.service` (loads the host firewall); `vereino-backup.service` and `.timer` (02:30 UTC, DD-H15: dump, Vault snapshot, uploaded files) and `vereino-host-check.service` and `.timer` (every 5 minutes, DD-H16: `scripts/vps-host-check.mjs`). Runbooks: `docs/ops/backups.md`, `docs/ops/monitoring.md`. |
| `env/*.env.example` | One file per secrets file of DD-H14 (`/etc/vereino/<consumer>.env`, root, 0600; `host-check.env` is optional), and `deploy.conf.example` for the script's settings. Never commit a filled copy. |

How it is proven: `scripts/vps-smoke.sh` (CI job `vps-smoke`) runs `vereino-deploy` the way CI will call it on a host,
against a throwaway registry, with Caddy's internal issuer: a refused unattested digest, HTTPS for a club and the
instance host, a closed TLS gate, closed database ports, an `overlap` deploy without a failed request, a refused
downgrade, a failed migration that leaves the old release serving, and a rollback without migration.

Releases are built, attested and deployed by `.github/workflows/deploy.yml` (spec phase 3, #955); CI calls a host
through `scripts/vps-deploy-ssh.sh`. The CI job `ops-lint` runs shellcheck on `host-setup.sh` and `bin/vereino-deploy`.
Not here yet (spec phase 4): the host check and the backup of the files and Caddy's certificates.
