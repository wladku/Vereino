# Key store (HashiCorp Vault)

Issue #740 (E25-S06), spec [`2026-11-26-vereino-key-store-and-key-inventory.md`](../../.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md).
Owner decision 2026-11-26: HashiCorp Vault as a service in the same Railway project (EU West), read through the
platform's Vault adapter; no new sub-processor. Every key and secret of the instance, with owner and rotation period,
is in [`key-inventory.md`](../compliance/key-inventory.md).

| | |
|---|---|
| What | one Vault node (`docker/vault/Dockerfile`, Vault 2.2 pinned by digest), Raft storage on a Railway volume |
| Holds | one data-encryption key (DEK) per tenant at `secret/data/tenant_key_<tenantId>` (KV v2, field `key`) |
| Reached by | app, worker and scheduler on the private network (`http://<vault private domain>:8200`), token policy `vereino-app` |
| Unseal | on Railway: automatic after every restart from two of three Shamir shares (DD-K09); on a host of Vereino's own: **by hand after every start**, the shares never on the host (VPS spec DD-H19, owner decision 2026-12-02, #1063) |
| State of the rollout | **code of phases 2 and 3 landed** (#740): the fail-closed write guard (DD-K12), the `encryption-keys` commands, `delete-club` step 5, the Vault snapshot in the backup job, restored and decrypted by the automated backup drill `yarn test:backup` (#924); the integration tests run the app in `vault` mode against a Vault container. **Owner step left:** stand up Vault on staging and production (*Setup* below, phase 1 exit gate), then the cutover (*Cutover* below). No environment runs `VEREINO_KEY_STORE=vault` before its cutover |

## Files

| File | Purpose |
|---|---|
| `docker/vault/Dockerfile` | the service image: the official Vault image, `vault.hcl`, the entry script, the policies in `/vault/policies/` |
| `docker/vault/vault.hcl` | Raft storage at `/vault/data/raft`, listener on `[::]:8200` without TLS (private network only, see *Security* below), mlock off |
| `docker/vault/vereino-vault-entry.sh` | starts the server, waits for it, unseals it from `VAULT_UNSEAL_KEY_1` and `VAULT_UNSEAL_KEY_2` through the HTTP API (shares on stdin, never on a command line or in a log), then waits on the server |
| `docker/vault/policies/vereino-app.hcl` | app, worker, scheduler: `create`, `read` on `secret/data/tenant_key_*`; no update, no delete (BR-K2); `read` on `secret/data/web_push_vapid`, the VAPID pair of push ([`web-push.md`](web-push.md), #1123) |
| `docker/vault/policies/vereino-snapshot.hcl` | backup job: `read` on `sys/storage/raft/snapshot` |
| `docker/vault/policies/vereino-key-admin.hcl` | operator token (password manager only): import, inspect and delete tenant keys; create and rotate the VAPID pair (`web_push vapid init`) |

The entry script prints one line per start, which the log filters of [`monitoring.md`](monitoring.md) match:
`[vereino-vault] Vault is unsealed`, `… is not initialised …`, `… no unseal shares set: Vault stays sealed until it is
unsealed by hand …` (the normal start on a host of Vereino's own), `… only one of VAULT_UNSEAL_KEY_1 and
VAULT_UNSEAL_KEY_2 is set …`, `… unsealing failed …`, `… did not answer within 60 s …`, `… the Vault server exited
during start`.

## Setup of an environment (once; staging first, then production)

Two people take part: the owner and the second person who holds the backup `age` key ([`backups.md`](backups.md)).
Every value marked *secret* below goes straight into both password managers and nowhere else (no chat, no issue, no
terminal history: run the commands in the service shell, which keeps no history after the session).

1. **Service.** In the Railway project add a service from this repository: *Settings → Source → Root Directory*
   `docker/vault` (API: `serviceInstanceUpdate` with `{"rootDirectory":"docker/vault"}`); leave *Dockerfile path*
   empty and set no `RAILWAY_DOCKERFILE_PATH` variable; *Watch paths* `/docker/vault/**`, so a commit elsewhere does
   not restart the key store. Railway then uploads only that directory and builds its `Dockerfile` (the image copies
   its files relative to it). A *Dockerfile path* of `docker/vault/Dockerfile` alone does **not** work on this
   project: Railway built the app's root `Dockerfile` four times (#1326); see [`deploy.md`](deploy.md#railway-service-settings).
   Check the build log (`railway logs --build`): it pulls `hashicorp/vault`, never `node:24-alpine`.
   *Settings → Networking*: **no public domain** (private network only); *Deploy → Restart policy*: always. Add a volume mounted at `/vault/data` (1 GB is plenty). Variable
   `VAULT_API_ADDR=http://${{RAILWAY_PRIVATE_DOMAIN}}:8200`. Railway **volume backups of this volume stay off**
   (DD-K10): the nightly Vault snapshot is the backup, and a volume backup would keep deleted keys longer than 30 days.
   Name the service `vault`, so its private domain is `vault.railway.internal`.
2. **Deploy.** The log shows `[vereino-vault] Vault is not initialised: run the setup in docs/ops/key-store.md`.
3. **Initialise.** Open a shell on the service (`railway ssh --service vault`) and run
   `vault operator init -key-shares=3 -key-threshold=2`. It prints three unseal shares and the initial root token
   (*secret*). Store share 1, share 2, share 3 and the root token in both password managers, each as its own entry
   named with the environment (`vereino-production vault unseal share 1`, …).
4. **Unseal once by hand** in the same shell: `vault operator unseal` twice (it asks for a share; paste share 1, then
   share 2). Then, with `export VAULT_TOKEN=` followed by the root token:
   ```sh
   vault secrets enable -path=secret kv-v2
   vault audit enable file file_path=stdout
   vault policy write vereino-app /vault/policies/vereino-app.hcl
   vault policy write vereino-snapshot /vault/policies/vereino-snapshot.hcl
   vault policy write vereino-key-admin /vault/policies/vereino-key-admin.hcl
   vault auth tune -max-lease-ttl=9600h token/
   ```
   (The image carries the policy files of `docker/vault/policies/`.) The audit device writes one JSON line per
   request to the service log with every secret value HMAC'd; Railway keeps it 30 days.
5. **Tokens** (DD-K13; each *secret*):
   ```sh
   vault token create -orphan -policy=vereino-app -ttl=9600h -display-name=vereino-app
   vault token create -orphan -policy=vereino-snapshot -ttl=9600h -display-name=vereino-snapshot
   vault token create -orphan -policy=vereino-key-admin -ttl=9600h -display-name=vereino-key-admin
   ```
   9600 h = 400 days, non-periodic: the platform does not renew tokens, and the inventory rotates them every 12 months.
   Store the app token and the snapshot token as **sealed** Railway variables later (the app token on app, worker and
   scheduler at the cutover; the snapshot token on the backup job as `BACKUP_VAULT_TOKEN`). The key-admin token stays in the password
   managers only and is given to a single shell run when needed (`VAULT_ADMIN_TOKEN` for `delete-club`,
   `VEREINO_KEY_IMPORT_VAULT_TOKEN` for the import).
6. **Auto-unseal.** Set `VAULT_UNSEAL_KEY_1` and `VAULT_UNSEAL_KEY_2` (shares 1 and 2) on the **Vault service only**
   and seal both (*Seal* in the variable's menu). Share 3 stays in the password managers only.
7. **Revoke the root token:** `vault token revoke -self`. A root token is generated again from the shares only for an
   administrative task (*Root token for a task* below) and revoked right after.
8. **Exit check** (phase 1 exit gate): restart the service in Railway; the log shows `[vereino-vault] Vault is
   unsealed`, and `vault status` in the service shell shows `Sealed false`, `Storage Type raft`. Record the date in
   [`key-inventory.md`](../compliance/key-inventory.md) (*Environments*).

Drilled on 2026-11-26 against a local container of `docker/vault/Dockerfile` (init 3/2, auto-unseal across restarts,
wrong share leaves it sealed, the `vereino-app` token can create and read but not overwrite or delete a key, snapshot
with the snapshot token, `vault operator rotate`, root token revoked) — the staging and production runs are the
owner's (phase 1 exit gate).

### On a host of Vereino's own (Compose instead of Railway)

On a cyber_Folks host (VPS spec, DD-H14; [`vps.md`](vps.md)) Vault is the Compose service `vault` of
`deploy/vps/compose.yml`: the image `vereino-vault` of the serving release, the volume `vereino_vault` at
`/vault/data`, only on the internal network (never published), `VAULT_API_ADDR=http://vault:8200`. `vereino-deploy`
starts it with the first deploy; until it is initialised its log says so and the app runs without it. The steps above
change as follows (a maintainer on the host, over the tailnet):

1. **Service** — nothing to add; the volume needs no setting (the nightly snapshot is the backup, DD-K10, and the
   host takes no volume backups).
2. **Deploy** — `sudo docker logs vereino-vault-1` shows `[vereino-vault] Vault is not initialised …`.
3. **Initialise** — `sudo docker exec -it vereino-vault-1 vault operator init -key-shares=3 -key-threshold=2`.
4. **Unseal once by hand and configure** — `sudo docker exec -it vereino-vault-1 sh` opens the shell; then
   `vault operator unseal` twice and the commands of step 4 as above. Exit the shell afterwards (`docker exec` keeps no
   history in the container).
5. **Tokens** — the same commands in that shell. The app token goes into `/etc/vereino/app.env` as `VAULT_TOKEN`
   (with `VEREINO_KEY_STORE=vault` and `VAULT_ADDR=http://vault:8200`) at the cutover; the snapshot token into
   `/etc/vereino/backup.env` as `BACKUP_VAULT_TOKEN`.
6. **No auto-unseal** — the shares never go onto the host (DD-H19): `/etc/vereino/vault.env` keeps
   `VAULT_UNSEAL_KEY_1` and `VAULT_UNSEAL_KEY_2` **empty** (the file must exist, Compose reads it). All three shares
   stay in the password managers only; the owner holds them and enters two after every start (*Unseal after a start*
   below). If a share was ever written to `vault.env`, empty the file, rekey (*Rotation* → *Unseal shares*) and record
   it in [`key-inventory.md`](../compliance/key-inventory.md).
7. **Revoke the root token** — as above.
8. **Exit check** — `sudo docker restart vereino-vault-1`; the log shows `[vereino-vault] no unseal shares set: Vault
   stays sealed until it is unsealed by hand` and `vault status` shows `Sealed true`; the owner unseals it as
   below and `sudo docker exec vereino-vault-1 vault status` shows `Sealed false`, `Storage Type raft`. Record the date
   in [`key-inventory.md`](../compliance/key-inventory.md).

Wherever this page says `railway ssh --service vault`, use `sudo docker exec -it vereino-vault-1 sh` on the host; for
the app service (the `encryption-keys` commands), `sudo docker exec -it vereino-app-blue-1 sh` (or `-green-`, the slot
`sudo vereino-deploy status` names). "Sealed Railway variable" means the secrets file of DD-H14 named above, and a
change to one takes effect with a redeploy of the serving release
(`sudo vereino-deploy deploy "$(sudo cat /var/lib/vereino/state/current)"`), which recreates every service whose
configuration changed; a recreated Vault starts sealed.

### Unseal after a start (VPS, DD-H19)

Vault starts **sealed** after every host reboot, `docker restart` of the Vault container, crash restart, and every
deploy that recreates it (a new Vault digest, or a changed `vault.env`). While sealed, the app keeps serving the keys
it read in the last 15 minutes (*Fail-closed writes* below); after that, encrypted fields stay unreadable and saving
them answers 503 `key_store_unavailable` in every club until Vault is unsealed. So:

- **Planned restarts** (a host reboot of DD-H18, a Docker update, a production deploy whose release changes the Vault
  digest — `sudo vereino-deploy status` before and after, or the deploy log line *recreating the worker; Vault and
  Caddy only when their definition changed*) happen only while the owner is at hand to unseal within 15 minutes.
- **Unplanned restarts** (a crash, cyber_Folks restarting the VM) are found by the sealed-Vault alert (*Alert* below)
  and unsealed by the owner as soon as possible.

Procedure (the owner, as a maintainer on the host over the tailnet; two of the three shares from the password
manager):

1. `sudo docker exec vereino-vault-1 vault status` — `Initialized true`, `Sealed true`. (`Initialized false` is a
   lost or empty volume: stop and follow [`backups.md`](backups.md) → restore.)
2. `sudo docker exec -it vereino-vault-1 vault operator unseal` — the CLI asks for a share without echoing it; paste
   share 1. Run it again and paste share 2. Never pass a share as an argument (it lands in the shell history and in
   `ps`) and never write it into a file on the host.
3. `sudo docker exec vereino-vault-1 vault status` shows `Sealed false`. Nothing else restarts: the app's next key read
   succeeds.
4. Check that the app reaches it: `sudo docker exec -it vereino-app-blue-1 sh` (or `-green-`, the slot
   `sudo vereino-deploy status` names), then `yarn mercato foundation encryption-keys status --all` (*Commands*
   below): Vault healthy and every tenant `stored`.
5. On production, note the start, the unseal time and the cause in the incident log ([`incident.md`](incident.md)) when
   the restart was not planned.

Alert (#1089): the host check reads Vault's seal every 5 minutes and, while Vault is initialised and sealed, logs
`vereino.ops.host.vault.sealed` and pings the host heartbeat's `/fail` ([`monitoring.md`](monitoring.md) → *Host
check*); the alert clears on the first run after the unseal. `vereino-deploy deploy` and `rollback` read it right after
the switch: a sealed Vault is logged (`Vault is SEALED: unseal it within 15 minutes …`) and their JSON line carries
`"vault":"sealed"` (otherwise `unsealed`, `uninitialized` or `unknown`), so whoever approved a production deploy that
recreated Vault unseals it before the app's key cache expires.

## Root token for a task

Barrier rotation, a policy change or a rekey needs a root token, which does not exist between tasks:

```sh
vault operator generate-root -init            # prints a nonce and a one-time password (OTP)
vault operator generate-root                  # twice, one share each (the second person enters theirs)
vault operator generate-root -decode=<encoded token> -otp=<OTP>
export VAULT_TOKEN=<decoded root token>
# … the task …
vault token revoke -self
```

Vault 2 asks for a token on `generate-root` unless the server allows it without one. `vault.hcl` allows it
(`enable_unauthenticated_access`), because no root token exists between tasks; two shares are still needed. Never remove
that line: without it nobody can administer Vault again. `vault operator rekey` does need the root token.

## Upgrading Vault

HashiCorp does not support an older version on data a newer one has written, so the way back is the snapshot.

**On Railway a merge that touches `docker/vault/` deploys to staging by itself.** Do steps 1 and 2 before the merge.

1. Check that two people can reach two unseal shares. Create no club from here until step 4 is done: a snapshot does not
   hold the key of a club created after it, and that club's data could never be read again.
2. Take a snapshot: run the backup job by hand and check `backup.vault.succeeded`. Where no backup job runs
   (staging), take one in the Vault shell with the snapshot token or a root token for a task:
   `vault operator raft snapshot save /tmp/vault.snap`. Copy it out of the container (`base64 /tmp/vault.snap`), because a deploy deletes
   `/tmp`, and keep it like a backup. It is encrypted, but whoever has it and two shares can read every key.
3. Merge or deploy. The log shows `[vereino-vault] Vault is unsealed` (on a host of Vereino's own, unseal by hand).
4. Check: `vault status` shows the new version and `Sealed false`; `encryption-keys status --all` from the app shell is
   `ok`; generate a root token (*Root token for a task*) and revoke it.

**Way back:** revert the commit so the old image runs on an **empty** volume (keep the upgraded one until the end),
initialise it with one throwaway share, restore with `vault operator raft snapshot restore -force <file>`, and restart. It
then unseals with the shares and accepts the tokens from before the upgrade. Repeat step 4.

Drilled on 2026-12-28 for 1.21.4 → 2.2.3 on local containers: upgrade on the same volume, keys and token policies
unchanged, root token from two shares, rekey, rotation, and the way back from a snapshot.

## Rotation (REQ-K05, DD-K06)

| What | When | How | Downtime |
|---|---|---|---|
| Barrier key (encrypts everything Vault stores) | every 12 months | root token for a task, then `vault operator rotate` | none: old terms stay readable by Vault, no DEK changes |
| App token `vereino-app` | every 12 months, or at once when `encryption-keys status` warns 30 days before expiry | create a new token (step 5), set it on app, worker and scheduler, deploy (rolling), check, then `vault token revoke <old token accessor>` | none |
| Snapshot and key-admin tokens | every 12 months | as the app token | none |
| Unseal shares | when a share holder leaves or a share may have leaked | root token for a task, `vault operator rekey -init -key-shares=3 -key-threshold=2`, two shares; replace the two service variables (Railway; a host of Vereino's own has none) and the password-manager entries | none (Vault stays unsealed) |
| Tenant DEKs | only on suspected compromise of a DEK | platform `mercato entities rotate-encryption-key`, club in maintenance (spec DD-K06c; since Open Mercato 0.11.0 the command also re-seals the integration credentials, #11818) | the club's data, while it runs |

Record every rotation in [`key-inventory.md`](../compliance/key-inventory.md) (*Rotation log*).

## Security

- **Network.** No public domain. The listener has no TLS of its own: Railway's private network is
  WireGuard-encrypted (D-039). Recorded in the inventory as a decision to revisit with ASVS V12.3 (#735).
- **Unseal shares next to Vault.** Two shares are sealed variables of the Vault service, so anyone who controls the
  Railway project can unseal it — the same trust boundary as today's `TENANT_DATA_ENCRYPTION_FALLBACK_KEY` (A-K03,
  confirmed 2026-11-26). Railway two-factor sign-in (P-1a) protects it. On a host of Vereino's own the shares are
  **not** on the host (VPS spec DD-H19, owner decision 2026-12-02, #1063): a stolen disk image, a copy of the volume
  or of `/etc/vereino` does not unseal Vault; a maintainer with `sudo` on the running host can still reach an unsealed
  Vault's memory, which the seal does not cover.
- **Least privilege.** The app token cannot delete or overwrite a key; only the key-admin token, given to one shell
  run, can delete one (DD-K05).
- **Fail-open writes.** In the installed platform a Vault fault makes writes of encrypted fields go out in plaintext
  (lesson `vault-kms-fault-writes-plaintext-and-fallback-key-is-the-pepper`). This is why the cutover waits for the
  fail-closed guard (DD-K12, *Fail-closed writes* below) and why `VAULT_REQUEST_TIMEOUT_MS` is 3000 in `vault` mode (the boot check
  warns below it).

## Boot check

`packages/app/scripts/vereino-boot-env.mjs` (run by the start scripts and `src/instrumentation.ts`) knows
`VEREINO_KEY_STORE` (DD-K03): in `vault` mode it requires `VAULT_ADDR`, `VAULT_TOKEN` and `LOOKUP_HASH_PEPPER`, requires
`VAULT_KV_PATH` (if set) to be `secret/data`, and refuses `TENANT_DATA_ENCRYPTION_FALLBACK_KEY`,
`TENANT_DATA_ENCRYPTION_KEY`, `ALLOW_DERIVED_KMS_FALLBACK` and `TENANT_DATA_ENCRYPTION` off. In `derived` mode (the
default) it refuses `VAULT_ADDR` and `VAULT_TOKEN`, so no environment can run Vault with a derived-key fallback behind it.

## Fail-closed writes (DD-K12)

In the installed platform (0.9.0) a Vault fault switches encryption off for writes (lesson
`vault-kms-fault-writes-plaintext-and-fallback-key-is-the-pepper`). With `VEREINO_KEY_STORE=vault` Vereino's guard
(`foundation/services/encryption-guard.ts`) refuses such a write instead: a create or update through the unit of
work whose encrypted fields would be stored unencrypted answers **503 `key_store_unavailable`** ("Saving is
temporarily unavailable …") and nothing is written. Reads during an outage show what the platform shows (values it
cannot decrypt stay ciphertext); every process keeps each key it read for 15 minutes, so a short outage is mostly
invisible. Not guarded (no ORM event): native inserts/updates, raw SQL, upserts, custom-field values and query-index
documents — Vereino writes its encrypted columns through the unit of work; the platform gap is in *Upstream* below.

## Commands (`yarn mercato foundation encryption-keys …`)

Shell only (`railway run`). Each prints one JSON line; fingerprints (12 hex characters of SHA-256 over the key), never
a key. `attention`, `conflict` and `refused` exit 1. Target: `--all`, `--club <slug>` or `--tenant <id>`; `--all`
walks every tenant of the instance (clubs by slug, other tenants — the training library, any tenant with audit rows —
by id, DD-K11).

| Command | What it does |
|---|---|
| `status` | mode; in `vault` mode Vault's health and the app token's expiry (`tokenExpiringSoon` 30 days ahead, DD-K13); per tenant `stored` / `missing` (Vault) or `derived`, with the fingerprint; with `--all` and `VAULT_ADMIN_TOKEN` given to the run, `orphans`: keys whose tenant is gone (a stale job of a deleted club may create one; delete it like a club key) |
| `import-derived [--dry-run]` | the cutover's import (DD-K02): per tenant the key derived from `TENANT_DATA_ENCRYPTION_FALLBACK_KEY` is written into the Vault named by `VEREINO_KEY_IMPORT_VAULT_ADDR` / `VEREINO_KEY_IMPORT_VAULT_TOKEN` (the key-admin token) with check-and-set 0, read back and compared: `imported`, `present` (same bytes already there), or `conflict` (another key is stored; the run stops, nothing is overwritten). Refuses `vault_variables_set` when `VAULT_ADDR` or `VAULT_TOKEN` is set (its source must be the derived key), `import_target_missing`, `fallback_secret_missing` |
| `verify` | reads every encrypted column of every encryption map of the tenant and counts per entity the rows that `decrypts`, `fails` (no key opens it) and `plaintext`; `attention` when anything fails |
| `sync-maps [--dry-run] [--reencrypt]` | (#1433) gives every existing tenant the encryption maps the enabled modules declare in their `encryption.ts`: a missing map is added in each scope the tenant keeps maps in, a map that lacks a declared field gets it; nothing is removed, a map switched off (`is_active = false`) stays off (listed as `inactive`), a tenant without maps of its own (encryption off when it was created, a deleted club) is left alone. Then it encrypts the values the added fields already hold. One transaction per tenant: a tenant it cannot finish (`incomplete`: `row_changed` — a row was edited meanwhile, or `not_encrypted` — no key) keeps nothing of the run and the status is `attention` (exit 1); the other tenants go on. Prints the tenants it changed (`synced`, or `would sync` with `--dry-run`, which writes nothing) with `mapsAdded`, `fieldsAdded`, `rowsEncrypted` and `rowsUnsupported` (a value that is not text; `yarn mercato entities rotate-encryption-key --tenant <id>` encrypts it), and counts the rest as `unchanged`. `--reencrypt` encrypts the plain values of every declared field, not only of the added ones (a repair: after an old release wrote during a deploy, or after the platform's `entities seed-encryption` or its map seeding of a new organization completed a map without encrypting what its new fields held, #1523); it reads only the values that are no ciphertext and never seals a sealed value (also a sealed empty string) again. Runs with `--reencrypt` in every deploy's pre-deploy step (`scripts/vereino-predeploy.sh`) and in `club_core restore-club`; skipped (`status: "skipped"`) with tenant data encryption off |

## Cutover of an environment (J-K01; staging first, drill, then production)

Precondition: the environment's Vault is set up (*Setup*), the backup job has `BACKUP_VAULT_ADDR` and
`BACKUP_VAULT_TOKEN` ([`backups.md`](backups.md) → *Key-store snapshot*).

1. **Pin the pepper.** Set `LOOKUP_HASH_PEPPER` on app, worker and scheduler to the current value of
   `TENANT_DATA_ENCRYPTION_FALLBACK_KEY` (DD-K04) and deploy. Nothing changes: the platform used that value already.
2. **Import the keys** from a shell of the app service, with the key-admin token for this run only:
   ```sh
   VAULT_ADDR= VAULT_TOKEN= VEREINO_KEY_IMPORT_VAULT_ADDR=http://vault.railway.internal:8200 \
     VEREINO_KEY_IMPORT_VAULT_TOKEN=<key-admin token> yarn mercato foundation encryption-keys import-derived --all --dry-run
   # the same without --dry-run: every tenant `imported` (or `present` on a second run)
   ```
   A `conflict` stops the cutover: find out where the other key came from before anything else.
3. **Check with the cutover's variables**, exactly as the deploy will set them (no fallback key):
   ```sh
   TENANT_DATA_ENCRYPTION_FALLBACK_KEY= VEREINO_KEY_STORE=vault VAULT_ADDR=http://vault.railway.internal:8200 \
     VAULT_TOKEN=<app token> VAULT_KV_PATH=secret/data yarn mercato foundation encryption-keys status --all
   # … and the same with `verify --all`: every tenant `stored`, `fails: 0`
   ```
4. **Switch** app, worker and scheduler in one change: `VEREINO_KEY_STORE=vault`, `VAULT_ADDR`, the sealed
   `VAULT_TOKEN`, `VAULT_KV_PATH=secret/data`, `VAULT_REQUEST_TIMEOUT_MS=3000`; **remove**
   `TENANT_DATA_ENCRYPTION_FALLBACK_KEY` (its copy stays in the password managers). Deploy. The boot check names any
   missing or forbidden variable and the previous deployment keeps serving.
5. **After the deploy:** `encryption-keys status --all` from the app shell is `ok`; run the backup job by hand and
   check `backup.vault.succeeded`; on staging run the restore drill with the snapshot ([`backups.md`](backups.md)) and
   record it. Record the cutover in [`key-inventory.md`](../compliance/key-inventory.md) (*Environments*).
6. **Rollback** (only while the environment has no club created after the cutover — a new club's random key cannot
   be derived): restore the previous variables (fallback key back, `VEREINO_KEY_STORE=derived`, no `VAULT_*`) and
   redeploy; the keys are the same bytes, nothing in the data to undo.

## Deleting a club's key

`club_core delete-club` destroys the key as its step 5 with `VAULT_ADMIN_TOKEN` given to the run
([`clubs.md`](clubs.md) → *A club leaves*). An orphan key listed by `status` is deleted with the same token:
`vault kv metadata delete secret/tenant_key_<tenantId>` in the Vault service shell.

## Upstream (DD-K07)

Platform gaps to report to Open Mercato (the owner files them; link each issue here when filed). Each has a record in
`.ai/upstream/` (verified on upstream `main` at `dfb5dded5`, 2026-12-16):

- fail-closed writes while no DEK is reachable (encryption mode `unavailable` should refuse the write — Vereino's
  guard covers the unit of work only) — **fixed upstream** by #11616 (`OM_ENCRYPTION_UNAVAILABLE_POLICY=reject`),
  released in 0.11.0 (#1930; the policy defaults to `reject`); Vereino's guard stays until `TEST-K05` runs against the
  platform's refusal:
  [record](../../.ai/upstream/2026-12-16-encrypted-writes-without-dek-go-out-in-plaintext.md);
- versioned DEKs with a key id in the envelope, so a DEK can rotate online — draft:
  [record](../../.ai/upstream/2026-12-16-versioned-deks-key-id-in-envelope.md);
- rotation of DEK-sealed data outside the encryption maps (integration credentials) — **fixed upstream** by #11818,
  released in 0.11.0 (#1930): [record](../../.ai/upstream/2026-12-16-key-rotation-skips-integration-credentials.md);
- Vault token renewal and AppRole login in `HashicorpVaultKmsService` (upstream #12330 reads a rotating
  `VAULT_TOKEN_FILE`, but nothing renews or logs in) — draft:
  [record](../../.ai/upstream/2026-12-16-vault-token-renewal-and-approle-login.md);
- invalidating a tenant's cached DEK in every process (the 15-minute cache keeps a destroyed key alive after a club
  deletion, so a restore within that window needs a restart, `backups.md` → *Restoring one club*) — no record yet;
  the owner decides how it is reported (#1643);
- a check-and-set conflict answered with 403 by a policy without `update` (the `vereino-app` policy) is treated as a
  Vault fault, not a lost race — draft: [record](../../.ai/upstream/2026-12-16-vault-cas-create-403-not-a-lost-race.md).
