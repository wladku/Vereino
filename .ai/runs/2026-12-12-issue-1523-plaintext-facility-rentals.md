# Run: issue #1523, plaintext values in a club's facility rentals after the staging Vault cutover

- **Trigger**: cezar `vereino-issue` run `97a5324f-f652-462d-a4db-1e8cdd955349` (label `cezar` on #1523, 2026-12-12).
- **Issue**: #1523 (owner-filed, `bug`, `priority-low`, `risk-low`). No spec; a bug fix (`direct`).
- **Branch**: `fix/issue-1523-plaintext-values-facility-rentals`.

## Goal

`encryption-keys verify` on staging found 4 plain rows in `facilities:rental` and 1 in `facilities:rental_series` of
one club, whose maps were complete. Find why the pre-deploy `sync-maps` did not encrypt them, fix the cause with a
regression test, and document the one-off staging repair (owner runs it; nothing against staging from the agent).

## Steps

1. Duplicate guard: no other queued/running run for #1523. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read the write paths of rentals and series (`commands/rental-series.ts`, `commands/rentals.ts`, the erasure and
   reschedule paths): every write of an encrypted column goes through the unit of work; the only native writes set
   null. Read the platform's encryption subscriber, the policy lookup and `buildEncryptionMapBackfillSql`.
3. Probe (integration, the first version of `ISSUE-1523-rental-encryption`): a season series of 4 dates with contact,
   purpose, notes and billing details, then `cancel-from`, in a fresh club. Result: every stored value sealed
   (`PROBE after create {"rentals":[],"series":[]}`, same after cancel-from). Today's write paths are not the cause.
4. Cause in the sync: `syncTenantEncryptionMaps` encrypts only the values of the fields its own plan adds. A map
   completed by anything else (the facilities backfill migrations of #1243/#1244 via `buildEncryptionMapBackfillSql`,
   `entities seed-encryption`, the platform's map seeding of a new organization, a restore before #1440) leaves the sync
   nothing to add, so plain values written before stay plain on every deploy. `verify` reports them, nothing repairs
   them. The exact historical write on staging cannot be recovered from the repository (no staging access by design).
5. Fix: the pre-deploy step runs `sync-maps --all --reencrypt` (encrypts every plain value of every declared field of a
   tenant with live maps). To keep that cheap on every deploy, `tenantRowsWithValues` now reads only rows whose value
   columns hold something that is no ciphertext (`plainValueCondition`, `SEALED_VALUE_PATTERN` in
   `foundation/lib/encryption-map-sync.ts`); a sealed empty string is skipped, never sealed again.
6. Regression test `ISSUE-1523-rental-encryption`: series written sealed; the series and two dates put back in plain
   text under complete maps (the staging state); `verify` shows 2 + 1 plaintext; a plain `sync-maps` finds nothing
   (the gap); the pre-deploy step's own sync line (read from `scripts/vereino-predeploy.sh`, `--all` aimed at the
   tenant) shows the repair in a dry run, then encrypts; `verify` shows 0; the staff API returns the same values; a
   second run finds nothing.

## Decisions

- Pre-deploy `--reencrypt` instead of changing the default of `sync-maps`: no CLI contract change, the owner's
  documented one-off repair stays the same command, and restore keeps its plain sync (it seals every row it writes).
- No migration, no dependency, no contract change (`tenantRowsWithValues` is module-internal).
- The SQL pattern uses `"{0,1}`, not `"?`: `em.execute` binds every `?` as a parameter (caught by the unit test).

## Files changed

- `scripts/vereino-predeploy.sh` (`--reencrypt`)
- `packages/app/src/modules/foundation/lib/encryption-map-sync.ts` (+ unit tests)
- `packages/app/src/modules/foundation/data/queries.ts`, `services/encryption-map-sync.ts`
- `packages/app/.ai/qa/tests/facilities/ISSUE-1523-rental-encryption.spec.ts`
- `docs/ops/deploy.md`, `docs/ops/key-store.md`, `docs/ops/clubs.md`
- `.ai/lessons/new-encryption-map-reaches-existing-tenants-at-deploy.md` (updated)

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1523` (probe): 1 passed (1.7m), every value sealed.
- `yarn jest src/modules/foundation/lib/__tests__/encryption-map-sync.test.ts`: first run failed
  (`Expected substring: not "?"`), fixed the pattern, then 13 passed.
- `yarn lessons:check`: valid.
- `yarn test:integration:vereino --filter ISSUE-1523` (regression): first build failed on the unit test's types
  (`error TS2345: Argument of type 'string | null' is not assignable to parameter of type 'string'`), fixed; then failed
  on `rows: 4` (received 6: `publicPitch` books two rentals of its own), relaxed to the plaintext counts; then
  1 passed (1.9m).
- `yarn test:integration:vereino --filter ISSUE-1433` (map sync, code under change): 1 passed (1.9m).
- `yarn verify`: first run failed at `lint` (2 errors in this run's files: `no-unnecessary-type-arguments` in the
  spec, `no-restricted-imports` of `@open-mercato/shared/lib/encryption/aes` in a `lib` test, now sealed with
  `node:crypto`); `yarn verify --from lint` passed; final full `yarn verify`: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Staging repair (owner, from the app shell)

`yarn mercato foundation encryption-keys sync-maps --club <slug> --reencrypt --dry-run`, then without `--dry-run`, then
`yarn mercato foundation encryption-keys verify --all`. The first deploy after this PR does the same for every club.

## Open problems / next steps

- None in the code. The repair on staging runs at the next deploy (or by hand as above).
