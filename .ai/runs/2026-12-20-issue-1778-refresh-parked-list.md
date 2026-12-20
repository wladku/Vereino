# Run — refresh the parked list and the brief's *Later* line (#1778)

- **Goal and trigger:** cezar task `a7bf1375-a0f8-43d6-8c66-51a0c2cc48f8` (workflow `vereino-issue`), skill `om-auto-fix-issue` with the repo override, issue #1778 (E55-S11, epic #1758, gap analysis P8).
- **Spec / issue / branch:** `.ai/specs/product-brief.md`, `.ai/analysis/2026-12-19-gap-analysis.md` (P8); #1778, parked list #24; `docs/issue-1778-refresh-parked-list`.

## Steps

1. Duplicate guard: the only other run for #1778 (`85cd2d10…`) was cancelled and created after this one; claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read #1778, #24 (body and the two owner-decision comments of 2026-12-19), P8 and question 4 of the gap analysis, and the brief's Scope, Non-goals (N02, N05, N10, N12, N17) and Decisions (D14, D23, D45, D47, D51, D53, D54, D55).
3. Rewrote the brief's *Later* line: kept parked online payment for renters (N05), receipts and invoices for order campaigns (D23, N17), projects beyond grant settlement and a club's own domain (Q-M02, D47); recorded push with a native app as covered for Android by D53/E38 and D55/E40 with iOS later; listed what was built (E39, E36, A05) and what was taken back (E58 fixture import, E56 calendar feed).
4. Posted the refreshed list on #24.

## Decisions

- No new decision row: the issue records decisions and changes none. The Android coverage rests on D53 and D55 (both already active) and the owner's answer to question 4 of the analysis, recorded on #24 on 2026-12-19.
- No spec changelog file: the product brief has no changelog folder; its history is the Scope line itself and git.
- Only the fictional example club is named; no real club names.

## Files changed

- `.ai/specs/product-brief.md` (Scope → *Later*)
- `.ai/runs/2026-12-20-issue-1778-refresh-parked-list.md`

## Commands and results

- See the PR body for the `yarn verify` result.

## Open problems / next steps

- None. #24 stays open as the parked list.
