# Run: help guides catch up with the last round (#2140)

- **Trigger:** cezar `vereino-issue` run (task `5e9547a2`), issue #2140 labelled `cezar` by the owner.
- **Issue:** https://github.com/wladku/Vereino/issues/2140 (gap analysis round 5, P58,
  `.ai/analysis/2026-12-30-gap-analysis-round-5.md`; owner decision of 2026-12-30; Ask First: none).
- **Spec:** none (docs only; no contract, schema or module change).
- **Branch:** `docs/issue-2140-help-guides-catch-up`.

## Goal

Bring the help guides (`docs/help/en`, `docs/help/pl`) up to date with #2105–#2114, the coach's cash, the guardian's
consents and club documents, and the sign-up applications, naming only buttons and texts that exist on `main`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #2140. Dependencies #2128 (#2144) and #2130 (#2146) are on
   `main`. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Checked every label against the catalogs (en and pl) and the place against the component:
   - remind (#2114): `activities.club.attendance.remind.*` on `ClubAttendancePage.tsx`, offered only for a session that
     asks for an answer, before it starts, once (`activities/lib/declaration-links.ts` `familyReminderOffered`);
   - copy the last call-up (#2105): `activities.club.squad.copyLast`, `copied`, `copiedLeftOut` in `MatchSquad.tsx`;
   - duplicate warning (#2112): `people.duplicates.*`, `DuplicateWarning` in `PersonForm.tsx` and
     `GuardianshipsPanel.tsx` (a warning, never a block); undo import (#2113) was already in the guide from #2130;
   - invalid invitation link (#2107): `people.invitationLink.page.alreadySet`, `signIn`, `forgotPassword` on
     `/club/i/[token]`;
   - coach cash: **More** › **My groups' payments** (`people.club.nav.groupPayments`, `/club/coach/payments`),
     `payments.coach.acceptCash`, `payments.coach.cash.*`, `payments.coach.handover.*`; the 3-day reminder (#2077)
     goes to the club administrators and treasurers, never the collector (commit 43f7b1f29), so the coach guide says
     so and the treasurer guide carries the reminder;
   - treasurer Today (#2110): `payments.cashHandovers.title`, `tile.overdue` in the `club-today-cash-handovers` widget;
     Confirm / Reject with a reason (`payments.cashHandovers.*`);
   - guardian consents: profile **Consents** (`people.club.profile.consents.*`, saved with **Save profile**), the
     ward's **Consents** with **Save consents** (`people.club.ward.*`), **Wards and consents**;
   - club documents: Today card **Documents** (`club_documents.today.*`), `/club/documents`, **I confirm for:**
     (checkboxes) and **I confirm I have read the text**, **Download confirmation**;
   - sign-up applications: Today tile **Applications** / **All** (`enrolment.widgets.tile.*`), `/club/applications`
     (feature `enrolment.applications.view`: the coordinator), tabs, decisions, **Possible duplicates**, the
     "New application" notice.
3. Edited coach, guardian, treasurer, coordinator and administrator guides and both indexes, in English and Polish.

## Decisions

- The applications go into the coordinator guide: the page's feature is "See applications to the sections you
  coordinate" (`enrolment/acl.ts`).
- The #2107 cash text names a receipt, so the coach's "Fixing a mistake" line now says "reverse that receipt" and
  adds "then accept the cash again".
- Pre-existing lines over 120 characters (index line 3, coach line 8) left as they were.

## Files changed

- `docs/help/{en,pl}/{administrator-first-evening,coach-at-training,coordinator-launch-week,guardian-first-sign-in,treasurer-first-month,README}.md`
- this run log

## Commands and results

- `yarn verify`: see the PR body (run on the branch before the PR).

## Open problems / next steps

- None for this issue. P59 (a guide for members who train themselves) is already covered by `training-yourself.md`.
