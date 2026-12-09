# Run: PR #1333 merge-train failure (ISSUE-1329 hook timeout)

- **Trigger**: cezar task (vereino-pr workflow) — PR #1333 (issue #1329) carried `merge-train-failed`; the train reported it broke a batch on its own (`merge-train/verdict` failure on 671e82752).
- **Branch**: `fix/issue-1329-invitation-resend-club-origin` (worked on a detached HEAD, pushed with `HEAD:`).

## Steps

1. Duplicate guard: no other queued/running run for #1333/#1329.
2. Read the batch run 48341371506, job `integration (shard 1/9)`: only `people/ISSUE-1329-resend-invitation-club-host.spec.ts` failed, both attempts, with `"beforeAll" hook timeout of 20000ms exceeded` at `startClubDomainApp()`.
3. Cause: `test.describe.configure({ timeout: 600_000 })` reaches only the tests; the `beforeAll` that spawns a second `next start` (up to 180 s) and publishes two clubs kept the config's 20 s. It passed on the PR's own CI by luck of runner load. Same mistake as #701 (lesson `playwright-describe-timeout-skips-hooks`).
4. Fix: `test.setTimeout(300_000)` in `beforeAll`, `test.setTimeout(120_000)` in `afterAll`, cleanups registered as each resource is made (the TEST-M03 / TEST-GP01 / TEST-S05 pattern).
5. The mistake recurred, so the rule moved into `AGENTS.md` (Validation) and the lesson got a recurrence note.
6. Merged `origin/main` (no conflicts).
7. Ran `yarn test:integration:vereino --filter ISSUE-1329` locally (result below).

## Files changed

- `packages/app/.ai/qa/tests/people/ISSUE-1329-resend-invitation-club-host.spec.ts`
- `AGENTS.md`
- `.ai/lessons/playwright-describe-timeout-skips-hooks.md`
- `.ai/runs/2026-12-09-pr-1333-merge-train-hook-timeout.md`

## Results

- `yarn test:integration:vereino --filter ISSUE-1329` after the merge of `main`: 2 passed (1.9m), exit 0.
- `yarn lessons:check`, `yarn format:check` (0 unformatted), `yarn typecheck:qa` (exit 0), `yarn guard` (no blocking findings; warning: `AGENTS.md` changed).

## Open problems / next steps

- None in code; the train retries the PR on the new head.
