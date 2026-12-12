# Off-site backups and the restore drill

Engineering standards S15.7 (ADR-012), ENG-10, ENG-TEST-10; issue #464. On a host of Vereino's own (D-047, VPS spec
`.ai/specs/2026-11-29-vereino-own-vps.md` DD-H15, #956) the nightly job runs from a systemd timer on the host, next to
the volumes it saves. The nightly off-site copies below are the documented way back after data loss (point-in-time
recovery from archived WAL is not built: Q-H04), and the RPO and RTO in this file stand.

| | |
|---|---|
| What | `pg_dump --format=custom` of the database, the Vault key store and the uploaded files, each encrypted with [age](https://age-encryption.org) |
| Where to | an S3-compatible bucket at a second EU provider (ENG-Q-04; P-4 of the VPS spec, owner action O-5) |
| When | every night at 02:30 UTC: `vereino-backup.timer` on the host (`deploy/vps/systemd/`) |
| Kept | 30 daily copies (`daily/vereino-YYYY-MM-DD.dump.age`) and 12 monthly copies (`monthly/vereino-YYYY-MM.dump.age`, the first dump of each month) |
| RPO | ≤ 24 hours (no PITR): everything written after the last successful run can be lost |
| RTO target | ≤ 60 minutes from the decision to restore to the app serving again on the same host; ≤ 4 hours onto a fresh VPS (J-H04, measured by DRILL-H01) |
| Key | public key in `docker/backup/age-recipients.txt`; private key only in the password managers of the owner and a second person, never on a host, in the bucket or in the repository |
| Key store | once the environment runs `VEREINO_KEY_STORE=vault`: a Raft snapshot of the Vault key store after every dump, encrypted with the same key, 30 daily copies (`vault/vereino-vault-YYYY-MM-DD.snap.age`), see [*Key-store snapshot*](#key-store-snapshot) |
| Uploaded files | a `tar` of the attachments volume after the dump, encrypted with the same key, 30 daily copies (`files/vereino-files-YYYY-MM-DD.tar.age`), see [*Uploaded files*](#uploaded-files) |

## How it works

- **Job image** `docker/backup/Dockerfile` (`ghcr.io/wladku/vereino-backup`, one digest per release, DD-H09): Node 24
  Alpine with the PostgreSQL 17 client, `age`, `rclone` and BusyBox `tar`, plus `scripts/backup-dump.mjs`,
  `scripts/backup-restore.mjs`, `scripts/backup-common.mjs`, the host check `scripts/vps-host-check.mjs`
  ([`monitoring.md`](monitoring.md#host-check)) and the dependency-free operations-signal helper
  `packages/app/scripts/vereino-ops-signal.mjs` of the E18-S04 alerts. No application code, no npm dependency.
  **Its build context is `docker/backup` itself** (`docker build docker/backup`; on Railway the service's Root
  Directory, #1328): the scripts are mirrored byte for byte into `docker/backup/scripts/` and
  `docker/backup/packages/app/scripts/`. Edit only the originals, then run `node scripts/check-dockerfiles.mjs --write`
  and commit the mirrors with them; `dockerfiles:check` in `yarn verify` fails on a stale mirror or on a `COPY` of a
  file outside `docker/backup`.
- **Dump** (`scripts/backup-dump.mjs`): `pg_dump` streams straight into `age`, so the unencrypted dump never touches a
  disk; the ciphertext is uploaded with `rclone`, the first copy of a month is uploaded a second time as the monthly
  copy, and copies beyond 30 daily and 12 monthly are deleted. Only files named `vereino-…dump.age` in `daily/` and
  `monthly/` are ever deleted. A second run on the same day replaces that day's copy.
- **Key-store snapshot** (same script, after the dump is uploaded and pruned): see
  [*Key-store snapshot*](#key-store-snapshot).
- **Uploaded files** (same script, last): see [*Uploaded files*](#uploaded-files).
- **Where it runs: a systemd timer on the host.** `vereino-backup.timer` (`OnCalendar=*-*-* 02:30:00 UTC`,
  `Persistent=true`, so a night missed while the host was down runs after boot) starts `vereino-backup.service`, which
  runs `vereino-deploy backup`: `docker compose run --rm backup` with the serving release's stack and its backup image
  digest. The `backup` service of `deploy/vps/compose.yml` reads `/etc/vereino/backup.env` (root, 0600, DD-H14), talks
  to PostgreSQL and Vault over the internal Compose network, reaches the bucket and the heartbeat over `egress`, and
  mounts the attachments volume read-only at `/attachments`. The database credential never leaves the host, and
  GitHub never holds it. The job runs once and exits; a failed run is not retried (the alert fires, the next night
  tries again). By hand: `sudo systemctl start vereino-backup.service`, then `journalctl -u vereino-backup -n 50`.
  A Railway project runs the same image as a cron service instead: Root Directory `docker/backup`, settings in
  [`deploy.md`](deploy.md#railway-service-settings) (the `backup` row).

### Variables of the backup job

On a host they live in `/etc/vereino/backup.env` (template `deploy/vps/env/backup.env.example`), except
`BACKUP_VAULT_ADDR` and `BACKUP_FILES_DIR`, which `deploy/vps/compose.yml` sets.

| Variable | Value |
|---|---|
| `DATABASE_URL` | the read-only backup role on the host's database: `postgres://vereino_backup:<password>@postgres:5432/vereino` |
| `BACKUP_S3_BUCKET` | bucket name |
| `BACKUP_S3_ENDPOINT` | the provider's S3 endpoint URL, for example `https://s3.<region>.<provider>` |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | an access key limited to this bucket (read, write, list, delete) |
| `BACKUP_S3_REGION` | optional; the provider's region when its endpoint needs one |
| `BACKUP_S3_PREFIX` | optional folder inside the bucket, for example `production` or `staging` |
| `BACKUP_AGE_RECIPIENTS_FILE` | optional; defaults to `docker/backup/age-recipients.txt` in the image |
| `VEREINO_OPS_BACKUP_HEARTBEAT_URL` | optional; the ping URL of the backup heartbeat check (`docs/ops/monitoring.md` → *Heartbeat checks*). Unset, the job pings nothing |
| `BACKUP_VAULT_ADDR` | `http://vault:8200` on a host (set by `compose.yml`; [`key-store.md`](key-store.md)). Effective, with the token, only once the environment runs `VEREINO_KEY_STORE=vault` |
| `BACKUP_VAULT_TOKEN` | the `vereino-snapshot` token (policy `docker/vault/policies/vereino-snapshot.hcl`: `read` on `sys/storage/raft/snapshot` only, created in step 5 of the key-store setup). Set both Vault variables or neither: one without the other stops the job as a missing variable |
| `BACKUP_FILES_DIR` | `/attachments` on a host (set by `compose.yml`): the attachments volume, mounted read-only. Unset, the files archive is skipped (`backup.files.skipped`) |

The job refuses to start when a variable is missing (it logs the variable names, never their values) or when the
recipients file holds no `age1…` key, so it can never upload an unencrypted or unreadable dump.

### Logs and the alert

Every line the job prints is one JSON object; on a host it lands in the journal of `vereino-backup.service`. Its own
lines carry `"job":"backup:dump"`: a successful dump logs `"msg":"backup.dump.succeeded"` (object key, size in bytes,
copies pruned, duration); a failed one prints one line at level `error` with `"msg":"backup.dump.failed"` and a
`reason` (`missing-variable`, `no-recipient`, `dump-failed`, `upload-failed`, `list-failed`, `prune-failed`,
`unexpected`). The key-store snapshot adds `"msg":"backup.vault.succeeded"` (object key, size, copies pruned),
`"msg":"backup.vault.skipped"` (both Vault variables unset) or, at level `error`, `"msg":"backup.vault.failed"` with a
`reason` (`vault-unreachable` with the error name, `vault-refused` with the HTTP status, `vault-interrupted`,
`vault-encrypt-failed`, `upload-failed`, `list-failed`, `prune-failed`, `unexpected`); its operations line names the
step `vault-snapshot`. The files archive adds `"msg":"backup.files.succeeded"` (object key, number of files, size,
copies pruned), `"msg":"backup.files.skipped"` or, at level `error`, `"msg":"backup.files.failed"` with a `reason`
(`files-missing` — the volume is not mounted or not readable —, `files-archive-failed`, `upload-failed`, `list-failed`,
`prune-failed`); its operations line names the step `files-archive` unless an earlier step already failed. Any
failure exits 1. A healthy night therefore shows `backup.dump.succeeded`, `backup.vault.succeeded` and
`backup.files.succeeded` (VPS spec phase 4 exit gate): `journalctl -u vereino-backup --since today | grep succeeded`.

The alert is the **backup heartbeat check** of E18-S04 (#465, #519). At the end of every run the job writes one
operations line (`"signal":"vereino.ops.backup.succeeded"` or `"signal":"vereino.ops.backup.failed"` with the failed
`step`, the documented log filter) and, when `VEREINO_OPS_BACKUP_HEARTBEAT_URL` is set, pings `<url>` after a
successful run or `<url>/fail` after a failed one. The check alerts at once on a `/fail` ping and after 26 hours
without a success ping (period 1 day + grace 2 h, S15.5), which also catches a run that never started (a stopped
timer, a host that is down). A refused ping is logged as `"msg":"backup.heartbeat.failed"` and does not change the
exit code. Logs never hold a connection string, a credential, the heartbeat URL, a file path or row data; tool
messages are cut to their headline with URLs and passwords redacted.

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
- **No other copy of the Vault volume** (DD-K10): a volume or disk snapshot would keep deleted keys longer than 30
  days.

## Uploaded files

VPS spec DD-H15 and Q-H06 (#956). Without this step a lost host loses every uploaded file (photos, consents,
documents); the attachments volume `vereino_attachments` is saved every night with the database:

- **When:** in the same run, after the dump and the key-store snapshot, and only when `BACKUP_FILES_DIR` is set (on a
  host always: `/attachments`). It also runs when the dump or the snapshot failed, so one broken step does not cost the
  night's files.
- **How:** `tar -C /attachments -cf - .` streams straight into `age --encrypt` with the dump's recipients file (no
  unencrypted archive on a disk); the ciphertext is uploaded as `files/vereino-files-YYYY-MM-DD.tar.age` (UTC date of
  the run). The volume is mounted read-only into the job: the backup can never change a file.
- **Kept: 30 daily copies.** Only files named `vereino-files-YYYY-MM-DD.tar.age` in `files/` are ever deleted. A file
  erased in the app (a departure, a deleted club) survives in the archives for at most 30 days, like a deleted club's
  key in the snapshots.
- **When it fails:** `backup.files.failed`, exit 1, `<url>/fail`: the heartbeat alerts. `files-missing` means the
  directory is not there or not readable by the job's user (`node`, uid 1000): a Compose file without the mount.
  `files-archive-failed` with `tar` in `failed` means a file inside could not be read; the app writes its files with
  the default mode 0644, so look for a file someone copied in by hand.

## Owner setup (once per host)

1. Create the bucket at the second EU provider (P-4, owner action O-5) and an access key limited to it. Optionally add
   a lifecycle rule that deletes objects older than 400 days as a safety net; the job keeps its copies itself. Give
   each host its own `BACKUP_S3_PREFIX` (`staging`, `production`).
2. Create the key pair on a trusted machine: `age-keygen -o vereino-backup.key`. Store the whole file (it starts
   with `AGE-SECRET-KEY-1`) in the password managers of the owner and the second person, then delete the file.
3. Put the printed public key (`age1…`) on its own line in `docker/backup/age-recipients.txt` through a pull request.
   To rotate the key, add the new public key, keep the old private key until the last copy encrypted to it has
   expired (12 months), then remove the old public key.
4. On the host (after `host-setup.sh` and a first deploy, [`vps.md`](vps.md)): create the read-only database role
   `vereino_backup` (PostgreSQL's built-in `pg_read_all_data` is all `pg_dump` needs) and give it a password from the
   password manager at the `\password` prompt:

   ```bash
   sudo docker exec -it vereino-postgres-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
   #   CREATE ROLE vereino_backup LOGIN IN ROLE pg_read_all_data;
   #   \password vereino_backup
   ```

   Write `/etc/vereino/backup.env` from `deploy/vps/env/backup.env.example` (root, mode 0600) with the variables
   above, including `VEREINO_OPS_BACKUP_HEARTBEAT_URL` once the heartbeat check exists
   ([`monitoring.md`](monitoring.md) → *Owner checklist*), then:

   ```bash
   sudo systemctl enable --now vereino-backup.timer
   sudo systemctl start vereino-backup.service          # one run now
   journalctl -u vereino-backup -n 50 | grep -E 'succeeded|failed'
   systemctl list-timers vereino-backup.timer           # the next 02:30 UTC run
   ```

   Expect `backup.dump.succeeded`, `backup.files.succeeded` and (in vault mode) `backup.vault.succeeded`, and the
   heartbeat check's first success ping.
5. When the environment switches to `VEREINO_KEY_STORE=vault`, add `BACKUP_VAULT_TOKEN` to `/etc/vereino/backup.env`,
   run the job once by hand and check for `backup.vault.succeeded`.

## Staging drill key

Staging dumps use their own age key pair, so a staging drill never needs the production key. Owner decision of
2026-12-06 on #1240 (security finding M-15, #1223), reversing the 2026-12-05 decision on #855: the staging private
key is kept like the production one, **never in the account that runs the autonomous agents**. That account reads
untrusted issue and pull request text and holds the staging hosting token, and a staging dump can hold real contact
data (each pilot club's first administrator is the pilot coach's own address, [`clubs.md`](clubs.md)).

| | |
|---|---|
| Public key | the `age1…` line recorded here by the owner after the rotation on #1240; until then the 2026-12-05 key `age10wc5n2cl4tn3x65j299kstk4e75cfqylc9clap8x5rs52q45k5msvzjcpg`, retired: encrypt nothing new to it |
| Private key | the password managers of the owner and the second person, as for the production key. Never in a file, environment file or variable of the agents' account on the build host, and never next to a hosting token |
| Used for | staging dumps only: the staging backup job's recipients file (`BACKUP_AGE_RECIPIENTS_FILE` pointing at a file with this public key) and the staging restore drills |
| Never | in `docker/backup/age-recipients.txt` (the image's default, shared with production) or in any production setting: a production dump must stay readable only with the owner's key |

An agent may prepare a staging drill (build the image, start the scratch database, write the bucket file) and read
its output, but it never handles the private key. The decryption runs in an account the agents do not use (the
owner's own machine, or a separate account on the build host): there the owner writes the key from the password
manager into the drill's identity file (`chmod 600`), runs step 4 of the drill below as that account, and deletes
the file at once. `backup-restore.mjs` refuses an identity file that another account can read (any group or other
permission bit), before it contacts the bucket.

To rotate the key (also after any sign that it was read by an agent): generate a new pair with `age-keygen` on a
trusted machine, store the private key in both password managers, replace the public key in the staging recipients
file and in the table above through a pull request, and delete the staging copies encrypted to the old key.

## Restore drill (ENG-TEST-10)

Run it after the first deploy (E4 exit gate) and then every quarter, with an agent if useful. The restore never
contacts a database before the dump has been decrypted, so a wrong key changes nothing.

1. Note the start time (UTC).
2. Build the job image and start an empty PostgreSQL 17 on a private Docker network:

   ```bash
   docker build -t vereino-backup docker/backup
   docker network create backup-drill
   docker run -d --name drill-db --network backup-drill -e POSTGRES_PASSWORD=drill pgvector/pgvector:pg17-trixie
   ```

3. Put the private key from the password manager into a file readable only by you, for example
   `~/drill/identity.txt` (`chmod 600`; the restore refuses a key file another account can read), never in the
   account that runs the autonomous agents ([*Staging drill key*](#staging-drill-key)), and the bucket variables into `~/drill/bucket.env`
   (`BACKUP_S3_BUCKET=…` one per line, the same values as in the host's `/etc/vereino/backup.env`; never copy the
   file itself off the host, it holds the database credential).
4. Restore the newest daily copy (or a named one with `--object monthly/vereino-YYYY-MM.dump.age`):

   ```bash
   docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp --network backup-drill --env-file ~/drill/bucket.env \
     -v ~/drill:/keys:ro vereino-backup \
     node scripts/backup-restore.mjs --identity /keys/identity.txt --target postgres://postgres:drill@drill-db:5432/postgres
   ```

   It prints the object it restored and the row count of every table.

   Once the environment runs `VEREINO_KEY_STORE=vault`, restore the key store too, into a scratch Vault (never the
   production one), initialised with one throw-away share:

   ```bash
   docker build -t vereino-vault docker/vault
   docker run -d --name drill-vault --network backup-drill -e VAULT_API_ADDR=http://drill-vault:8200 vereino-vault
   docker exec drill-vault vault operator init -key-shares=1 -key-threshold=1   # prints the share and a root token
   docker exec -it drill-vault vault operator unseal                            # paste the share at the prompt
   ```

   Add the scratch root token to `~/drill/bucket.env` as `BACKUP_RESTORE_VAULT_TOKEN=…` (a token is never an argument)
   and add `--vault-target`:

   ```bash
   docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp --network backup-drill --env-file ~/drill/bucket.env \
     -v ~/drill:/keys:ro vereino-backup \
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

   Restore the uploaded files too with `--files-target`, into an empty or missing directory of a writable mount
   (here `~/drill-files`), as your own user so the files belong to you:

   ```bash
   mkdir ~/drill-files
   docker run --rm --network backup-drill --env-file ~/drill/bucket.env -v ~/drill:/keys:ro \
     -v ~/drill-files:/restore --user "$(id -u):$(id -g)" -e HOME=/tmp vereino-backup \
     node scripts/backup-restore.mjs --identity /keys/identity.txt --target postgres://postgres:drill@drill-db:5432/postgres \
     --files-target /restore/files
   ```

   The archive of the dump's night (or the first later one; `--files-object files/vereino-files-YYYY-MM-DD.tar.age`
   names another) is downloaded and decrypted **before** the database is contacted and unpacked after the database
   restore; one JSON line reports it (`"msg":"backup.files.restored"` with the object and the number of files, or
   `"msg":"backup.files.restore.failed"` with a `reason`: `target-not-empty`, `target-not-a-directory`, `no-archive`,
   `download-failed`, `decrypt-failed`, `unpack-failed`). A target that is not empty is refused before anything is
   downloaded, so a restore never mixes with or overwrites files. Compare the number of files with the host:
   `sudo find /var/lib/docker/volumes/vereino_attachments/_data -type f | wc -l`.

   After the restore the scratch Vault holds the production keyring and tokens: its own root token no longer works,
   and once it seals (it may do so right after the restore, and does on every restart) only two production shares
   unseal it. Read with a production token (the key-admin token from the password manager), point a scratch app at
   the scratch database and Vault and run `yarn mercato foundation encryption-keys verify --all` (J-K03). Remove the
   scratch Vault with the rest of the drill in step 6 (`docker rm -f -v drill-vault`).
5. Compare with the host without taking its database URL off the host: on the host, run the counts in the serving
   release's backup image, on the internal network, with the backup role of `backup.env`:

   ```bash
   hex=$(sudo cat /var/lib/vereino/state/current | sed 's/^sha256://')
   backup=$(sudo sed -n 's/^backup=//p' /var/lib/vereino/releases/"$hex")
   sudo docker run --rm --network vereino_internal --env-file /etc/vereino/backup.env ghcr.io/wladku/vereino-backup@"$backup" \
     sh -c 'node scripts/backup-restore.mjs --counts-only --target "$DATABASE_URL"'
   ```

   Counts may only differ by what was written since the dump (its date is in the object name); a table missing or far
   off is a failed drill.
6. Note the end time, then remove the drill: `docker rm -f drill-db && docker network rm backup-drill`, and delete
   `~/drill` and `~/drill-files`.
7. Append a record to `docs/ops/restore-drills.md` (create it with the template below on the first drill). A drill
   over the RTO target, or a failed one, also opens an action item with an owner and a date.

For a real restore after data loss on a host that still runs, follow the production restore of S15.7: maintenance
on, restore into a new, empty database on the same PostgreSQL with the same command, point `DATABASE_URL` of
`/etc/vereino/app.env` at it, redeploy the serving release, then reconcile Stripe, webhooks and e-mails from the
restore point. When the host itself is gone, rebuild it: [*Rebuilding a lost host*](#rebuilding-a-lost-host-j-h04-drill-h01).

## Rebuilding a lost host (J-H04, DRILL-H01)

VPS spec J-H04 and DRILL-H01: the host does not come back (uptime and heartbeat alerts, [`incident.md`](incident.md)
→ *Host lost*). RTO target ≤ 4 hours, RPO up to 24 hours. The drill runs this on a second, temporary VPS from the
staging host's backups (spec phase 4 exit gate), and again for production before its first real club data (phase 6).

1. Note the start time (UTC). The owner orders a new VPS of the same plan; a maintainer runs `host-setup.sh` and puts
   the secrets from the password manager into `/etc/vereino/` ([`vps.md`](vps.md); `deploy.conf`, `app.env`,
   `vault.env`, `backup.env`, `postgres.env`, `redis.env`, `caddy.env`, `host-check.env`).
2. Deploy the release that served before the loss (its digest is the last successful `deploy-*` run of
   `.github/workflows/deploy.yml`): `sudo vereino-deploy deploy <digest>`. The stack starts with an empty database,
   an empty Vault and an empty attachments volume.
3. Stop what writes and empty the database the first deploy migrated, so the dump restores into a clean one:

   ```bash
   sudo docker stop vereino-app-blue-1 vereino-app-green-1 vereino-worker-1
   sudo docker exec vereino-postgres-1 sh -c \
     'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
   ```

4. Put the age identity from the password manager into `/root/restore/identity.txt`, owned by the app's user and
   readable only by it (`sudo chown 1001:1001 /root/restore/identity.txt && sudo chmod 400 /root/restore/identity.txt`,
   folder `/root/restore` mode 0711: the restore runs as uid 1001 and refuses a key file another account can read),
   and the restore's two values into `/root/restore/restore.env` (root, mode 0600; `sudo` drops your shell's
   environment, so nothing is passed with `-e`): `RESTORE_DATABASE_URL=` the app's `DATABASE_URL` from `/etc/vereino/app.env` (the database owner;
   the read-only backup role cannot restore), and `BACKUP_RESTORE_VAULT_TOKEN=` a token of the new, freshly initialised
   Vault ([`key-store.md`](key-store.md)). Then restore database, key store and files in one run, as the app's user
   (uid 1001) so the app can write into the attachments volume again (`hex` and `backup` as in step 5 of the drill):

   ```bash
   c=$(sudo docker create --network vereino_internal --env-file /etc/vereino/backup.env \
     --env-file /root/restore/restore.env -v /root/restore:/keys:ro -v vereino_attachments:/restore/files \
     --user 1001:1001 -e HOME=/tmp ghcr.io/wladku/vereino-backup@"$backup" \
     sh -c 'node scripts/backup-restore.mjs --identity /keys/identity.txt --target "$RESTORE_DATABASE_URL" \
       --vault-target http://vault:8200 --files-target /restore/files')
   sudo docker network connect vereino_egress "$c"   # `internal` has no route out; the bucket is outside
   sudo docker start -a "$c"; sudo docker rm "$c"
   ```

   The files target is the empty attachments volume itself; a volume that is not empty is refused before anything is
   downloaded. Create the backup role again (it is a role, not part of the dump: *Owner setup* step 4), then delete
   `/root/restore`.
5. Redeploy the same digest (`sudo vereino-deploy deploy <digest> --allow-older`, from a local `sudo` shell) so the app
   and the worker start against the restored data; the owner unseals Vault with two production shares (it is always
   sealed after a start on the host, VPS spec DD-H19; [`key-store.md`](key-store.md) → *Unseal after a start*); run `yarn mercato foundation encryption-keys verify --all` in the app container and
   `node scripts/smoke.mjs https://<host>` from a workstation.
6. Move the A records of the instance host and `*.` of the club domain (TTL 300 s) to the new address. Caddy obtains
   certificates again on first visit, within the TLS gate's limit (DD-H05); restoring Caddy's certificate volume is
   not built yet (follow-up of #956), so a large club count spreads its first visits over the week.
7. Note the end time and append the record to `docs/ops/restore-drills.md` (template below) with the measured RTO; a
   drill over 4 hours opens an action item.

### Drill record template

```markdown
## Drill YYYY-MM-DD

| | |
|---|---|
| Run by | <name> (with <agent>, if any) |
| Backup restored | <object key> (dump time <YYYY-MM-DD HH:MM> UTC) |
| Key-store snapshot | <vault/… object key, or "not in vault mode"> — `encryption-keys verify --all`: <result> |
| Uploaded files | <files/… object key> — <n files restored>, host count <n> |
| Where | <scratch containers on a workstation / fresh VPS (DRILL-H01)> |
| Started / restored / verified (UTC) | <HH:MM> / <HH:MM> / <HH:MM> |
| RTO measured | <minutes> (target ≤ 60; ≤ 240 onto a fresh VPS) |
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
   adds its entry). A keyed lookup hash (`v2:…`, such as `users.email_hash`) differs too when the scratch database has
   another `LOOKUP_HASH_PEPPER` (unset: `TENANT_DATA_ENCRYPTION_FALLBACK_KEY`) than the source: the restore computes it
   again with the target's pepper, so sign-in works there. That difference is expected when the value it hashes
   (`users.email`) is equal in both archives.
5. Remove the scratch database and `~/drill`, and append a record to `docs/ops/restore-drills.md` with the template
   above (backup restored = the archive's file name, RTO = time to step 4).
