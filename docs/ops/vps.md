# Hosts of Vereino's own (cyber_Folks VPS)

Spec [`2026-11-29-vereino-own-vps.md`](../../.ai/specs/2026-11-29-vereino-own-vps.md) (D-047), phase 3 (#955). Two
virtual servers at cyber_Folks, one per environment, each running the whole stack with Docker Compose
([`deploy/vps/`](../../deploy/vps/README.md)). CI builds every release once, pushes it to GHCR and deploys it over
Tailscale; nothing on a host is changed by hand except the secrets files and the steps of this page.

| | staging | production |
|---|---|---|
| Plan (Q-H01) | vroot_RUN! (2 vCPU, 4 GB, 60 GB NVMe) | ≥ 8 GB (vroot_JUMP! if confirmed, else vadmin_JUMP!), bought only after Q-H08 (phase 6) |
| Deploy strategy (Q-H03) | `restart` (about a minute down) | `overlap` (no downtime) |
| Deployed by | every green `main` commit (`deploy.yml` → `deploy-staging`) | a release tag after the owner's approval (`deploy-production`) |
| Hosts in phase 3 | `vps.staging.vereino.org`, `*.vps.staging.vereino.org` (Railway keeps `*.staging.vereino.org` until phase 5) | — |
| Tailscale tag | `tag:vereino-staging` | `tag:vereino-production` |

**State of the rollout:** the repository part of phase 3 landed (#955): `deploy.yml`, `host-setup.sh`, this page,
[`github-settings.md`](github-settings.md) section 10. **Owner steps left:** O-1…O-4 below, then the
[exit gate](#exit-gate-of-phase-3). Backups and monitoring on the host are phase 4 (`backups.md`, `monitoring.md`). Production follows
[Production host (phase 6)](#production-host-phase-6).

## How a release reaches a host

```text
merge to main ─> CI green ─> deploy.yml image: build app (runner stage), vault, backup once; push to
                 ghcr.io/wladku/vereino-*:sha-<commit>; attest each (build provenance signed by deploy.yml)
              └> deploy-staging: tailnet ─ ssh deploy@staging "deploy <digest>" ─> vereino-deploy
                 └> commit status vereino/deploy-staging = <digest>
release tag vX.Y.Z (owner only) ─> deploy-production: owner approves ─> wait for vereino/deploy-staging on the tag's commit
                 ─> same digest ─ ssh deploy@production "deploy <digest>"
recovery (owner): deploy-production on the tag with allow_older ─> restage-staging: ssh deploy@staging
                 "deploy <sha-<commit> digest> --allow-older" ─> vereino/deploy-staging ─> deploy-production as above
```

- `vereino-deploy` (on the host, root) verifies the build attestation of the app, Vault and backup digests (signed by
  `deploy.yml`, built from `refs/heads/main` on a GitHub-hosted runner; an image of any other branch or tag is refused,
  #1058), refuses a release older than the serving one when called from CI, pulls, extracts the release's
  `deploy/vps`, migrates, starts the new slot, waits for `/api/healthz`, switches Caddy and records
  `current`/`previous`. Any failure leaves the previous release serving and the job red. Its one-line JSON results are listed in `BACKWARD_COMPATIBILITY.md` §7.
- The image is the public shape (no Enterprise overlay). A host that needs the overlay waits for a build that adds
  `build-args: ENTERPRISE_REF=<commit sha>` and `build-contexts: enterprise-source=<folder>` with the private package
  fetched by the workflow (no secret enters the Docker build, which Railway also builds; `docs/ops/deploy.md` "Building
  an Enterprise image").
- `org.opencontainers.image.created` is the commit's time (UTC), so the downgrade check follows the order of `main`,
  also when an older commit is built again.

## Owner actions of phase 3

### O-1 Check plans and prices

- [ ] On cyberfolks.pl: the price with VAT, vCPU/RAM/disk of vroot_RUN! and vroot_JUMP!, the data centre; record them in
  the run log of the purchase.

### O-2 Buy the staging VPS

- [ ] Buy vroot_RUN! with the newest **Debian stable** image (Ubuntu 24.04 LTS only if Debian is not offered; A-H06).
- [ ] Add the maintainers' SSH public keys in the order form (root access for the first run of `host-setup.sh` only).
- [ ] Note the public IPv4 (and IPv6) address in the password managers (entry `vereino-staging vps`).

### O-3 DNS

At cyber_Folks DNS for `vereino.org`, TTL 300:

- [ ] `vps.staging` A (and AAAA) → the staging VPS.
- [ ] `*.vps.staging` A (and AAAA) → the staging VPS.

Check: `dig +short vps.staging.vereino.org` and `dig +short nowy.vps.staging.vereino.org` print the address.

### O-4 GitHub, GHCR and Tailscale

Tailscale (Q-H02 (a)), in the admin console of the team's tailnet:

- [ ] Access controls — add the tags and one rule (merge into the existing policy):
  ```json
  {
    "tagOwners": {
      "tag:vereino-staging": ["autogroup:admin"],
      "tag:vereino-production": ["autogroup:admin"],
      "tag:vereino-deployer": ["autogroup:admin"]
    },
    "grants": [
      { "src": ["autogroup:admin", "tag:vereino-deployer"], "dst": ["tag:vereino-staging", "tag:vereino-production"], "ip": ["tcp:22"] }
    ]
  }
  ```
  Maintainers are admins of the tailnet; a person who should not reach the hosts is not.
- [ ] Keys → **auth key for the host**: one-off, pre-approved, tag `tag:vereino-staging`, not ephemeral. It goes into
  `/etc/vereino/tailscale.authkey` (Host setup step 4) and is deleted there after use.
- [ ] Keys → **auth key for CI**: reusable, **ephemeral**, pre-approved, tag `tag:vereino-deployer`, 90 days. It becomes the
  environment secret `TAILSCALE_AUTHKEY`; renew it before it expires (calendar entry).
- [ ] Machines → the staging host → *Disable key expiry*, so it never drops off the tailnet.

GHCR and GitHub: [`github-settings.md`](github-settings.md) section 10 (the `v*` tag ruleset, environments, reviewers,
secrets, the variable `VPS_DEPLOY_ENABLED`, package visibility, the host's read-only token).

## Host setup

Run once per host, and again after every change to `deploy/vps/host-setup.sh` (it changes only what differs). All
values marked *secret* go straight into both password managers and nowhere else.

1. **CI deploy key** (on a maintainer's machine; the private half is a *secret*):
   ```sh
   ssh-keygen -t ed25519 -N '' -C vereino-ci-staging -f vereino-ci-staging
   ```
   `vereino-ci-staging.pub` goes to the host (step 3); the private file becomes the environment secret `VPS_SSH_KEY`
   of `staging` ([`github-settings.md`](github-settings.md) section 10). Delete both files from the machine afterwards.
2. **Copy the stack** from a checkout of `main` (later: of the serving release) and sign in as root:
   ```sh
   scp -r deploy/vps root@<public address>:/root/vereino-vps
   ssh root@<public address>
   ```
3. **Settings and keys** on the host:
   ```sh
   install -d -m 0755 /etc/vereino /etc/vereino/ssh /etc/vereino/ssh/maintainers
   cat > /etc/vereino/host.conf <<'EOF'
   environment=staging
   hostname=vereino-staging
   ghcr_user=<GitHub login that owns the read-only token>
   EOF
   # one file per maintainer, named after the login the account gets (lower case):
   nano /etc/vereino/ssh/maintainers/<login>.pub
   nano /etc/vereino/ssh/deploy.pub            # the content of vereino-ci-staging.pub
   ```
   `host.conf` also takes `strategy=` (default `restart` on staging, `overlap` on production), `swap_size=` (default
   `2G`) and `warm_paths=` (default `/login`; add one `/p/<slug>` once a club exists).
4. **Tokens** (each a *secret*; `umask 077` keeps them root-only):
   ```sh
   umask 077
   nano /etc/vereino/ghcr.token                # the host's read-only GHCR token (github-settings.md section 10)
   nano /etc/vereino/tailscale.authkey         # the one-off host auth key of O-4
   ```
5. **Run it** — from the provider's console, or keep this SSH session open: the run closes SSH to the internet.
   ```sh
   sh /root/vereino-vps/host-setup.sh
   ```
   It ends with its checks. It stops before hardening sshd when no maintainer key exists, and does not apply the
   firewall while the host is not on the tailnet.
6. **Second terminal, over the tailnet:** `ssh <login>@vereino-staging` and `sudo -n true` must work. Only then close
   the root session. From now on root cannot sign in and SSH answers only on the tailnet.
7. **Known hosts line for CI:** `ssh-keyscan -t ed25519 vereino-staging` over the tailnet; its output line becomes the
   environment secret `VPS_SSH_KNOWN_HOSTS`, and `vereino-staging` (the tailnet name) the secret `VPS_SSH_HOST`.
8. **Secrets files** (next section), then **Vault** ([`key-store.md`](key-store.md) → *On a host of Vereino's own*).

What the script does, in order: packages and time sync (`systemd-timesyncd`), journald capped at 1 GB and 30 days,
a 2 GB swap file (`vm.swappiness=10`), unattended security updates without automatic reboot and without Docker, Docker
Engine from Docker's apt repository (key fingerprint checked, packages held) with the `local` log driver
(20 MB × 5 per container), the GitHub CLI (attestations), Tailscale, the accounts, sudo rules, `vereino-deploy` and
`/etc/vereino/deploy.conf`, the modes of the secrets files, the GHCR login, the systemd units (the nightly backup timer
only once `backup.env` is filled; the host-check timer is enabled by hand, [`monitoring.md`](monitoring.md) →
*Owner checklist*), sshd, the firewall.

| On the host | What |
|---|---|
| Maintainers | one account per `/etc/vereino/ssh/maintainers/<login>.pub`, keys only, no password, passwordless `sudo` (group `vereino-maint`), so root-equivalent (also through Docker) |
| `deploy` | CI only: `restrict,command="sudo /usr/local/sbin/vereino-deploy --from-ci"`; no interactive shell (forced command), no forwarding, no PTY, not in `docker`; its home and key file belong to root |
| sshd | `/etc/ssh/sshd_config.d/10-vereino.conf`: `PermitRootLogin no`, `PasswordAuthentication no`, `KbdInteractiveAuthentication no`, `AuthenticationMethods publickey`, `AllowGroups vereino-ssh`, no forwarding |
| Firewall | `vereino-firewall.service` loads `/etc/vereino/firewall.nft`, table `inet vereino_filter`: inbound 80 and 443, ICMP, DHCP replies, SSH (22) only on `tailscale0`; everything else dropped. Docker's published ports (Caddy only, BR-H4) bypass it by design |
| Files | `/etc/vereino` (settings, secrets 0600), `/var/lib/vereino` (deploy state, 0700), `/opt/vereino/releases/<digest>` (extracted stacks, last three) |

## Secrets

One file per consumer in `/etc/vereino/` (root, 0600, DD-H14), each from its template in `deploy/vps/env/`. Generate
random values with `openssl rand -hex 32`; never paste a value into a chat, an issue or a command line.

| File | Read by | Holds |
|---|---|---|
| `app.env` | app slots, worker, migrate | the app's variables (`deploy.md` → *Variables*), `VEREINO_TLS_ASK_SECRET`, `VAULT_TOKEN` after the Vault cutover |
| `postgres.env` | PostgreSQL | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` (the same password as in `DATABASE_URL` of `app.env`) |
| `redis.env` | Redis | `REDIS_PASSWORD` (the same as in `REDIS_URL`) |
| `caddy.env` | Caddy | `VEREINO_ACME_EMAIL`, `VEREINO_TLS_ASK_SECRET` (the same as in `app.env`), `VEREINO_CADDY_ISSUER_OVERRIDE=` (empty) |
| `vault.env` | Vault | `VAULT_UNSEAL_KEY_1=`, `VAULT_UNSEAL_KEY_2=` — **always empty**: the unseal shares never go onto the host; the owner enters them after every start (DD-H19, [`key-store.md`](key-store.md) → *Unseal after a start*) |
| `backup.env` | nightly backup | phase 4; while empty the backup timer stays off |
| `host-check.env` | host check | optional: `VEREINO_OPS_HOST_HEARTBEAT_URL` ([`monitoring.md`](monitoring.md)) |
| `ghcr.token` | Docker, `gh` | the read-only GHCR token |

On staging (phase 3) set `APP_URL=https://vps.staging.vereino.org`, `NEXT_PUBLIC_APP_URL` the same, and
`VEREINO_CLUB_DOMAIN=vps.staging.vereino.org`. After editing a file run `sudo sh host-setup.sh` again (it fixes the
modes); a changed `app.env` takes effect with the next deploy.

## First deploy

1. Owner: set the repository variable `VPS_DEPLOY_ENABLED=true` ([`github-settings.md`](github-settings.md) section 10).
2. The next merge to `main` builds a release and deploys it. To deploy at once instead, take the digest from the
   summary of the latest `Deploy` run's `image` job and run on the host `sudo vereino-deploy deploy sha256:<digest>`.
3. The first deploy starts PostgreSQL, Redis, Vault and Caddy, migrates the empty database and starts the app. Then the
   one-time steps of [`deploy.md`](deploy.md) → *First deploy of a new environment*, in the app container instead of a
   Railway shell. The `OM_INIT_*` variables go into a root-only file that is deleted right after:
   ```sh
   sudo vereino-deploy status                          # "slot":"app-blue" or "app-green"
   sudo install -m 0600 /dev/null /root/om-init.env && sudo nano /root/om-init.env
   sudo docker exec -it --env-file /root/om-init.env vereino-app-blue-1 yarn initialize --no-examples
   sudo shred -u /root/om-init.env
   ```
   Clubs: `sudo docker exec -it vereino-app-blue-1 yarn mercato club_core create-club …` ([`clubs.md`](clubs.md)).
4. Check: `https://vps.staging.vereino.org/api/healthz` answers 200, `/login` shows the sign-in page, and a club host
   gets its certificate on the first visit (Caddy asks the TLS gate; an unknown label gets none).

## Deploy, status, logs

- **Every deploy is CI's.** A run's log shows each step of `vereino-deploy` and ends with its JSON line; the job
  summary repeats it. A red `deploy-staging` sets the commit status `vereino/deploy-staging` to failure, which blocks
  the production deploy of that commit.
- **On the host:** `sudo vereino-deploy status` → `{"current":…,"previous":…,"slot":…,"healthy":true}`. Logs:
  `sudo docker logs --tail 200 vereino-app-blue-1` (or `-green-`), `vereino-worker-1`, `vereino-caddy-1`,
  `vereino-vault-1`; the host's own in `journalctl` (30 days).
- **A deploy by hand** (maintainer, e.g. after a failed CI run): `sudo vereino-deploy deploy sha256:<digest>`; an older
  digest needs `--allow-older` and is a rollback in all but name — prefer `rollback`.
- **Production:** cut the release (`github-settings.md` section 7): after the release pull request merges, the owner
  creates the release `vX.Y.Z` on its merge commit (release-please creates no tag, and the tag ruleset lets only the
  owner create one, #1057). The tag push starts `deploy-production`; the owner approves it in the release window (*Actions → the run → Review deployments*). It waits up
  to 75 minutes for the tag's commit to be deployed to staging and refuses a digest staging did not run.
- **A release commit without a staging status** (#967): `CI` on `main` is never cancelled and runs every commit in a
  group of its own, so every green commit gets its `sha-<commit>` image. Its staging deploy can still be lost: a newer
  commit replaces its waiting `deploy-staging` job (GitHub keeps one pending job per group), or the newer image
  deploys first and the host refuses the release commit as older (`failure`, and a rerun fails the same way).
  `deploy-production` then fails or times out. Recovery, by the owner only: *Actions → Deploy → Run workflow*, branch
  **the tag** `vX.Y.Z`, `action=deploy-production`, tick `allow_older`. The job `restage-staging` checks that the tag
  is a release tag on `main` and that the owner started the run, deploys the tag commit's own `sha-<commit>` digest to
  staging with `--allow-older` and records `vereino/deploy-staging` on that commit; only after it succeeds does
  `deploy-production` run, unchanged (owner approval, same digest). The `staging` environment must allow tags `v*`
  ([`github-settings.md`](github-settings.md) section 10). Staging serves the older release until the next
  commit on `main` deploys. A staging host accepts `--allow-older` from CI; a production host refuses it from CI, so
  a production downgrade stays `rollback`. A tag commit with no image (its `CI` failed) cannot be restaged: release a
  newer commit.

## Rollback

- **CI:** *Actions → Deploy → Run workflow*, branch `main`, `action=rollback`, `target=staging|production`
  (production asks for the owner's approval). It runs `vereino-deploy rollback`: `previous` starts in the idle slot
  without migrating and without the role-ACL sync (DD-H13), then `current` and `previous` swap.
- **On the host:** `sudo vereino-deploy rollback`.
- A second rollback goes back to the release just rolled away from. Record each rollback in the release notes
  ([`deploy.md`](deploy.md) → *Rollback*).

## Rebuild (host lost)

Journey J-H04 of the spec; the backups that make it possible arrive in phase 4 ([`backups.md`](backups.md)).

1. Order a new VPS (same plan), run [Host setup](#host-setup) with a new host auth key; restore the secrets files from
   the password managers.
2. Restore the newest dump, the Vault snapshot of the same night, the files archive and the Caddy archive (phase 4).
3. `sudo vereino-deploy deploy sha256:<the digest that served>` (the newest `vereino/deploy-staging` status, or the
   last green `deploy-production` run).
4. Move the A/AAAA records (TTL 300) to the new address; replace `VPS_SSH_KNOWN_HOSTS` with the new host key. Remove
   the lost machine from the tailnet.

## Access

- **Add a maintainer:** put `<login>.pub` into `/etc/vereino/ssh/maintainers/` and run `sudo sh host-setup.sh`; make
  them an admin of the tailnet.
- **Remove a maintainer:** delete the file and run the script: the account leaves `vereino-ssh` and `vereino-maint`
  (it can no longer sign in or use sudo; the home stays for the record). Remove them from the tailnet, and rotate every
  secret they could read (all of them: a maintainer is root).
- **Rotate the CI deploy key:** a new key pair (Host setup step 1), the new `.pub` into `deploy.pub`, run the script,
  then replace `VPS_SSH_KEY`. Do it at once if the key may have leaked; a leaked key can still only deploy attested,
  newer releases of our own or roll back.
- **Rotate the GHCR token:** new token into `/etc/vereino/ghcr.token`, run the script (it logs Docker in again).
- **Docker and kernel updates** are not automatic (DD-H18): once a month in the release window, and at once for a
  security advisory of Docker, containerd or runc: `sudo apt-mark unhold docker-ce docker-ce-cli containerd.io
  docker-buildx-plugin docker-compose-plugin && sudo apt-get update && sudo apt-get install --only-upgrade <the same>`,
  then `sudo sh host-setup.sh` (holds them again) and, when `/var/run/reboot-required` exists, `sudo reboot`.

## Checks

On the host: `sudo sh host-setup.sh --check` — sshd (`passwordauthentication no`, `permitrootlogin no`,
`kbdinteractiveauthentication no`), the firewall table, the tailnet, Docker's log driver and holds, time sync, swap,
updates without reboot, the forced command; then it prints the nftables table and the listening sockets. By hand:

```sh
sudo sshd -T | grep -E '^(passwordauthentication|permitrootlogin) '   # both "no"
sudo nft list ruleset                                                  # vereino_filter as above, Docker's and Tailscale's own tables
```

The attestation pin (#1058): on the host, the serving release verifies only from `main`, and the same digest is
refused for any other ref (`vps-smoke` checks the deploy script's refusals with a stub `gh`):

```sh
d=$(sudo vereino-deploy status | sed 's/.*"current":"\([^"]*\)".*/\1/')
export GH_TOKEN=$(sudo cat /etc/vereino/ghcr.token)
gh attestation verify oci://ghcr.io/wladku/vereino-app@$d --owner wladku \
  --signer-workflow wladku/Vereino/.github/workflows/deploy.yml --source-ref refs/heads/main --deny-self-hosted-runners   # passes
gh attestation verify oci://ghcr.io/wladku/vereino-app@$d --owner wladku \
  --signer-workflow wladku/Vereino/.github/workflows/deploy.yml --source-ref refs/heads/feature                          # fails
```

From a machine **outside the tailnet**: `nmap -Pn -p- <public IPv4>` (and the IPv6 address) shows only `80/tcp` and
`443/tcp` open; `ssh root@<public address>` times out. Inside the tailnet `ssh <login>@vereino-staging` works.

## Exit gate of phase 3

Record each item with its date in a run log (`.ai/runs/`):

- [ ] Two consecutive `main` commits deployed to the staging VPS by CI (two green `deploy-staging` runs; `sudo
  vereino-deploy status` shows the second digest as `current`, the first as `previous`).
- [ ] One deliberately failing deploy leaves the previous release serving: on the host set `health_timeout=1` in
  `/etc/vereino/deploy.conf`, run `sudo vereino-deploy deploy <current digest>`, see `{"status":"failed","step":"health",…}`
  and `https://vps.staging.vereino.org/api/healthz` answering 200 again from the same digest (under `restart` the old
  slot is stopped first and started again after the failure, so expect up to a minute of 502; under `overlap` it never
  stops); then `sudo sh host-setup.sh` (rewrites `deploy.conf`).
- [ ] [Checks](#checks) pass, including the external port scan.
- [ ] Vault set up, `vault.env` without shares, and sealed after `sudo docker restart vereino-vault-1` until the owner
  unseals it by hand ([`key-store.md`](key-store.md) → *Unseal after a start*); while it is sealed the next
  `sudo vereino-deploy host-check` logs `vereino.ops.host.vault.sealed` and pings `/fail` (#1089).
- [ ] DRILL-H02, the proxy depth behind Caddy: [`deploy.md`](deploy.md) → *Rate limits* steps 1–5 against
  `vps.staging.vereino.org`; `RATE_LIMIT_TRUST_PROXY_DEPTH` in `app.env` (expected `1`).

## Production host (phase 6)

VPS spec phase 6 (#1038): production runs on its own VPS, deployed only by approved release tags, restore drilled,
**before the first real club data**. Every step below is an owner or maintainer action; agents prepare, never run
them. Order matters: each step needs the one above it.

1. **O-9 — the processor record** (owner; gates the purchase, Q-H08): cyber_Folks confirms the data centre in Poland,
   the owner concludes the processing agreement (umowa powierzenia) and records the certifications held for the
   service. The owner fills the three _(O-9: …)_ placeholders of row P-1 in
   [`docs/compliance/processors.md`](../compliance/processors.md) and closes open item P-1c. A refusal stops here and
   costs nothing.
2. **Phase 5 exit gate** passed (#1037): staging serves the testers from its VPS and the Railway project is deleted.
3. **O-10 — buy the production VPS** (Q-H01: ≥ 8 GB, vroot_JUMP! if confirmed, else vadmin_JUMP!; `overlap` needs it).
4. **Host setup** as [above](#host-setup), with the production values: its own CI deploy key
   (`-C vereino-ci-production`), `host.conf` with `environment=production` and `hostname=vereino-production` (the
   strategy defaults to `overlap`), its own host auth key tagged `tag:vereino-production`, its own GHCR token
   (`vereino-production-vps`). The secrets files get **new values**, none copied from staging
   ([`deploy.md`](deploy.md) → *Lock down production*, L-4); `APP_URL=https://app.vereino.org`,
   `NEXT_PUBLIC_APP_URL` the same, `VEREINO_CLUB_DOMAIN=vereino.org`. Then Vault ([`key-store.md`](key-store.md) →
   *On a host of Vereino's own*) and the backups ([`backups.md`](backups.md) → *Owner setup*), with production's own
   bucket key.
5. **GitHub environment `production`** ([`github-settings.md`](github-settings.md) section 10): owner as required
   reviewer, tag `v*` and branch `main`, the four secrets with the production host's values, `VPS_URL`.
6. **O-11 — DNS** (TTL 300): `app.vereino.org`, `vereino.org` and `*.vereino.org` → the production VPS.
7. **O-12 — the first production deploy:** cut a release (`github-settings.md` section 7) of a commit staging served;
   the owner approves `deploy-production` in the release window. Then the one-time steps of [`deploy.md`](deploy.md) →
   *First deploy of a new environment* in the app container, as in [First deploy](#first-deploy) step 3. Check
   `https://app.vereino.org/api/healthz`, `node scripts/smoke.mjs https://app.vereino.org` with the smoke account,
   and DRILL-H02 against production ([`deploy.md`](deploy.md) → *Rate limits*).
8. **DRILL-H01 on production backups:** after the first nightly backup (the maintainers' demo club is enough data),
   rebuild onto a scratch VPS ([`backups.md`](backups.md) → *Rebuilding a lost host*, without step 6: the DNS stays on
   production), record the drill with its RTO in `docs/ops/restore-drills.md`, then delete the scratch VPS and remove
   it from the tailnet.
9. **Lock-down pass:** [`deploy.md`](deploy.md) → *Lock down production*, every item, recorded in
   `.ai/runs/YYYY-MM-DD-production-lock-down.md`.

### Exit gate of phase 6

Record steps 3–9 with their dates in one run log (`.ai/runs/YYYY-MM-DD-production-host.md`): plan bought, release tag
and digest deployed, who approved it, smoke result, DRILL-H01 measured RTO, lock-down pass. No secret, address with a
password or token in it. Then tick AC-H10 (with the phase 5 half) and the phase 6 gate of the spec:

- [ ] `processors.md` row P-1 holds the data centre, the processing agreement and the certifications (no _(O-9: …)_
  placeholder left; P-1c closed).
- [ ] A release deployed to production after the owner's approval; `sudo vereino-deploy status` shows it `current`.
- [ ] DRILL-H01 on production backups passed, RTO ≤ 4 hours recorded.
- [ ] The lock-down pass recorded, every item passing.
