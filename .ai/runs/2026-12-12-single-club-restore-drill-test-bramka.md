# Run: single-club restore drill of `test-bramka` (#852)

- **Trigger:** cezar `quick-task` run `45bd3f38`, owner request 2026-12-12 (E22 staging exit gates, #852).
- **Runbook:** `docs/ops/backups.md` → *Single-club restore drill*.
- **Branch:** `docs/restore-drill-test-bramka-2026-12-12` from `origin/main` at `7e82ee83e`.
- **Scope:** scratch PostgreSQL on the build host only; nothing ran against Railway staging, production, the sandboxes
  or a dev database. The club stays on staging (its deletion notice runs until 2027-01-08; owner's step).
- **Result:** passed. Record in `docs/ops/restore-drills.md` → *Drill 2026-12-12 (single club)*.

## Steps

1. 20:29:22 UTC start. Duplicate guard: no other queued or running run of this task. Archive
   `/home/wkuc/drill/test-bramka-export-2026-12-12.zip`: 70 346 bytes, `sha256sum` =
   `c116574bea48b8eb59570979c19fc66fff1f0886253da3048fd6d1ffb6b8a6fb`, as given.
2. Scratch `pgvector/pgvector:pg17-trixie` container `drill-852-pg` (volume `drill-852-pgdata`, random localhost
   port, database `staging`, random password). Env file in a private `mktemp` directory: `DATABASE_URL` of the
   scratch database, `VEREINO_KEY_STORE=derived`, `TENANT_DATA_ENCRYPTION_FALLBACK_KEY=$(openssl rand -base64 32)`;
   no `VAULT_*`, no `.env` in the worktree. `yarn generate`, then `yarn db:migrate`: all modules migrated (20:29:52;
   the usual query_index "could not queue the reindex" notice, as the CLI migrator has no DI).
3. `yarn mercato club_core restore-club --in … --dry-run` (20:29:59): `status: "dry-run"`, 24 tables, 1 053 rows,
   `files: 0`. Without `--dry-run` (20:30:06): `status: "restored"`, the same rows per module: `entities` 47,
   `foundation` 20, `club_core` 1, `people` 2, `groups` 9, `activities` 5, `directory` 2, `auth` 24, `audit_logs` 625,
   `dictionaries` 10, `dashboards` 3, `notifications` 4, `communication_channels` 1, `integrations` 296,
   `scheduler` 4.
4. `yarn mercato foundation encryption-keys verify --club test-bramka`: `status: ok`, `mode: derived`, rows 628,
   decrypts 628, `fails: 0`, `plaintext: 0`.
5. `export-club --slug test-bramka --out /home/wkuc/drill/check.zip` (20:30:15): `status: "exported"`, `files: 0`,
   `missingFiles: []`, `audit_logs` 626.
6. Comparison: both archives unpacked into private directories; a Python script (run with `-I` from its own
   directory) parsed every `data/<module>.json`, matched rows by `id` and compared every column. 30 files on both
   sides, 154 tables, 1 053 source rows. Differences:
   - `audit_logs.action_logs`: one more row, `6d35c23f-…`, "Restore the club data" (`club_core.club_settings`,
     20:30:06) — expected.
   - `auth.users.email_hash` of user `a56cd3c4-…`: different `v2:` value. `email` is equal in both; the check value
     equals `v2:` + HMAC-SHA-256(lower(trim(email))) under the scratch `TENANT_DATA_ENCRYPTION_FALLBACK_KEY`, which is
     the lookup pepper when `LOOKUP_HASH_PEPPER` is unset (`@open-mercato/shared/lib/encryption/aes.ts`,
     `resolveLookupPepper`). The restore computed the hash again for the target, so sign-in lookups work there; the
     source value is staging's keyed hash. Expected and correct, but the runbook did not name it.
   - Manifest: `exportedAt`, `checksums` and `tables` (row counts) differ, following from the above.
7. 20:31:00: container and volume removed, `/home/wkuc/drill` (both archives) and the private temp directories
   (env file, unpacked archives, script) deleted.

## Decisions

- The `email_hash` difference is not a failed drill: it is the keyed lookup hash following the target's pepper, not
  data loss; the e-mail itself is equal. Added one sentence to step 4 of the runbook in `backups.md` so the next drill
  expects it. No bug issue filed.
- Index rebuild (`query_index rebuild-all`, `search reindex`) and an app serving the club were not part of the drill's
  steps and were not run.

## Files changed

- `docs/ops/restore-drills.md` — drill record.
- `docs/ops/backups.md` — step 4 of the single-club drill names the keyed lookup hash difference.
- `.ai/runs/2026-12-12-single-club-restore-drill-test-bramka.md` — this log.

## Next steps

- Owner: delete `test-bramka` on staging after its notice (2027-01-08).
