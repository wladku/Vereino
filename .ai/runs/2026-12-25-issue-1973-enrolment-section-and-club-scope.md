# Run: section and club scope of enrolment decisions and status links (#1973)

- **Trigger:** cezar `vereino-issue` run (`om-auto-fix-issue`), issue #1973 labelled `cezar` by the owner.
- **Issue / branch:** #1973 / `test/issue-1973-enrolment-coordinator-scope`.
- **Spec:** `.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md` (AC-J05, AC-J06, REQ-J09, REQ-J10, BR-J5).

## Steps

1. Duplicate guard: no other queued or running run for #1973. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read `TEST-J03`, `TEST-J04`, `TEST-J05`, `TEST-J10`, the enrolment fixtures, `commands/shared.ts` (`authorizeDecision`), `commands/trials.ts` (`enrolment.trials.mark`), `services/views.ts` (`statusView`) and the role catalogue.
3. Wrote `packages/app/.ai/qa/tests/enrolment/ISSUE-1973-section-and-club-scope.spec.ts` on the `familyFor` club (academy and pool sections, each with a coordinator).
4. Ran it locally, then `yarn verify` and `yarn guard`.

## Decisions

- **Trial mark answers 403 for a coordinator alone.** `PUT /api/enrolment/trials/{id}` requires `enrolment.trials.mark`, which only the `coach` role holds (`packages/core/src/roles.ts`); the coordinator role does not. A pure section B coordinator is therefore refused by the feature check (403), which reveals nothing about the id. To prove the scope check itself (the issue's 404), the test also makes the pool group's instructor (a coach) the pool section's coordinator: that caller holds the feature and gets 404 `application_not_found`. Both leave the row unchanged. This is the designed behaviour, not a defect.
- **Valid bodies, current `updatedAt`.** Every refused call carries a body that succeeds for the right caller (the test then marks as section A's coach, withdraws the trial and rejects as section A's coordinator), so a 404 cannot come from a bad body or a stale version.
- **"Unchanged" = the raw stored row.** `select *` of the application (encrypted columns included) before and after, so any write shows.
- **Status and withdraw share one token** (the status link withdraws, `TEST-J04`); one club B token is probed under club A's slug for both, then works under club B's slug.
- No product code changed; no isolation inventory change (no route changed).

## Files changed

- `packages/app/.ai/qa/tests/enrolment/ISSUE-1973-section-and-club-scope.spec.ts` (new)
- `.ai/runs/2026-12-25-issue-1973-enrolment-section-and-club-scope.md` (this log)

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1973`: `1 passed (3.9m)` (test 54.2s).
- `yarn verify`: `generate` … `typecheck:qa` passed; `lint` failed on the new file (`38:41 error This is the default value for this type parameter, so it can be omitted @typescript-eslint/no-unnecessary-type-arguments`). Dropped the type argument; `yarn verify --from lint` passed `lint` and `secrets:check`, then `format:check` failed (`ISSUE-1973-section-and-club-scope.spec.ts is not formatted`). Ran `yarn format`; `yarn verify --from format:check`: `[verify] all 21 step(s) passed`.
- `yarn test:integration:vereino --filter ISSUE-1973` after the two edits: `1 passed (3.3m)`.
- `yarn guard` (compared with `7eee7848f`): `No blocking findings.`

## Open problems / next steps

- None known; no defect found.
