# Run log: gap analysis round 4 (#2089)

- **Goal and trigger:** issue #2089 (owner, 2026-12-28, label `cezar`): write
  `.ai/analysis/2026-12-29-gap-analysis-round-4.md` with ranked proposals P39+ for the 2026-12-29 decision session.
- **Run:** cezar task `1610492f-a5ac-4a85-b192-20a8436f3424`, workflow `vereino-issue`, branch
  `docs/issue-2089-gap-analysis-round-four`, base `main` at `8b5dab768`.

## Steps

1. Duplicate guard: no other queued or running run for #2089. Claimed the issue (assignee, `in-progress`, claim
   comment).
2. Read round 3 (`.ai/analysis/2026-12-26-gap-analysis-round-3.md`) for shape and exclusions; listed open issues (55),
   open PRs (20), PRs merged since 2026-12-25 (64) and closed issues.
3. Three read-only subagent passes (Explore), in parallel: (A) brief, #24, decision records, backlog; (B) active specs
   and changelogs; (C) the first two weeks on the phone, PR bodies, run logs, help pages, upstream drafts, lessons.
4. Re-checked by hand every code claim behind a proposal: start steps (`packages/core/src/club-start-steps.ts`), import
   template and mapping, duplicate matcher callers, member composer kinds, declaration share scope, the cancel,
   restore, reopen, reverse and bank import route features, the second-factor reset and `failedCodesKey`, the invalid
   invitation page, the coordinator guide label, the season plan spec banner, the grant settlement status line, and
   the brief lines cited in P44 and P51.
5. Wrote the analysis: 14 proposals P39–P52, ranks 1–8 buildable by Cezar alone, 10 owner questions with recommended
   answers.

## Decisions

- The stale "48 hours" in the help guides is left out: open PR #2086 fixes it. P40 waits for #2086 (same files).
- Social sign-in share, persisted "activated via" channel and the rest of call-up phase 3 are not proposed (reasons in
  the document). P21–P23, P37 and P38 are not proposed again (no new evidence).
- Closing epics #1756, #1757, #2025 and the fixed #1664 is listed as owner housekeeping; the run touches no other issue.
- The `om-gap-analysis` batch engine was not used (no `platform` profile), as in rounds 1–3.

## Files changed

- `.ai/analysis/2026-12-29-gap-analysis-round-4.md` (new)
- `.ai/runs/2026-12-28-issue-2089-gap-analysis-round-4.md` (this log)

## Commands and results

- `yarn verify` was not run in full: docs only, no code, spec or catalogue change.
- `yarn guard`: "No blocking findings." `yarn secrets:check`: "No secrets or real e-mail addresses found."
  `yarn glossary:check`: "0 problem(s)".

## Open problems / next steps

- The owner picks from the list on 2026-12-29; the chosen items are then filed as issues.
