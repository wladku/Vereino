# Run: #855 phase E4 exit gate on staging (third attempt)

- **Trigger:** cezar `vereino-issue` run `21217f31`, issue #855 relabelled `cezar` after the owner replaced the Railway
  token (owner comment 2026-12-05 21:21Z).
- **Spec:** `.ai/specs/2026-10-21-engineering-standards-and-patterns.md` (ENG-AC-08…10, ENG-TEST-08…13).
- **Branch:** `docs/issue-855-phase-e4-exit-gate` (carries the logs of the two earlier attempts, `…-live.md` and
  `…-live-2.md`).
- **Scope (owner decisions 2026-11-27 and 2026-12-05):** staging only, night window 01:00–05:00 Europe/Warsaw
  (00:00–04:00 UTC), pilot data untouched, never production, the restore goes into a scratch PostgreSQL on the build
  host.

## Steps

1. Duplicate guard: runs `1e59b8c8` and `b012ce69` of #855 are `done`; continued. Claimed #855 (assignee,
   `in-progress`, claim comment 7445701344).
2. Railway access, 21:28Z: `railway status` with `~/.config/vereino/railway-staging.env` names project `vereino`,
   environment `staging`; services `app`, `worker`, `Postgres` (`pgvector/pgvector:pg17-trixie`, volume), `Redis`
   (`redis:8.2`, volume). The app runs `sh ./scripts/railway-predeploy.sh` as pre-deploy command and `/api/healthz` as
   health check. The project token cannot open `railway ssh` (`Unauthorized`), staging has no TCP proxy on Postgres and
   no backup cron service, so the nightly off-site dump does not exist on staging yet.
3. ENG-TEST-11, 2026-12-05T21:32Z: `node scripts/smoke.mjs https://app.staging.vereino.org` → `PASS health` (200),
   `PASS sign-in page`, `PASS security headers` (CSP, Referrer-Policy, X-Content-Type-Options, X-Frame-Options,
   Permissions-Policy, HSTS), `SKIP no-store` (no staging smoke account); `smoke: passed`, exit 0.
4. Staging drill key pair (owner decision 2026-12-05 21:00Z): `age-keygen` in the locally built backup image; private
   key as `BACKUP_AGE_IDENTITY_STAGING` and public key as `BACKUP_AGE_RECIPIENT_STAGING` in
   `~wkuc/.config/vereino/railway-staging.env` (mode 600). Public key
   `age10wc5n2cl4tn3x65j299kstk4e75cfqylc9clap8x5rs52q45k5msvzjcpg`. It is not added to
   `docker/backup/age-recipients.txt`: that file is shared with production, whose dumps must stay readable only with
   the owner's key.
5. Dump path rehearsal (local only): with no SSH and no TCP proxy, the dump is taken inside staging by a temporary
   service built from `docker/backup/Dockerfile` (the real job image) that runs `rclone serve s3` on a local folder and
   then the real `scripts/backup-dump.mjs` against it; the build host's restore reads the ciphertext through that
   service's temporary public domain with the real `scripts/backup-restore.mjs`. Rehearsed against two local
   PostgreSQL 17 containers: `backup.dump.succeeded` (`staging/daily/vereino-2026-12-05.dump.age`), restore printed
   `public.t 500`, `1 tables`. Containers, network and keys of the rehearsal removed.

## Decisions

- **Dump transport:** a temporary staging-only service (created with the staging `environmentId`; staging is a fork,
  so the service exists only there) is the least intrusive way to run `pg_dump` next to the database: no public
  PostgreSQL port, the database credential stays a Railway reference, and only age ciphertext leaves Railway, behind a
  random S3 key pair. The service and its domain are deleted right after the restore.
