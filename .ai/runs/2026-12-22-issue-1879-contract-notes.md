# Run: free-text notes on contracts (#1879)

- **Goal and trigger:** cezar run (`om-auto-fix-issue`, label `cezar` on #1879, 2026-12-22). P19 Q9 of the gap analysis
  round 2: management contracts get optional free-text `notes`, like institutions. The one additive migration is
  approved by the owner on #1859 (recorded in the issue body).
- **Spec / issue / branch:** `.ai/specs/2026-10-20-vereino-club-management.md` (*Data Models* → `club_core_contracts`);
  issue #1879; branch `feat/issue-1879-free-text-contract-notes`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1879. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the contract slice (`data/entities.ts`, `data/validators.ts`, `commands/contracts.ts`, `api/contracts/route.ts`,
   `api/shared.ts`, `components/ContractForm.tsx`, `lib/data-export.ts`, `encryption.ts`) and the institution's notes.
3. Implemented: `club_core_contracts.notes` (text, nullable, encrypted through `encryption.ts`), `notes` on the create
   and update schemas (`nullableText(4000)`), the commands (create, update, undo, snapshot), the list item and its
   OpenAPI schema, the person data export row, the create and edit forms (a textarea in the Contract group, as on the
   institution form), i18n en/pl `club_core.contracts.fields.notes`.
4. Audit log (AGENTS.md Never rule, lesson `command-input-with-secrets-is-not-replayable`): notes are free text that may
   be about a person, so `club_core.contracts.create` stores `redoInput: {}` and `update` `{ id }`; both get a `redo`
   that rebuilds the input from `snapshotAfter` (`lib/contract-redo.ts`, unit-tested).
5. `yarn db:generate` → `Migration20261222135223_club_core.ts`: `alter table "club_core_contracts" add "notes" text null;`
   only (reviewed; not applied to any database).
6. Tests: unit `lib/__tests__/contract-redo.test.ts` (new), `data-export.test.ts` (notes); integration
   `club_core/ISSUE-1879-contract-notes.spec.ts` (create, edit via API and page, ciphertext at rest, audit redo input,
   undo/redo, another club reads nothing and gets 404).

## Decisions

- **Notes on every contract kind**, not only `facility_management`: the column lives on the one contracts table, the
  form shows it like an institution's notes, and a kind-specific rule would add a validation path with no stated need.
  "No change to other contracts" read as: no change to other API contracts or tables.
- **Notes stay on the edit/create page only** (the issue: "edited and shown where the contract is edited, like
  institutions"); the contracts table gets no new column (the institutions table shows none either).
- No map backfill migration: the pre-deploy `foundation encryption-keys sync-maps --all --reencrypt` adds the new field
  to existing tenants (lesson `new-encryption-map-reaches-existing-tenants-at-deploy`).

## Files changed

`packages/app/src/modules/club_core/`: `data/entities.ts`, `data/validators.ts`, `encryption.ts`,
`commands/contracts.ts`, `lib/contract-redo.ts` (new), `lib/data-export.ts`, `api/contracts/route.ts`, `api/shared.ts`,
`components/ContractForm.tsx`, `components/contracts-shared.ts`, `i18n/en.json`, `i18n/pl.json`,
`migrations/Migration20261222135223_club_core.ts` (new), `migrations/.snapshot-open-mercato.json`, unit tests;
`packages/app/.ai/qa/tests/club_core/ISSUE-1879-contract-notes.spec.ts` (new); the club spec's Data Models row and its
changelog file.

## Commands and results

- `yarn db:generate` → one migration, `add "notes" text null` only.
- `yarn test:integration:vereino --filter ISSUE-1879` → 1 passed (2.0m).
- `yarn verify` → first run failed at `lint`: `contract-redo.test.ts 50:20 error '_notes' is assigned a value but never
  used` (fixed); resumed, failed at `format:check` (the new spec and migration unformatted; `yarn format`); resumed
  `--from format:check` → all 21 steps passed (the first run had passed generate, typecheck, entity-tables:check,
  typecheck:packages, typecheck:qa; the second lint and secrets:check).
- `yarn guard` → no blocking findings.

## Open problems / next steps

- A person's anonymisation does not clear contract `terms` or `notes` today (no contract erasure exists); unchanged here.
