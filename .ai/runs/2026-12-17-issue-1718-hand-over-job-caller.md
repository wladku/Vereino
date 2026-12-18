# Issue #1718 — `payments.orders.hand_over` accepts a system job caller

- **Date:** 2026-12-17
- **Agent / tool:** Claude Code (Opus 5.5), `om-auto-fix-issue` with the repo-local override, cezar run `7676dfb9-648b-43eb-8361-04fb541ed79b`
- **Trigger:** cezar `vereino-issue` workflow on the `cezar` label of #1718
- **Spec / issue / branch:** `.ai/specs/implemented/2026-10-27-vereino-club-payments.md` (DD-31, REQ-033); #1718; `feat/issue-1718-hand-over-system-job`
- **Status:** completed

## Goal

Let a subscriber or background job (a `jobCommandContext`: no session, the system actor) mark a kit order as handed over through `payments.orders.hand_over`, which until now authorized on the session scope only and refused every job (`scope_denied`/404). Additive; the session path must not change.

## Steps

1. Duplicate guard: only this run of #1718 was queued or running.
2. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch). Ask First approved by the owner on the issue (2026-12-17).
3. Routed: `module-data` (payments), covered by the payments spec DD-31 (`reuse-spec`: a changelog file, no new spec). No migration, no route, no new table.
4. `payments/commands/group-charges.ts`: `handOverAccess(ctx)` picks `{ allowedKinds: ['system_job'], scopeSource: { job: true } }` for a job context and `GROUP_CHARGE_KINDS` otherwise; the target lookup narrows to `trustedScopeOf(ctx, access.scopeSource)` (the job's tenant for a job, the session's otherwise — the old `trustedTenantId(ctx)` read only the session, so a job always got 404).
5. Integration test `ISSUE-1718-hand-over-job-caller` with a probe process (`_fixtures/payments-hand-over-probe/probe.mjs`, runner `handOverAsJob` in `_fixtures/orders.ts`), since no route builds a job context.
6. Contract row in `BACKWARD_COMPATIBILITY.md` §4, a sentence in the module README, a spec changelog file.

## Decisions

- **Job grant only for a job context.** A context that carries a session never counts as a job (`!ctx.auth && ctx.systemActor === true`, the same test as `people`' `isJobContext` and the foundation's `jobScope`); the session path keeps exactly `GROUP_CHARGE_KINDS` and the session scope source, so `scope_unlinked` and every other session refusal stay as they were. The helper is local to `payments`: `people/commands/shared.ts` is another module's internals.
- **Checks kept.** `system_job` is club-wide, so the grant itself matches any group of the organization; the existing check after `authorizeScoped` (the campaign covers `groupId` and the order's participant is in that group today) still answers 403 `charge_out_of_scope`. Refusals 409 (`order_not_delivered`, `order_already_handed_over`, `order_unpaid_confirm_required`) unchanged.
- **No person recorded.** `selfPersonId` finds no `self` grant in a `system_job` scope, so `handedOverByPersonId` is null for a job caller, as the issue asks.
- **Cross-club.** A job of club B finds no order of club A (the lookup is narrowed to the job's tenant), answering 404 like an unknown id.

## Files changed

- `packages/app/src/modules/payments/commands/group-charges.ts`, `packages/app/src/modules/payments/README.md`
- `packages/app/.ai/qa/tests/_fixtures/payments-hand-over-probe/probe.mjs` (new), `_fixtures/orders.ts` (`handOverAsJob`)
- `packages/app/.ai/qa/tests/payments/ISSUE-1718-hand-over-job-caller.spec.ts` (new)
- `BACKWARD_COMPATIBILITY.md`, `.ai/specs/changelog/2026-10-27-vereino-club-payments/2026-12-17-issue-1718-hand-over-job-caller.md`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1718` → `1 passed (2.2m)`.
- `yarn verify` → first run failed at `lint` (`@typescript-eslint/no-unnecessary-type-conversion`: `String()` on a string in the new spec), then at `format:check` (`group-charges.ts` not formatted); both fixed, resumed with `--from`; every one of the 21 steps passed.
- `yarn test:integration:vereino --filter ISSUE-1718` after the fixes → `1 passed (2.3m)`.
- `yarn guard` → no blocking findings.

## Open problems

None.

## Next steps

Merge train; a consumer (subscriber or job) can now dispatch `payments.orders.hand_over` with `jobCommandContext`.
