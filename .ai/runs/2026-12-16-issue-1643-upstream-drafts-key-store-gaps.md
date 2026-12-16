# Run: upstream records for the key-store platform gaps (#1643)

- **Trigger:** cezar `vereino-issue` run, issue #1643 labelled `cezar` (owner approval comment 2026-12-16).
- **Skill:** `om-auto-fix-issue` (docs route, no spec needed: `direct`).
- **Issue / branch:** #1643 · `docs/issue-1643-upstream-drafts-key-store-gaps`
- **Spec:** `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md` (DD-K07, phase 3 deliverable)

## Goal

One `.ai/upstream/` record per non-security gap listed in `docs/ops/key-store.md` → *Upstream (DD-K07)*, verified on
upstream `main` with a duplicate search, linked from that section and from `docs/compliance/key-inventory.md`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1643. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Shallow clone of `open-mercato/open-mercato` `main` at `dfb5dded5` (2026-12-16) in a private `$HOME/tmp` directory
   (deleted afterwards); compared with the installed 0.10.1 in `packages/app/node_modules/@open-mercato/shared`.
3. Classified the six gaps and checked each in the upstream source and with `gh search issues --include-prs`.
4. Wrote five records and linked them from the two docs.

## Decisions

| Gap | Upstream `main` | Record |
|---|---|---|
| fail-closed writes without a DEK | fixed by #11616 (KMS-unavailable policy, default `reject`), unreleased (npm `latest` 0.10.1) | `fixed-upstream`, nothing to file. Upstream disclosed and fixed it publicly, so the record adds nothing new; flagged to the owner anyway |
| versioned DEKs / key id in envelope | open (envelope `iv:ct:tag:v1`, try-list of read keys only) | `draft` |
| rotation of integration credentials | fixed by #11818, unreleased | `fixed-upstream`, nothing to file |
| token renewal / AppRole | open (#12330 only re-reads `VAULT_TOKEN_FILE`) | `draft` |
| cached DEK invalidation in every process | in-process listeners only (`dekInvalidation.ts`); #12367 makes the cache TTL configurable | **not written**: could be a security finding (a deleted key stays usable for up to 15 minutes); held for the owner per the issue's open question |
| CAS create answered 403 | open (`writeVault` reads only 400 as a conflict) | `draft` |

## Files changed

- `.ai/upstream/2026-12-16-encrypted-writes-without-dek-go-out-in-plaintext.md` (new)
- `.ai/upstream/2026-12-16-key-rotation-skips-integration-credentials.md` (new)
- `.ai/upstream/2026-12-16-versioned-deks-key-id-in-envelope.md` (new)
- `.ai/upstream/2026-12-16-vault-token-renewal-and-approle-login.md` (new)
- `.ai/upstream/2026-12-16-vault-cas-create-403-not-a-lost-race.md` (new)
- `docs/ops/key-store.md`, `docs/compliance/key-inventory.md` (links)
- this run log

## Validation

`yarn verify`: all 27 steps passed (exit 0). `yarn guard`: no blocking findings.

## Open problems / next steps

- Owner: decide how the cached-DEK invalidation gap is reported (public draft or private security report).
- Owner: approve filing the three drafts upstream; then set `status: filed` and link the issues in `key-store.md`.
- At the platform upgrade to the 0.11 line: remove the DD-K12 guard and the "integration credentials need re-entry"
  rows as the two `fixed-upstream` records say.
