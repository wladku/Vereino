# Run: the club onboarding runbook covers the bulk invitation (#2058)

- **Trigger:** cezar `vereino-issue` run on #2058 (label `cezar`), gap analysis round 3, P28; owner decision 2026-12-27 "approved as proposed"; Ask First: none.
- **Branch:** `docs/issue-2058-club-onboarding-runbook-bulk-invitation`.
- **Goal:** `docs/ops/clubs.md` §5 gets the bulk send, the counter, the reminder and the board announcement before the send, with links to the help pages, in the final wording of #2047, #2048 and #2049.

## Steps

1. Duplicate guard: no other queued or running run for #2058. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read §4–5 of the runbook, the help pages, the people i18n catalogue (bulk invitation, counter, reminder e-mail), `people/lib/invitation-reminders.ts`, `people/lib/start-steps.ts`, `@vereino/core` `club-start-steps.ts` (`families_invited` at position 5.5, optional), `deploy.md` (`VEREINO_INVITATION_REMINDERS`, 18:00 club time) and the #2049 run log (first invitation now a 7-day personal link).
3. Added **5a. Families invited** to §5 between the import (5) and the fees (6): board announcement first, the bulk send with the tabs and "What to fix", the 7-day link lifetime, the counter "families have an account", the one reminder and its switch, and links to the administrator's and the guardian's help pages. The widget intro names the line and that it is optional.
4. The guardian's help page (en, pl) still said the first e-mail's link lasts 48 hours, stale since #2049: now 7 days.

## Decisions

- **5a, not a renumbering:** historical docs, the QA scenarios and the implemented checklist spec name §5 steps 6, 7 and 10; the checklist catalogue itself uses position 5.5. The list restarts at 6 after the block.
- The guardian page fix is in scope: the runbook tells the operator to send that page, and the issue asks for the final link lifetime.

## Files

- `docs/ops/clubs.md`, `docs/help/en/guardian-first-sign-in.md`, `docs/help/pl/guardian-first-sign-in.md`, this log.

## Commands and results

- `yarn verify`: all 28 steps passed (docs only; the widget intro was reflowed afterwards, `yarn format:check` then: 0 unformatted).
- `yarn guard`: no blocking findings.
- No integration test: docs only, no spec file under `packages/app/.ai/qa/tests` changed.

## Open problems / next steps

- None.
