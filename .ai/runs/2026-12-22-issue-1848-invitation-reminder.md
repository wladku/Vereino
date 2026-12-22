# Run: one reminder to families who have not joined, phase 3 (E53-S04 #1848)

- **Trigger:** cezar run `a1baa28b` (`/om-auto-fix-issue 1848`), the issue labelled `cezar` by the owner's self-feed.
- **Spec:** `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md`, phase 3 (status stays `In progress`:
  phase 2 has not landed).
- **Branch:** `feat/issue-1848-reminder-families-not-joined`.
- **Approvals:** owner comment on #1756 (2026-12-21): Ask First item 2 (club job key `people:invitation-reminders`,
  `SWEEP_SCHEDULES` 38 → 39) and item 3 (the phase 3 migration: Q-FI04 `invitation_reminder_days`, Q-FI05 nullable
  `people_invitation_links.created_by_user_id`); the reminder decision of 2026-12-19. Q-FI06 (lawyer) gates only the
  production switch.

## Goal

Phase 3 as the spec lists it: guardians still invited N days after the invitation (club setting, default 5, 0 = none)
get exactly one reminder e-mail with a fresh 7-day personal link, only while invited between N and N + 14 days ago,
never a second one; every run audited with counts only; off in production behind `VEREINO_INVITATION_REMINDERS`.

## Steps

1. Duplicate guard: only this run was queued or running for #1848. Claimed the issue (assignee, `in-progress`, claim
   comment). Phase 1 (#1856) is on `main`; phase 3 needs nothing from phase 2.
2. `club_core`: setting `invitationReminderDays` (zod 0–30 in `clubSettingFieldSchemas`, default 5) through the
   entity (smallint, check constraint), the stored-values read, the command's write and undo, the route's response
   schema, the settings form (group "Club", next to `ownAccountMinAge`) and en/pl texts; unit test.
3. `people`: `InvitationLink.createdByUserId` nullable; `clubSettings` reads `invitationReminderDays`.
4. `yarn db:generate` (offline, snapshots only): one migration each in `club_core` and `people`; reviewed, comments and
   `lock_timeout` added, and the `people` down migration first sets a null author to the link's own `user_id` (spec
   *Data Models*). Not applied to any database.
5. Pure rule `people/lib/invitation-reminders.ts` (window, key, switch, skip order) with unit tests at 100 %.
6. `people/services/invitation-reminders.ts`: pending list (club reach) → existing keys and live links in two reads →
   per due guardian one transaction: `issueInvitationLink` (author null) + dispatch `people.invitation_reminder`
   (secret token, key `people:invitation-reminder:{personId}`, e-mail only); a lost race rolls the link back.
7. Job command `people.invitations.remind` (counts-only audit), worker, CLI `people invitation-reminders`, club job
   key 18:00, template (en/pl, "the only reminder"), `SWEEP_SCHEDULES` 39 in ISSUE-629.
8. Switch in `.env.example`, `docs/ops/deploy.md` and the integration runner (`on`, as staging).
9. TEST-FI07 (API/CLI): 4/5/19/20-day guardians plus a 10-day one with a live link; dry run, switch off, setting 0;
   real run; second run; link expired → third run; the e-mail's link activates the account; six audit entries.

## Decisions

- **`CLUB_JOBS` unchanged.** The issue names `CLUB_JOBS` too, but that list holds the `set-up-club` schedules only; a
  declared sweep job such as `people:medical-reminders` raises `SWEEP_SCHEDULES` alone (AGENTS.md rule wording).
- **Range error is a 400 field error**, as the newest integer setting `applicationAnswerDays`; no new error code.
- **Counts add `skippedLiveLink`** to the spec's four, so an operator sees why a due-looking guardian was skipped.
- **Recipient address:** the person's contact e-mail, else the login e-mail the invitation went to; no address →
  counted as failed (retried next night inside the window).
- **Switch off counts like a dry run** (spec *Rollout*); the result says `switchOn` so the audit shows it.

## Commands and results

- `yarn generate` — ok. `yarn typecheck` — exit 0.
- `npx jest` club_core settings, people invitation-reminders, club-jobs — 28 passed; invitation-reminders.ts 100 %.
- `yarn db:generate` — `club_core` and `people` migrations generated; every other module "no changes".
- `yarn test:integration:vereino --filter TEST-FI07` — first run failed at the audit step, verbatim:
  `Expected: 6 Received: 0 … Timeout 20000ms exceeded while waiting on the predicate` (job entries are the system
  actor's; the administrator lists them only with `audit_logs.view_tenant`, lesson
  `audit-actions-list-needs-view-tenant`, recurrence recorded). After the grant: `1 passed`; again `1 passed` after
  adding the settings-page step (the field shows 5, saving 7 stores 7).
- `yarn test:integration:vereino --filter ISSUE-629` — `2 passed` (TEST-M05, TEST-M06 with `SWEEP_SCHEDULES` 39).
- `yarn verify` — `all 28 step(s) passed`. `yarn guard` — no blocking findings.

## Open problems / next steps

- Staging needs `VEREINO_INVITATION_REMINDERS=on` and the owner applies the two migrations; production stays off until
  Q-FI06 is answered.
