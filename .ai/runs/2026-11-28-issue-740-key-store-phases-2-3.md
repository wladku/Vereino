# Run: #740 key store, phases 2 and 3

- **Goal and trigger:** cezar task f1b62316 (`issue.labeled` `cezar` on #740, 2026-11-28). Build phases 2 and 3 of
  `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md` per the owner decision of 2026-11-28 on #740 (build now
  against Vault in a Docker container; standing up Vault on staging and production stays with the owner).
- **Issue / spec / branch:** #740 · key-store spec · `feat/issue-740-key-store-per-club-keys`
- **Skill:** `om-auto-fix-issue` (feature route, spec already merged in #803, phase 1 in #826).

## Steps

1. Claimed #740 (assignee, `in-progress`, 🤖 claim comment naming this run).
2. Read the spec, phase 1 (`docker/vault/`, `docs/ops/key-store.md`, boot check), the installed platform KMS
   (`@open-mercato/shared/lib/encryption/kms.ts`, `tenantDataEncryptionService.ts`, `subscriber.ts`, 0.9.0) and the
   harness (`packages/app/scripts/vereino-ephemeral.mjs`).
3. Delegated (cezar child task e5f9a0ae, own worktree and branch `feat/issue-740-vault-snapshot-backup`): the Vault
   snapshot in `scripts/backup-dump.mjs` and its restore in `scripts/backup-restore.mjs`, unit tests, `backups.md`.
   Its branch had forked from a newer `main` (OM 0.10.1 upgrade #887), so only its own commit cf6b91ba was
   cherry-picked (b2d2bdfb); `yarn test:scripts` re-run here: 771/771, 100 % coverage. Child's deviation accepted: the
   default snapshot of a restore is the first one dated on/after the dump's day (later ones lack keys of clubs deleted
   after the dump).
4. Built `foundation/lib/key-store.ts` (pure rules, 100 % unit coverage), `services/key-store.ts` (Vault KV v2 client),
   `services/encryption-guard.ts` (DD-K12), `services/encryption-keys.ts` + `cli.ts` (`encryption-keys
   status|import-derived|verify`), the DD-K11 listing and verify queries in `data/queries.ts`, error code
   `key_store_unavailable` (en/pl), `delete-club` step 5 (`club_core/services/offboarding-cli.ts`, audit context).
5. Harness: `scripts/vereino-ephemeral-vault.mjs` starts Vault from the image pinned in `docker/vault/Dockerfile` with the
   production `vault.hcl` and entry script, initialises it like the runbook and runs the app in `vault` mode
   (`VEREINO_IT_KEY_STORE=derived` opts out). Smoke-tested against Docker: policies behave as designed (app token
   create/read only, overwrite and delete 403; key-admin delete 204, read afterwards 404).
6. Integration specs TEST-K01–TEST-K05; TEST-M07 updated (operator token, `encryptionKey: "deleted"`, the restore
   checked through the key store in vault mode).
7. Docs: `key-store.md` (state, commands, cutover, fail-closed writes, key deletion, upstream gaps), `clubs.md`,
   `backups.md` (restore caveat), `key-inventory.md`, ASVS V11.1/A-3, `AGENTS.md` (DD-K11), `BACKWARD_COMPATIBILITY.md`,
   `.env.example`, spec status line (remaining owner step) and changelogs, lessons.

## Decisions

- **DD-K12 guard placement.** The platform registers its encryption subscriber at the end of `createRequestContainer`,
  after every module DI registrar, and MikroORM runs subscribers in registration order. A guard registered from
  `foundation/di.ts` would therefore run *before* encryption and see plaintext. The guard registers a small installer
  subscriber whose `beforeFlush` appends the real guard on first flush (after the encryption subscriber), so the guard
  sees what will be written.
- **Fail-closed proven in a fresh process.** An app process may hold a club's key in the platform's 15-minute cache and
  keeps encrypting correctly during a short outage; TEST-K05 proves the refusal with a shell command (fresh process)
  and asserts the app never stores plaintext (503 or ciphertext).
- **TEST-K05 and TEST-K03 do not stop the container or revoke the running app's token**: the suite's app keeps running
  after them. Sealing Vault and withdrawing the `vereino-app` policy give the same answers (503 / 403).
- **Restore after a deletion in vault mode.** The platform keeps a destroyed key in each process's cache for up to 15
  minutes and refuses (fails closed, WRONG_KEY) the restored club's writes until then; there is no cross-process
  invalidation. Documented (restart after such a restore) and listed upstream. TEST-M07 first waited the cache out
  (passed, 15.3 min); that would have added ~15 minutes to its CI shard and slowed the merge train, so in vault mode it
  now proves the restore through the key store (`encryption-keys verify --club`, the restored person's names decrypt
  under the new Vault key) instead of an app sign-in; derived mode keeps the sign-in check.
- **`verify` of a deleted tenant** uses the instance's maps (its own were deleted with it).
- **No conditional skips** (`yarn guard`): the key-store specs fail when run without the runner's Vault.
- **Upstream issues (DD-K07) are listed, not filed**: filing on the Open Mercato tracker is an outward action left to
  the owner (`key-store.md` → *Upstream*).

## Files changed

- `packages/app/src/modules/foundation/`: `lib/key-store.ts` (+ test), `services/key-store.ts`,
  `services/encryption-guard.ts`, `services/encryption-keys.ts`, `cli.ts`, `data/queries.ts`, `di.ts`, `index.ts`,
  `lib/error-codes.ts` (+ test), `i18n/en.json`, `i18n/pl.json`.
- `packages/app/src/modules/club_core/`: `services/offboarding-cli.ts`, `commands/offboarding.ts`.
- `packages/app/scripts/vereino-ephemeral-vault.mjs` (new), `vereino-ephemeral.mjs`, their tests.
- `scripts/backup-common.mjs`, `backup-dump.mjs`, `backup-restore.mjs`, `packages/app/scripts/__tests__/backup*.test.mjs`,
  `docker/backup/Dockerfile` (child task).
- `packages/app/.ai/qa/tests/`: `_fixtures/key-store.ts`, `foundation/TEST-K01/K03/K04/K05-*.spec.ts`,
  `club_core/TEST-K02-key-deletion.spec.ts`, `club_core/TEST-M07-…` (updated).
- Docs: `docs/ops/key-store.md`, `clubs.md`, `backups.md`, `deploy.md`, `docs/compliance/key-inventory.md`,
  `asvs-checklist.md`, `AGENTS.md`, `BACKWARD_COMPATIBILITY.md`, `packages/app/.env.example`.
- Spec status line, two changelog files, lessons `module-di-subscribers-run-before-platform-encryption`,
  `testcontainers-copy-keeps-checkout-file-mode`, update of `next-start-fills-unset-env-from-dotenv`.

## Commands and results

- `yarn workspace @vereino/app jest src/modules/foundation/lib/__tests__/key-store.test.ts --coverage` → 100 %.
- `yarn test:scripts` → 771/771, all files 100/100/100.
- `yarn test` → 2446/2446 (first run failed: `error-codes.test.ts` lists every code; added `key_store_unavailable`).
- `yarn test:integration:vereino --filter <id>`, one id per run:
  - TEST-K01-two-club-keys: first run failed — `Refusing to start: TENANT_DATA_ENCRYPTION_FALLBACK_KEY must not be set
    when VEREINO_KEY_STORE=vault` (`.env` refilled the deleted variable; fixed by setting it empty) → passed.
  - First Vault smoke failed: `Log stream ended and message "/\[vereino-vault\] Vault is not initialised/" was not
    received` (files copied with mode 0600 under umask 077; fixed with explicit modes).
  - TEST-K05 failed once: the CLI prints the translated message, not the code (assert via `uiText`) → passed.
  - TEST-K02 failed once: `status: "refused"` on the dry run (`tables_not_covered`: the test's copy table had a
    `tenant_id` column; copy kept in memory) → passed.
  - TEST-M07 failed once: `500 … Refusing to re-encrypt a value sealed under a different key` after the restore (app
    key cache, see Decisions) → passed waiting out the cache (15.3 min) → reworked → passed (41 s).
  - TEST-K01, K02, K03, K04, K05, M07: all passed on the final code.
- `yarn guard` → first run blocked on five `test.skip(!HAS_VAULT…)`; replaced by a failing expectation → "No blocking
  findings" (warning: `AGENTS.md` changed).
- `yarn verify` → `all 24 step(s) passed`.
- Platform check: `@open-mercato/shared` 0.10.1 (on `main` since #887) has the same `kms.ts`, `container.ts` and the
  same encrypt path (`TenantEncryptionSubscriber.encrypt`, `encryptEntityPayload`); `git merge-tree` with `origin/main`
  is clean.

## Open problems

- **Owner:** stand up Vault on staging and production (phase 1 exit gate), then the cutover, the backup variables and
  the restore drill (`docs/ops/key-store.md` → *Cutover*). The second club's real data waits for that.
- Upstream issues of DD-K07 are listed in `key-store.md` → *Upstream*, not filed (outward action, owner).
- The guard covers unit-of-work writes only (no native writes, upserts, custom fields, query-index documents).
- `backup-drill.e2e.mjs` (`yarn test:backup`) does not cover the Vault snapshot yet (child's suggestion).

## Next steps

PR review; after merge the owner's environment work above; then AC-K02/AC-K04/AC-K05 production evidence.
