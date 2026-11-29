# Off-site backups and the restore drill

Engineering standards S15.7 (ADR-012), ENG-10, ENG-TEST-10; issue #464. The Railway project moves to the Pro
plan (D-039, superseding the Hobby plan of ENG-Q-03), where volume backups and point-in-time recovery are turned on if
the plan offers them. Until a PITR restore has been drilled, the nightly off-site dump below stays the documented way
back after data loss, and the RPO and RTO in this file stand.

| | |
|---|---|
| What | `pg_dump --format=custom` of the production database, encrypted with [age](https://age-encryption.org) |
| Where to | an S3-compatible bucket at a second EU provider (ENG-Q-04) |
| When | every night at 02:30 UTC (cron of the backup service; values in `railway.backup.toml`) |
| Kept | 30 daily copies (`daily/vereino-YYYY-MM-DD.dump.age`) and 12 monthly copies (`monthly/vereino-YYYY-MM.dump.age`, the first dump of each month) |
| RPO | ≤ 24 hours (no PITR): everything written after the last successful dump can be lost |
| RTO target | ≤ 60 minutes from the decision to restore to the app serving again |
| Key | public key in `docker/backup/age-recipients.txt`; private key only in the password managers of the owner and a second person, never in Railway, the bucket or the repository |
| Key store | once the environment runs `VEREINO_KEY_STORE=vault`: a Raft snapshot of the Vault key store after every dump, encrypted with the same key, 30 daily copies (`vault/vereino-vault-YYYY-MM-DD.snap.age`), see [*Key-store snapshot*](#key-store-snapshot) |

## How it works

- **Job image** `docker/backup/Dockerfile`: Node 24 Alpine with the PostgreSQL 17 client, `age` and `rclone`, plus
  `scripts/backup-dump.mjs`, `scripts/backup-restore.mjs`, `scripts/backup-common.mjs` and the dependency-free
  operations-signal helper `packages/app/scripts/vereino-ops-signal.mjs` of the E18-S04 alerts. No application code,
  no npm dependency.
- **Dump** (`scripts/backup-dump.mjs`): `pg_dump` streams straight into `age`, so the unencrypted dump never touches a
  disk; the ciphertext is uploaded with `rclone`, the first copy of a month is uploaded a second time as the monthly
  copy, and copies beyond 30 daily and 12 monthly are deleted. Only files named `vereino-…dump.age` in `daily/` and
  `monthly/` are ever deleted. A second run on the same day replaces that day's copy.
- **Key-store snapshot** (same script, after the dump is uploaded and pruned): see
  [*Key-store snapshot*](#key-store-snapshot).
- **Where it runs: a Railway cron service** in the same project as the database (chosen over a scheduled GitHub
  workflow): `DATABASE_URL` is a Railway reference variable and never leaves Railway, the dump travels over Railway's
  private network, and GitHub never holds a production credential. Railway starts the service on schedule, it runs
  once and exits; a failed run is not retried (the alert fires, the next night tries again).

### Variables of the backup service

| Variable | Value |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (Railway reference to the production database) |
| `BACKUP_S3_BUCKET` | bucket name |
| `BACKUP_S3_ENDPOINT` | the provider's S3 endpoint URL, for example `https://s3.<region>.<provider>` |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | an access key limited to this bucket (read, write, list, delete) |
| `BACKUP_S3_REGION` | optional; the provider's region when its endpoint needs one |
| `BACKUP_S3_PREFIX` | optional folder inside the bucket, for example `production` |
| `BACKUP_AGE_RECIPIENTS_FILE` | optional; defaults to `docker/backup/age-recipients.txt` in the image |
| `VEREINO_OPS_BACKUP_HEARTBEAT_URL` | optional; the ping URL of the backup heartbeat check (`docs/ops/monitoring.md` → *Heartbeat checks*). Unset, the job pings nothing |
| `BACKUP_VAULT_ADDR` | the Vault service's private URL, `http://vault.railway.internal:8200` (service `vault`, [`key-store.md`](key-store.md)). Set it, with the token, only once the environment runs `VEREINO_KEY_STORE=vault` |
| `BACKUP_VAULT_TOKEN` | the `vereino-snapshot` token (policy `docker/vault/policies/vereino-snapshot.hcl`: `read` on `sys/storage/raft/snapshot` only, created in step 5 of the key-store setup), as a **sealed** variable. Set both Vault variables or neither: one without the other stops the job as a missing variable |

The job refuses to start when a variable is missing (it logs the variable names, never their values) or when the
recipients file holds no `age1…` key, so it can never upload an unencrypted or unreadable dump.

### Logs and the alert

Every line the job prints is one JSON object. Its own lines carry `"job":"backup:dump"`: a successful run ends with
`"msg":"backup.dump.succeeded"` (object key, size in bytes, copies pruned, duration); any failure prints one line at
level `error` with `"msg":"backup.dump.failed"` and a `reason` (`missing-variable`, `no-recipient`, `dump-failed`,
`upload-failed`, `list-failed`, `prune-failed`, `unexpected`) and exits 1. The key-store snapshot adds
`"msg":"backup.vault.succeeded"` (object key, size, copies pruned), `"msg":"backup.vault.skipped"` (both Vault
variables unset) or, at level `error`, `"msg":"backup.vault.failed"` with a `reason` (`vault-unreachable` with the
error name, `vault-refused` with the HTTP status, `vault-interrupted`, `vault-encrypt-failed`, `upload-failed`,
`list-failed`, `prune-failed`, `unexpected`); the run then exits 1 and its operations line names the step
`vault-snapshot`.

Railway Hobby has no log-match alerts (`docs/ops/monitoring.md`), so the alert is the **backup heartbeat check** of
E18-S04 (#465, #519). At the end of every run the job writes one operations line (`"signal":"vereino.ops.backup.succeeded"`
or `"signal":"vereino.ops.backup.failed"` with the failed `step`, the documented log filter) and, when
`VEREINO_OPS_BACKUP_HEARTBEAT_URL` is set, pings `<url>` after a successful dump or `<url>/fail` after a failed one.
The check alerts at once on a `/fail` ping and after 26 hours without a success ping (period 1 day + grace 2 h,
S15.5), which also catches a run that never started. A refused ping is logged as `"msg":"backup.heartbeat.failed"`
and does not change the exit code. Logs never hold a connection string, a credential, the heartbeat URL or row data;
tool messages are cut to their headline with URLs and passwords redacted.

## Key-store snapshot

Key store spec DD-K10 and BR-K3 (#740). Once an environment keeps the clubs' data-encryption keys in Vault
(`VEREINO_KEY_STORE=vault`, [`key-store.md`](key-store.md)), a dump is readable only with the keys of the same moment,
so the job saves the key store with it:

- **When:** in the same run, after the dump is uploaded and the dump folders are pruned, and only when both
  `BACKUP_VAULT_ADDR` and `BACKUP_VAULT_TOKEN` are set. Neither set (an environment still in `derived` mode): one line
  `backup.vault.skipped` and the run succeeds.
- **How:** `GET <BACKUP_VAULT_ADDR>/v1/sys/storage/raft/snapshot` with the token in the `X-Vault-Token` header (never on
  a command line or in a log line), streamed straight into `age --encrypt` with the dump's recipients file, so the
  unencrypted snapshot never touches a disk. The download times out after 10 minutes. The ciphertext is uploaded as
  `vault/vereino-vault-YYYY-MM-DD.snap.age` (UTC date of the run, the same as the dump's).
- **Kept: 30 daily copies, no monthly ones.** A snapshot holds every key that exists when it is taken. Keys of live
  clubs are never deleted, only versioned (a rotation keeps the old KV versions), so a snapshot taken after a dump
  opens it. A deleted club's key, however, is gone only once the last snapshot that holds it expires: 30 days bounds
  that (crypto-shredding, REQ-K03) while still covering the 30 daily dumps. Only files named
  `vereino-vault-YYYY-MM-DD.snap.age` in `vault/` are ever deleted.
- **When it fails:** the dump stays uploaded, the job logs `backup.vault.failed`, exits 1 and pings `<url>/fail`, so
  the heartbeat alerts like a failed dump (BR-K3). Fix the cause and run the job again by hand: a dump without the key
  store's snapshot of the same night or later cannot be read after a Vault loss.
- **Railway volume backups of the Vault volume stay off** (DD-K10): they would keep deleted keys longer than 30 days.

## Owner setup (once)

1. Create the bucket at the second EU provider and an access key limited to it. Optionally add a lifecycle rule that
   deletes objects older than 400 days as a safety net; the job keeps the 30 + 12 copies itself.
2. Create the key pair on a trusted machine: `age-keygen -o vereino-backup.key`. Store the whole file (it starts
   with `AGE-SECRET-KEY-1`) in the password managers of the owner and the second person, then delete the file.
3. Put the printed public key (`age1…`) on its own line in `docker/backup/age-recipients.txt` through a pull request.
   To rotate the key, add the new public key, keep the old private key until the last copy encrypted to it has
   expired (12 months), then remove the old public key.
4. In the Railway project add a service from this repository with the settings of `railway.backup.toml` set on the
   service itself (Railway no longer reads the file: [`deploy.md` -> *Railway service settings*](deploy.md#railway-service-settings))
   and the variables above, including `VEREINO_OPS_BACKUP_HEARTBEAT_URL` once the heartbeat check exists
   (`docs/ops/monitoring.md` → *Owner setup*). Run it once by hand ("Run now") and check the log for
   `backup.dump.succeeded` and the check for its first success ping.
5. When the environment switches to `VEREINO_KEY_STORE=vault`, add `BACKUP_VAULT_ADDR` and the sealed
   `BACKUP_VAULT_TOKEN` to the backup service, run it once by hand and check for `backup.vault.succeeded`.

## Restore drill (ENG-TEST-10)

Run it after the first deploy (E4 exit gate) and then every quarter, with an agent if useful. The restore never
contacts a database before the dump has been decrypted, so a wrong key changes nothing.

1. Note the start time (UTC).
2. Build the job image and start an empty PostgreSQL 17 on a private Docker network:

   ```bash
   docker build -t vereino-backup -f docker/backup/Dockerfile .
   docker network create backup-drill
   docker run -d --name drill-db --network backup-drill -e POSTGRES_PASSWORD=drill pgvector/pgvector:pg17-trixie
   ```

3. Put the private key from the password manager into a file readable only by you, for example
   `~/drill/identity.txt` (`chmod 600`), and the bucket variables into `~/drill/bucket.env`
   (`BACKUP_S3_BUCKET=…` one per line, the same values as the Railway service).
4. Restore the newest daily copy (or a named one with `--object monthly/vereino-YYYY-MM.dump.age`):

   ```bash
   docker run --rm --network backup-drill --env-file ~/drill/bucket.env -v ~/drill:/keys:ro vereino-backup \
     node scripts/backup-restore.mjs --identity /keys/identity.txt --target postgres://postgres:drill@drill-db:5432/postgres
   ```

   It prints the object it restored and the row count of every table.

   Once the environment runs `VEREINO_KEY_STORE=vault`, restore the key store too, into a scratch Vault (never the
   production one), initialised with one throw-away share:

   ```bash
   docker build -t vereino-vault -f docker/vault/Dockerfile .
   docker run -d --name drill-vault --network backup-drill -e VAULT_API_ADDR=http://drill-vault:8200 vereino-vault
   docker exec drill-vault vault operator init -key-shares=1 -key-threshold=1   # prints the share and a root token
   docker exec -it drill-vault vault operator unseal                            # paste the share at the prompt
   ```

   Add the scratch root token to `~/drill/bucket.env` as `BACKUP_RESTORE_VAULT_TOKEN=…` (a token is never an argument)
   and add `--vault-target`:

   ```bash
   docker run --rm --network backup-drill --env-file ~/drill/bucket.env -v ~/drill:/keys:ro vereino-backup \
     node scripts/backup-restore.mjs --identity /keys/identity.txt --target postgres://postgres:drill@drill-db:5432/postgres \
     --vault-target http://drill-vault:8200
   ```

   It downloads and decrypts the snapshot with the same identity **before** it contacts the database or the scratch
   Vault, restores the dump, then sends the snapshot to `sys/storage/raft/snapshot-force` and prints one JSON line
   (`"msg":"backup.vault.restored"` with the object, or `"msg":"backup.vault.restore.failed"` with a `reason`); the
   decrypted snapshot lives only in the private temporary folder and is deleted after. By default it takes the
   snapshot of the dump's night or, when that one is missing, the first later one (a monthly copy counts from the
   first of its month); a dump older than every kept snapshot (a monthly dump older than 30 days) gets the newest
   snapshot, and after a key rotation since that dump `vault kv rollback` brings back the key version of the dump's
   date in the scratch Vault. `--vault-object vault/vereino-vault-YYYY-MM-DD.snap.age` names another one.

   After the restore the scratch Vault holds the production keyring and tokens: its own root token no longer works,
   and once it seals (it may do so right after the restore, and does on every restart) only two production shares
   unseal it. Read with a production token (the key-admin token from the password manager), point a scratch app at
   the scratch database and Vault and run `yarn mercato foundation encryption-keys verify --all` (J-K03). Remove the
   scratch Vault with the rest of the drill in step 6 (`docker rm -f -v drill-vault`).
5. Compare with production without taking its URL out of Railway: in a shell of the backup service
   (`railway ssh`, or a one-off run with this start command) run
   `node scripts/backup-restore.mjs --counts-only --target "$DATABASE_URL"`. Counts may only differ by what was
   written since the dump (its date is in the object name); a table missing or far off is a failed drill.
6. Note the end time, then remove the drill: `docker rm -f drill-db && docker network rm backup-drill`, and delete
   `~/drill`.
7. Append a record to `docs/ops/restore-drills.md` (create it with the template below on the first drill). A drill
   over the RTO target, or a failed one, also opens an action item with an owner and a date.

For a real restore after data loss follow the production restore of S15.7 (maintenance on, restore into a sibling
Railway service with the same command, switch the production database variable, reconcile Stripe, webhooks and
e-mails from the restore point); `docs/ops/restore.md` is written with the runbooks of E18-S04.

### Drill record template

```markdown
## Drill YYYY-MM-DD

| | |
|---|---|
| Run by | <name> (with <agent>, if any) |
| Backup restored | <object key> (dump time <YYYY-MM-DD HH:MM> UTC) |
| Key-store snapshot | <vault/… object key, or "not in vault mode"> — `encryption-keys verify --all`: <result> |
| Started / restored / verified (UTC) | <HH:MM> / <HH:MM> / <HH:MM> |
| RTO measured | <minutes> (target ≤ 60) |
| RPO at restore time | <hours since the dump> (target ≤ 24) |
| Tables / rows compared | <n tables>, differences: <none / list with reason> |
| Result | passed / failed |
| Action items | <none / item, owner, due date> |
```

The automated version of this drill, against a Testcontainers database and an S3-compatible server instead of
production, runs with `yarn test:backup` and in the `Backup drill` workflow whenever the job, the Vault image or the
drill changes and weekly. It covers the key-store snapshot of step 4 too (#924): a club's key is created in a Vault
container built from `docker/vault/Dockerfile` through the platform's Vault KMS, a club row is encrypted with it, the
dump uploads the snapshot, and the restore with `--vault-target` brings the database and the key back into a second,
fresh Vault, which seals right after the restore and is unsealed with the first one's share; the restored row then
decrypts with the restored key. A dump without a snapshot (`backup.vault.skipped`) makes the same restore fail with
`no-snapshot` before any database or Vault is touched.

## Restoring one club

All clubs share one database (many clubs spec DD-M01), so the nightly dump can only bring back **all** of them at
once. One club is restored from its own archive instead (`club_core export-club`, `docs/ops/clubs.md`) — taken when it
leaves, or from a staging copy restored from the nightly dump when one club lost data (#632):

```bash
yarn mercato club_core restore-club --in /path/orlik-zielonka.zip --dry-run
yarn mercato club_core restore-club --in /path/orlik-zielonka.zip
```

It checks the manifest and the checksum of every module file and attachment. The checksums sit inside the archive and
only catch corruption, so it then refuses an archive that reaches beyond its club (`archive_out_of_scope`, with the
reasons): a table that is not part of a club export, a row of another tenant or of a user outside the archive, a user
role, role or user ACL, schedule or other platform row naming a user, role or organization outside the archive or a
`system` schedule (`a reference outside the club`), or an attachment whose partition code or path would leave its
partition. Whatever it writes grants nothing beyond the club: role and user ACLs come back without the super-admin
flag, without the `*`, `directory.*` and `directory.tenants…` features and with only the archive's organizations, and
password hashes stay empty (#806). A club whose role really held such a grant gets it back from the operator by hand.
It refuses — before writing — a database that
holds the club's tenant (`tenant_exists`), a slug another club holds (`slug_taken`), any row of the club
(`club_rows_exist`, with the tables) or a schema without a column of the archive (`schema_mismatch`; migrate the
target first). A deleted club's tombstone is replaced. In one transaction it inserts every table in foreign-key order,
encrypts the decrypted columns again with the target's key for the club's tenant, and writes the attachment files back
through the storage driver; `status: "restored"` prints the rows per module. Then rebuild the indexes, which are not exported
(`yarn mercato query_index rebuild-all --tenant <tenantId>`, `yarn mercato search reindex --tenant <tenantId>`); sign-in tokens, API keys and provider credentials (Stripe) were not exported
and are set up again by the club. The archive carries no password hashes: every user sets a password again (send the
administrator a reset link; the members reset theirs from the sign-in page). The audit log records the restore.

**Key store (`VEREINO_KEY_STORE=vault`, #740).** A club deleted in vault mode lost its key (step 5), so the restore
seals it under a **new** key, which the command creates in Vault. Every app, worker and scheduler process that used the
club in the last 15 minutes still holds the destroyed key in the platform's key cache and refuses the club's writes
(500, "a value sealed under a different key"; nothing is damaged) until the cache expires. After `restore-club` of a
club deleted less than 15 minutes earlier — or whenever in doubt — restart app, worker and scheduler before the club
signs in. Then `yarn mercato foundation encryption-keys verify --club <slug>` must report `fails: 0`.

### Single-club restore drill

Run it once before the second real club is onboarded, then with the quarterly drill above. The integration test
TEST-M07 runs the same steps on every pull request that touches it.

1. Note the start time (UTC). Start an empty PostgreSQL 17 as in step 2 of the drill above, with a database
   `staging`, and migrate it from the release you run: `DATABASE_URL=<staging url> yarn db:migrate` (a scratch
   database only — never a dev or production one).
2. Export a synthetic club from staging, or a real club with its administrator's consent:
   `yarn mercato club_core export-club --slug <slug> --out ~/drill/<slug>.zip`.
3. Restore it into the scratch database: `DATABASE_URL=<scratch url> yarn mercato club_core restore-club --in
   ~/drill/<slug>.zip`. The scratch database needs the same `TENANT_DATA_ENCRYPTION_FALLBACK_KEY` (or key store) as
   the source only to read old backups; the archive itself is decrypted.
4. Export it again from the scratch database (`DATABASE_URL=<scratch url> … export-club --out ~/drill/check.zip`)
   and compare the two archives: every `data/<module>.json` must be equal except `data/audit_logs.json` (the restore
   adds its entry).
5. Remove the scratch database and `~/drill`, and append a record to `docs/ops/restore-drills.md` with the template
   above (backup restored = the archive's file name, RTO = time to step 4).
