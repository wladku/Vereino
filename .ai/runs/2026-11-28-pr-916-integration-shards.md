# Run: PR #916 — all eight integration shards red

- **Goal and trigger:** cezar task 0b739748 (`om-auto-fix-pr`), 2026-11-28: CI run 46176255305 of PR #916 (#740 key
  store phases 2–3) failed every `integration` shard; read the logs, fix the cause, merge `main`, push to
  `feat/issue-740-key-store-per-club-keys` without rewriting history; never merge.
- **Issue / PR / branch:** #740 · #916 · `feat/issue-740-key-store-per-club-keys` (worked on a detached HEAD, pushed with
  `git push origin HEAD:feat/issue-740-key-store-per-club-keys`).

## Steps

1. Downloaded the eight shard logs (`gh api repos/…/actions/jobs/<id>/logs`). 33 spec files failed; all but two UI
   follow-on failures were 503 `key_store_unavailable` from the DD-K12 guard: `audit_logs:action_log` on undo (fields
   `command_payload`, `snapshot_before`, `snapshot_after`, `changes_json`, `context_json`) and `people:person`
   (`first_name`, `last_name`) in the `people life-cycle` erasure step. No Vault errors in the logs.
2. The branch had never run CI on Open Mercato 0.9.0; CI tested the merge with `main`, which had moved to Open Mercato
   0.10.1 and MikroORM 7 (#887). Merged `origin/main` into the branch (no conflicts).
3. Reproduced locally (`yarn test:integration:vereino --filter TEST-L07`, Vault mode) and instrumented the guard's
   refusal branch (temporary, removed): the refused flush was an *update* of the source action log from a Vereino
   `undo` (atomic replay, `ctx.transactionalEm`); entity values were decrypted objects, the baseline ciphertext, and the
   entity carried snake_case alias keys beside the properties.
4. Root cause 1 (platform, 0.10.1): `ActionLogService.decryptEntries` assigns decrypted values *and* snake_case aliases
   onto the managed log; the platform encryption subscriber's `findKey` picks the alias, seals it and leaves the JSON
   property plaintext. Without the guard that flush would write those columns unencrypted.
5. Root cause 2 (guard): the erasure clears names to `''`; the platform seals it as `<iv>::<tag>:v1`, which
   `isEncryptedPayloadShape` rejects (empty ciphertext segment), so the guard called a sealed value plaintext.
6. Fix: `registerEncryptionAliasCleanup` (foundation `di.ts`, runs before the platform encryption subscriber) drops own
   keys that alias a mapped property (`strayAliasKeys`); `unencryptedWrites` skips `''` and accepts the sealed empty
   string (`isSealedEmptyString`); `checkStoredValue` (`encryption-keys verify`) accepts it too. Unit tests keep
   `key-store.ts` at 100 %.
7. Ran every spec CI named locally, one per run (first with a build, the rest `--no-build`), plus the specs this PR added.

## Decisions

- The alias cleanup runs in every key-store mode: the platform would write the same plaintext in `derived` mode; the
  cleanup only removes keys that are no mapped property, so nothing persisted changes except that the columns are
  sealed. No Vereino code reads the snake_case aliases (`grep` over `src`).
- The guard is not loosened beyond the exact empty envelope; any other non-envelope value is still refused.

## Files changed

- `packages/app/src/modules/foundation/services/encryption-guard.ts`, `foundation/di.ts`, `foundation/lib/key-store.ts`,
  `foundation/lib/__tests__/key-store.test.ts`
- `packages/app/.ai/qa/tests/_fixtures/club.ts` (`mercato(args, env)`),
  `packages/app/.ai/qa/tests/training/TEST-O14-library-isolation-offboarding.spec.ts` (operator token for `delete-club`)
- `.ai/specs/changelog/2026-11-26-vereino-key-store-and-key-inventory/2026-11-28-pr-916-om-0-10-1-guard-fixes.md`
- `.ai/lessons/decrypted-action-log-aliases-leave-json-columns-plaintext.md`,
  `.ai/lessons/sealed-empty-string-has-an-empty-ciphertext-segment.md`, this run log

## Commands and results

- Before the fix (merge with `main`, Vault mode): `yarn test:integration:vereino --filter TEST-L07` → TEST-L07
  `expect(job.counts.namesErased).toBe(1)` received 0; TEST-L08 `Expected: 200 Received: 503`
  `{"code":"key_store_unavailable"}`.
- `yarn jest src/modules/foundation/lib/__tests__/key-store.test.ts --coverage` → 25 passed, `key-store.ts` 100 % lines,
  branches, functions, statements.
- After the fix, one spec file per run (first with a build, then `--no-build`), all passing: TEST-L07 (3),
  E02-S02 (6), E02-S03 (7), E02-S04 (2), ISSUE-588, ISSUE-899, TEST-009 (3), TEST-018, TEST-027 (4), TEST-048,
  TEST-051 (2), TEST-086, TEST-A03, TEST-A05, TEST-A13, TEST-C14, TEST-F01, TEST-I02, TEST-I08, TEST-J11 (2), TEST-L03 (3),
  TEST-L06, TEST-L17, TEST-L21, TEST-L22, TEST-L23, TEST-L24, TEST-M07-session-cancellation, TEST-O03, TEST-R06, TEST-T07,
  TEST-T08 (2), TEST-O14; this PR's TEST-K01–TEST-K05 and TEST-M07-club-export-delete-restore.
- TEST-O14 first failed after the guard fix with `refused, nothing was written: delete-club / key_store_token_missing`
  (CI showed the same): the spec, from `main`, ran `delete-club` without the operator token this PR requires in `vault`
  mode. It now passes `VAULT_ADMIN_TOKEN` as TEST-M07 does (`mercato(args, env)` in `_fixtures/club.ts`).
- One local slip: a second sequential batch started while the first was still running, so TEST-T08, TEST-O14 and
  TEST-K01 failed with "Another Open Mercato production server is already running"; rerun alone, all three passed.
- `yarn typecheck`, `yarn typecheck:qa`, `yarn lessons:check`, `yarn format:check`, `yarn spec-changelogs:check`: pass.
  `yarn verify`: first run failed at `lint` (`@typescript-eslint/no-dynamic-delete` on the alias cleanup, now
  `Reflect.deleteProperty`); `yarn verify --from lint`: all 20 steps passed.

## Open problems / next steps

- Upstream: `ActionLogService.decryptEntries` should decrypt a detached copy (or re-baseline) and not add aliases;
  `isEncryptedPayloadShape` should accept the empty envelope. Worth an Open Mercato issue.
