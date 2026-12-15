# Run: issue #1611 — TEST-SR08 reads the billing series count without retrying

- **Trigger**: cezar `vereino-issue` run (`issue.labeled`, label `cezar`), 2026-12-15.
- **Issue**: #1611 (bug, flaky integration test).
- **Branch**: `test/issue-1611-sr08-billing-series-retry`.
- **Skill**: `om-auto-fix-issue` (repo-local override).

## Steps

1. Duplicate guard: only this run (`d41b342f`) is queued or running for #1611. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause (as the issue describes): `TEST-SR08` line 513 asserted on a bare `await headings.count()`, which reads the DOM once. The billing table re-renders after the treasurer's access resolves (`BillingListReport` switches the `billing-list-series` link to a span), so the count can be 0 right after the heading was visible.
3. Fix: `await expect.poll(() => headings.count()).toBeGreaterThanOrEqual(2)`. No other one-shot locator reads in the file.
4. The same mistake was already a lesson (`count-list-items-with-expect-poll`, #707); per AGENTS.md "corrected twice → promote to a rule", added the rule to `AGENTS.md` → Validation and recorded the repeat in the lesson.
5. Repository-wide grep for `expect(await <locator>.count())` found one more: `TEST-C12` line 299; changed to `expect.poll` too.

## Decisions

- Product code untouched: the re-render is legitimate UI behaviour; the test must tolerate it.
- Fixed `TEST-C12` in the same PR so the new AGENTS.md rule has no existing violations.

## Files changed

- `packages/app/.ai/qa/tests/facilities/TEST-SR08-billing-details-and-list.spec.ts`
- `packages/app/.ai/qa/tests/payments/TEST-C12-guardian-orders-on-the-phone.spec.ts`
- `.ai/lessons/count-list-items-with-expect-poll.md`
- `AGENTS.md`
- this run log

## Commands and results

- `yarn test:integration:vereino --filter TEST-SR08` → 1 passed (2.2m).
- `yarn test:integration:vereino --filter TEST-C12` → 1 passed (2.6m).
- `yarn lessons:check` → valid.
- `yarn guard` + `yarn verify` → see PR body.

## Open problems / next steps

- None; the flake was seen only on hosted shards, so a local pass cannot prove the race is gone, only that the assertion still holds.
