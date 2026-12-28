# Run: remind the confirmers of a cash handover pending for more than 3 days (#2053)

- **Trigger:** cezar run `6cb87d21-f9ef-42ca-93b8-75e352cace3d` (workflow `vereino-issue`, label `cezar` on #2053), skill `om-auto-fix-issue`.
- **Issue:** [#2053](https://github.com/wladku/Vereino/issues/2053), P35 of the gap analysis round 3 (PR #1967).
- **Approval:** the owner approved the Ask First item (a new club job key) with N = 3 days in the issue body (2026-12-27). No migration.
- **Spec:** `.ai/specs/implemented/2026-10-27-vereino-club-payments.md` (REQ-033a, D-042 "Old pending handovers").
- **Branch:** `feat/issue-2053-remind-cash-handover-confirmers`.

## Steps

1. Duplicate guard: only this run for #2053. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Read the cash handover code (`lib/cash-handovers.ts`, `services/cash-handover-notices.ts`, `commands/cash-handovers.ts`), the job pattern (`payments:overdue-reminders`) and the tests that pin the club jobs (`ISSUE-629`, `TEST-C14`).
3. Implemented:
   - `lib/cash-handovers.ts`: `HANDOVER_REMINDER_DAYS = 3`, `handoverReminderCutoff`, `handoversDueReminder` (+ unit tests).
   - `services/cash-handover-notices.ts`: `remindPendingHandovers` — pending handovers sent before the cutoff, one dispatch each to the administrators and treasurers of the day (never the collector), key `payments:cash-handover:{id}:reminder`.
   - `commands/cash-handovers.ts`: job command `payments.cash_handovers.remind_pending` (not undoable; no audit entry for a run that sent and failed nothing, as #405).
   - `workers/cash-handover-reminders.ts`, `lib/club-jobs.ts` (daily 09:00), `services/club-setup.ts` (seventh `set-up-club` schedule), `cli.ts` (`run-job --job cash-handover-reminders`).
   - E-mail template and notification type `payments.cash_handover_reminder` (en/pl), registered in `di.ts`.
   - Docs: module README, `docs/ops/deploy.md` job table, spec events row + changelog file.
4. Tests: `ISSUE-629` (`CLUB_JOBS` + `SWEEP_SCHEDULES` 39 → 40), `TEST-C14` (seven schedules, zoned list), new `ISSUE-2053-cash-handover-reminders`.

## Decisions

- **Once without a column:** the foundation dispatch is unique per (organization, idempotency key) and dispatches are never purged, so the key is the "reminded" marker; no migration needed (the issue says none). A handover with no reachable confirmer is looked at again the next day (nothing was enqueued).
- **Set-up-club job** like `payments:overdue-reminders`, in the club's time zone at 09:00, so `payments:reregister-schedules` moves it with a time zone change.
- **Recipients:** the same rule as the "sent" notice (`handoverConfirmerIds`: club administrators and treasurers on the day, minus the collector).

## Commands and results

- `yarn typecheck` — clean.
- `yarn workspace @vereino/app jest src/modules/payments/lib/__tests__/cash-handovers.test.ts` — 23 passed.
- `yarn test:integration:vereino --filter ISSUE-2053` — 1 passed (4.0m).
- `yarn test:integration:vereino --filter TEST-C14` — 1 passed (5.4m).
- `yarn test:integration:vereino --filter ISSUE-629` — 2 passed (5.3m).
- `yarn guard` — no blocking findings.
- `yarn verify` — the first run passed every step up to `typecheck:packages` and then failed `typecheck:qa` with
  `ISSUE-1664-anonymization-audit-personal-data.spec.ts(196,21): error TS2339: Property 'skipped' does not exist on type 'StripReport'`,
  a line that does not match the file on this branch (untouched; its type has `skipped`). `yarn verify --from typecheck:qa`
  then passed every remaining step (lint, checks, `test`, `test:scripts`, `build`); the failure looked like a stale
  incremental build and did not come back.

## Open problems / next steps

- The dashboard view of old pending handovers (the other half of D-042's open item) is not part of this issue.
