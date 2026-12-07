# Run: confirm a reused guardian of a new child (issue #1234, security M-4)

- **Trigger:** cezar task `vereino-issue` (om-auto-fix-issue) on #1234 (label `cezar`); finding M-4 of the security
  report #1208 (`docs/compliance/sec-report-since-2026-11-29.md`, unit #1084); refs #1223.
- **Branch:** `fix/issue-1234-warn-before-reused-guardian-attach`.

## Steps

1. Duplicate guard: no other queued or running run for #1234. Claimed the issue (assignee, `in-progress`, claim comment).
2. Root cause: `guardian confirmation` (#1053) only covered "reused child, new guardian"; `needsGuardianConfirmation`
   returned false for a new child, so a reused guardian found by phone silently gained a ward and became its payer.
3. Fix (no contract change: same input flag `confirmNewGuardian`, same 409 `guardian_confirmation_required`):
   - `enrolment/lib/accept.ts`: `guardianConfirmation` (returns `new_guardian` | `reused_guardian` | null) replaces
     `needsGuardianConfirmation`; `emailMatchesStored` shared with `invitationAddress`.
   - `enrolment/commands/accept.ts`: reads the stored e-mails of the reused persons once (`emailsOf`) before the check;
     a new child with a reused guardian needs the confirmation unless the typed e-mail is the stored one.
   - `AcceptSheet.tsx`: the same rule on the client (a guardian candidate with reason `email` means the typed address is
     the stored one); a reused-guardian warning text, `data-confirmation` on the alert.
   - i18n en/pl: new `enrolment.club.accept.reusedGuardianWarning`; the error text no longer says the child is known.
4. Decision: the report's fix direction keeps the common sibling case (guardian typed the address the club holds)
   without friction; the confirmation is asked when the addresses differ or the club holds none. The issue's
   "sees and confirms" holds for every risky case.
5. Tests: unit tests for both rules; new integration test `ISSUE-1234-reused-guardian-confirmation`; ISSUE-1053 sends
   `confirmNewGuardian` for its two reused guardians with a different / no stored address.

## Commands and results

- `npx jest src/modules/enrolment/lib/__tests__/accept.test.ts`: 13 passed.
- `yarn test:integration:vereino --filter ISSUE-1234`: 1 passed.
- `yarn test:integration:vereino --filter ISSUE-1053`: 1 passed.
- `yarn test:integration:vereino --filter TEST-J07`: 1 passed (sibling with the stored address, no confirmation).
- `yarn verify`: green (first run stopped at lint: untyped empty `Map`, then glossary: Polish "wniosek" → "zgłoszenie"; both fixed, then one full green run).

## Open problems / next steps

- Cezar autosaved the half-done work as an unsigned commit after a usage-limit pause; it was soft-reset and folded
  into the signed-off commit.
