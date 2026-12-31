# Run — issue #2136: the runbook records the baseline before the families are invited (P61)

- **Goal and trigger:** cezar run (workflow `vereino-issue`, `om-auto-fix-issue`), queued by the `cezar` label on #2136.
- **Issue / branch:** #2136; `docs/issue-2136-runbook-records-baseline-before`. No spec: docs only, route `direct`.
- **Source:** `.ai/analysis/2026-12-30-gap-analysis-round-5.md`, P61.

## Steps

1. Duplicate guard: no other queued or running run for #2136. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Re-checked the references on `main`: the baseline line in
   `.ai/specs/implemented/2026-10-20-vereino-club-management.md` (*Overview and Success Measures*, Baseline); the
   product brief's *Collection plan* entries for the treasurer's baseline and the Messenger count (template
   `research/templates/data-request.md`); `docs/ops/clubs.md` had no "baseline" and counted A01 only after the send.
3. Added to `docs/ops/clubs.md`:
   - §5, a block **Before you invite: record the baseline** before 5a: the counts to ask for (treasurer: number of
     families and overdue amount at the end of the last month; one group's Messenger declarations for 4 weeks), one
     data request each from the template, counts only, kept outside the public repository, the issue records only the
     date;
   - §4 hand-over, one bullet so the 4-week Messenger count starts at the hand-over;
   - *How the families activated their accounts*, one sentence comparing the baseline group's row with its count.

## Decisions

- The step sits in §5 before 5a, not in the widget: it is operator work and adds no app text, so no i18n catalog
  changes. The runbook is an English operator document (repository language); "both languages" in the issue applies
  to new UI or help texts, and this change adds none.
- Filled data requests and figures stay outside the repository, like the interview notes ("not public"), per the
  issue's "no real club data".
- No spec changelog row: the club management spec's baseline line is unchanged; the runbook only executes it.

## Files changed

- `docs/ops/clubs.md`
- `.ai/runs/2026-12-30-issue-2136-runbook-baseline-before-invite.md`

## Commands and results

- `yarn verify` — all 28 steps passed (build 225 s); lint printed one existing warning in `packages/ui/src/member/error-summary-model.ts`, not touched here.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- The operator runs the step with the first club; the brief's *Collection plan* owner fields stay as they are.
