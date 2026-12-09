# Run: answer Q05 of the product brief with the owner's stop criterion

- **Trigger**: owner request from the decision session of 2026-12-09 (cezar task).
- **Branch**: `docs/brief-q05-stop-criterion`
- **Issue/spec**: `.ai/specs/product-brief.md`, open question Q05; no issue.

## Goal

Record the owner decision of 2026-12-09 as the answer to Q05 ("What observation would make the team stop or substantially revise the project?"): if, 3 months after the pilot starts on production, fewer than 2 clubs record attendance and payments in Vereino every week, the team reviews the project and changes direction. Q18 (the pilot club) stays open.

## Steps

1. Read the brief's Decisions, Kill criteria, Goals and success criteria, Open questions and Definition of Ready addendum, and the latest decision record (D-056) for the format.
2. Added the decision record `research/decisions/D-057-pilot-usage-stop-criterion.md`.
3. Brief: D57 row in Decisions; Q05 status set to answered with the date; Kill criteria rewritten around D57 (the two earlier revision triggers kept); one stop-threshold line under Goals and success criteria; the Definition of Ready addendum and the source list (`D-001…D-057`) updated.

## Decisions

- A decision record for D57, like every other row of the decisions table, so the row has a `[DOCUMENT]` source.
- The "Why" of D-057 is marked as this record's reading: the owner gave the threshold, not its reasons.
- The start date and the exact weekly count are recorded as open details, not invented: the pilot club (Q18) is not chosen.
- The Kill criteria sentence "No date for choosing the pilot club is set (Q05)" now points to Q18, the question it is about.
- Q18 untouched.

## Files changed

- `.ai/specs/product-brief.md`
- `.ai/specs/research/decisions/D-057-pilot-usage-stop-criterion.md` (new)
- `.ai/runs/2026-12-09-brief-q05-stop-criterion.md` (this log)

## Commands and results

- `yarn verify`: all 27 steps passed (exit 0).

## Open problems and next steps

- Before the pilot starts: define what counts as one week of use and where it is read (for example from the pilot register).
