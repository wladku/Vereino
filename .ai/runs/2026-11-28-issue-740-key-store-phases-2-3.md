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

## Decisions

- **DD-K12 guard placement.** The platform registers its encryption subscriber at the end of `createRequestContainer`,
  after every module DI registrar, and MikroORM runs subscribers in registration order. A guard registered from
  `foundation/di.ts` would therefore run *before* encryption and see plaintext. The guard registers a small installer
  subscriber whose `beforeFlush` appends the real guard on first flush (after the encryption subscriber), so the guard
  sees what will be written.

## Files changed

(filled at the end)

## Commands and results

(filled at the end)

## Open problems

(filled at the end)
