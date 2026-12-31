# Run: #2135 docs say that production sends no invitation reminder yet (P60, part a)

- **Trigger:** cezar `vereino-issue` run `36d00b6c-1885-49fe-900d-e2e89f908fc5`, issue labelled `cezar` (2026-12-30).
- **Issue:** #2135, from `.ai/analysis/2026-12-30-gap-analysis-round-5.md` section P60, part (a) only. Docs only; no
  Ask First item.
- **Branch:** `docs/issue-2135-production-invitation-reminder-status`.

## Steps

1. Duplicate guard: no other queued or running run for #2135. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Re-checked the references on `main`: `invitationRemindersOn` in `people/lib/invitation-reminders.ts` sends only
   with `VEREINO_INVITATION_REMINDERS=on`; `docs/ops/deploy.md` *Variables* keeps production unset until Q-FI06;
   `docs/help/en/guardian-first-sign-in.md:11` promised "the reminder".
3. `docs/ops/clubs.md` step 5a: a new bullet after **The reminder** tells the operator to tell the administrator, before
   the send, that no reminder e-mail goes out on this server yet (the setting still shows its days), to nudge families
   with **Send the invitation again** or a coach's link, and to tell them again once the switch is on.
4. Guardian guide (en and pl): the reminder is now "a reminder e-mail, if your club's server sends one (not every
   server does yet)".
5. Spec changelog row in `.ai/specs/changelog/2026-12-19-vereino-family-invitations-after-import/`.

## Decisions

- The guardian guide does not name production or the switch: guardians do not know servers; the conditional is enough
  and stays true once the switch is on (then it can be dropped).
- The administrator's guide mentions no reminder, so it is unchanged. The setting's own text (`club_core` i18n) is
  part (b)'s concern and is not touched.
- No integration test: no code changes.

## Checks

- `yarn verify`: all 28 steps passed (build included).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Part (b) of P60 (read-only flag on `GET /api/club_core/settings`, Ask First: additive field) is a separate issue.
- Once Q-FI06 is answered and production is `on`, drop the runbook bullet and the guide's conditional.
