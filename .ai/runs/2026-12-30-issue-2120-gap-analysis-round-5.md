# Run log: gap analysis round 5 (#2120)

- **Goal and trigger:** issue #2120 (owner, labelled `cezar` 2026-12-30T10:24Z): write
  `.ai/analysis/2026-12-30-gap-analysis-round-5.md`, ranked proposals P53+ for the decision session of 2026-12-31 09:00
  Europe/Warsaw. Docs only.
- **Branch:** `docs/issue-2120-gap-analysis-ranked-proposals`. **Base:** `main` at `5c2739c80`.
- **Cezar run:** `5719ce75-3a39-4b23-9183-b8a85dd020a2`.

## Steps

1. Duplicate guard: no other queued or running `vereino-issue` run for 2120. Claimed the issue (assignee, `in-progress`,
   `🤖` claim comment).
2. Three read-only passes, each run as a subagent (Explore): (1) the brief, #24, the decision records and the backlog;
   (2) the specs, their changelog folders, `capabilities/` and the six specs with phases left; (3) the first two weeks
   on the phone: run logs of 2026-12-28…30, PR bodies #2104–#2116, help guides, runbooks, empty and error states,
   upstream drafts and lessons.
3. Re-checked every code claim behind a proposal by hand: the restore and reopen grants
   (`activities/commands/occurrences.ts:402`, `:495`, `:430`) against the texts (`activities/i18n/en.json:275-276`);
   the import-undo account rule (`people/services/import-undo.ts:160`, `people/lib/import-undo.ts:136`); the help
   fallback (`packages/core/src/club-help.ts:38-41`); the reminder switch (`people/lib/invitation-reminders.ts:19-23`)
   against `club_core/i18n/en.json:155`; the empty-state keys; `docs/ops/go-live.md:9`, `:25`, `:27`; the four
   "design-only" banners; the payments notification types; the brief lines; D-048 and D-061.
4. Wrote `.ai/analysis/2026-12-30-gap-analysis-round-5.md`: 12 ranked proposals P53–P64 and 10 owner questions.

## Decisions

- Merged overlapping findings of the passes (the wrong restore text was found by all three; the help-guide gaps by two)
  into one proposal each.
- Removed a reason from my own draft that I could not ground ("clubs pay nothing during the
  pilot"); no prices or legal conclusions.
- The calendar feed spec's status, the coordinator restore permission, the reminder flag and the payer notice are owner
  questions, not Cezar proposals, because each changes a contract, a permission or money messaging.
- Kept P50, P52, P21–P23, P37, P38 parked as the issue demands; no Enterprise details.

## Files changed

- `.ai/analysis/2026-12-30-gap-analysis-round-5.md` (new)
- `.ai/runs/2026-12-30-issue-2120-gap-analysis-round-5.md` (this log)

## Commands and results

- `curl …/api/v1/runs`: no other run for 2120.
- `yarn guard`: no blocking findings.
- `yarn verify`: all 28 steps passed (after `yarn install --immutable` in the fresh worktree).

## Open problems / next steps

- The owner picks from the list at the session of 2026-12-31; the issues are filed afterwards.
