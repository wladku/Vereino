# Run: help guides — training outlines, the counter's name and "Fixing a mistake" (#2093)

- **Trigger:** cezar `vereino-issue` run (task `4e9cf79d`), issue #2093 labelled `cezar` by the owner.
- **Issue:** https://github.com/wladku/Vereino/issues/2093 (gap analysis round 4, P40,
  `.ai/analysis/2026-12-29-gap-analysis-round-4.md`; owner decision of 2026-12-28; Ask First: none).
- **Spec:** none (docs only; no contract, schema or module change).
- **Branch:** `docs/issue-2093-help-guides-training-outlines`.

## Goal

Fix the counter's name in the coordinator guide, add training outlines, the season plan, the inspection pack (and the
call-up) to the coach guide, the plan overview and the pack to coordinator day 6, and a short "Fixing a mistake"
section to each of the five guides — both languages, naming only buttons that exist on `main`, and saying who can do a
step when the reader cannot.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other queued or running run for #2093. Claimed the issue (assignee,
   `in-progress`, 🤖 comment). PR #2086 (the dependency) is merged; `main` had no newer change to `docs/help`.
2. Checked every label against the catalogs (en and pl) and every place against the components:
   - counter: `people.invitations.summary.title` = "Families with an account" / "Rodziny z kontem";
   - outlines: the session's **Outline** box (`training/widgets/injection/session-outline/widget.client.tsx`: Add
     outline, From a file, From my outlines, From the library, Copy into this session, Edit, PDF), the 72-hour lock
     (`training.editor.locked`), **Submit for review**, **Delete** ("The club administrator can undo it");
   - the outline list's buttons (`OutlinesListPage.tsx`: Exercises, For an inspection, Season plan, Outlines to review
     for reviewers, Outline library, New outline); **Plan overview** on the season plan (`PlanPage.tsx`);
   - who writes the plan: club setting `trainingPlanAuthor` ("Who writes the season plan", default the team's
     coaches; the administrator can always write, `training/lib/plan.ts` `planWriterKinds`);
   - call-up (`activities.club.squad.*`, route `occurrences/[id]/squad` on `activities.coach`, match types only);
   - fixing: Restore session / Reopen session (`activities/api/occurrences/[id]/route.ts` `mayRestore`/`mayReopen`:
     the club administrator only; restore only before the session ends), Cancel the import, Delete person (Leaving
     tab, `LeavingPanel.tsx`; reasons list from `ErasurePanel.tsx`), Change login e-mail (an invited account gets the
     invitation at the new address, `people/commands/accounts.ts` `invitationAfterEmailChange`; old links end, #2013),
     Block/Unblock, Reset second factor (Account tab, `person-identities` widget), Reverse on a manual payment
     (`ChargeRecord.tsx` `reversible`), bank Undo (Recorded → To confirm) and Restore (Skipped → Unmatched)
     (`payments/lib/bank-matching.ts` `ACTION_FROM`), roster Remove / End membership (`groups.manage`, which the
     coordinator holds), the guardian's declaration answers (`declarationChoices`), Withdraw the absence, and duty
     Withdraw / Ask for a swap.
3. Edited the ten guides and the two language indexes.

## Decisions

- Restore and reopen of a session are written as the club administrator's only. The P40/P41 text of the gap analysis
  says `activities.manage` (which the coordinator holds), but the record only offers them to `club_admin`
  (`mayRestore`, `mayReopen`), and the commands check the same. P41's planned text ("The coordinator or the club
  administrator can restore it") would therefore be wrong; noted for the owner in the PR.
- The call-up got a short section in the coach guide: the gap names it and the buttons are verified; it costs four
  lines.
- The guardian's "Fixing a mistake" covers declarations, a one-session absence and duties; changing the guardian's own
  data was left out (not in the gap, more screens to verify).

## Files changed

- `docs/help/{en,pl}/coach-at-training.md`, `coordinator-launch-week.md`, `administrator-first-evening.md`,
  `treasurer-first-month.md`, `guardian-first-sign-in.md`, `README.md`.
- This run log.

## Commands and results

See the PR body for the `yarn verify` result. No integration test is added or changed (docs only; the two tests that
link `docs/help` use file names, which did not change).

## Open problems / next steps

- P41 (recovery texts) should say that only the club administrator restores or reopens a session.
