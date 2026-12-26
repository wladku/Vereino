# Run: issue #1976 — the treasurer imports bank statements and runs order campaigns (test only)

- **Trigger:** cezar `vereino-issue` workflow, run `50db9c20-13f6-4d94-8f7c-1e7ae0b8aa3a`, skill `om-auto-fix-issue` (repo override).
- **Issue:** #1976 (from the test coverage review #1960), branch `test/issue-1976-payments-import-campaigns`.
- **Spec:** `.ai/specs/implemented/2026-10-27-vereino-club-payments.md` (AC-034, REQ-034, DD-33); no spec change.

## Steps

1. Duplicate guard: no other queued/running run for #1976. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read `TEST-046` (the treasurer's other finance work), `TEST-042` (bank import and the queue) and `E07-S08`
   (campaign stages) for the fixtures and payloads.
3. Added `packages/app/.ai/qa/tests/payments/ISSUE-1976-treasurer-statements-and-campaigns.spec.ts`: a treasurer
   (roles exactly `vereino_member`, `vereino_treasurer`) turns auto-recording off, reads the payer codes, imports a
   CSV statement with a code match and a surname match (both wait in To confirm), confirms the code match (the charge
   is paid) and rejects the surname match with `ignore` (the charge stays open; counts booked 1, ignored 1); then
   creates an order campaign (draft), opens it and closes it. A coach is refused (403) on the queue, the payer codes,
   the import, confirm, ignore, the campaign list, the campaign create and both transitions.

## Decisions

- "Rejecting" a transfer is the `ignore` action (the queue's "Skip"), the only action that turns a suggestion down.
- Auto-recording is switched off by the treasurer so the code match waits for the confirm; this also covers the
  treasurer's settings write with the lock token.
- API-only test (no `page`): the issue asks for the treasurer's access to the money routes, and TEST-046 already
  covers the treasurer's panel.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1976`: 1 passed (19.5 s) on the first run. No defect found.
- `yarn verify`: failed at `format:check` (the new spec file was not formatted); `yarn format` reformatted it,
  `yarn verify --from format:check`: all 21 remaining steps passed (the 7 earlier steps had passed).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None known; merge stays with the merge train.
