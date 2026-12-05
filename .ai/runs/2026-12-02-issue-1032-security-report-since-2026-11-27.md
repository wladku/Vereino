# Run — security report for merges since 2026-11-27 (#1032)

- **Goal and trigger:** cezar run (`vereino-issue` workflow, label `cezar` on #1032, filed by the owner): OWASP-style security report over every PR merged into `main` since 2026-11-27, with `om-auto-sec-report`, shipped as a docs PR; each confirmed medium-or-higher finding filed as its own issue.
- **Issue:** #1032 · **Branch:** `docs/issue-1032-security-report-since-2026-11-27` · **Base:** `main` at `f8aa814f`.
- **Route:** `om-auto-fix-issue` → `om-auto-sec-report 2026-11-27` (docs-only, no spec gate).

## Steps

1. Duplicate guard: no other queued or running run for #1032. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Window: 110 PRs merged into `main` on or after 2026-11-27 (none into other bases). Excluded 5 run-log-only PRs (#952, #933, #932, #931, #921). Queue: 105 units (83 with code or config, 22 docs-only).
3. Ran `om-auto-sec-report` with the window `2026-11-27`. The publish mode is `pr` because #1032 asks for a docs PR; the config default is `local`. `--max-units` was raised to cover all 105 units. Eight parallel subagents (batches A–H, grouped by area) each ran `om-auto-sec-report-pr` in sub-unit mode for every PR of their batch. They followed one shared brief, read the code read-only from this worktree at `main@f8aa814f` and its PR diffs through `gh`, and created no per-unit worktrees. Fragments and the ledger stayed in the primary checkout's git-ignored `.ai/tmp/om-auto-sec-report/since-2026-11-27/`.
4. Results: 105 units, 104 complete. #887 (Open Mercato upgrade, 106 files) is partial: the dev scripts were skimmed by name only. Totals: 0 blocker, 2 major, 16 minor, 17 nit, 52 info.
5. Re-checked both major findings against the code myself.
   - W-1 (PR #888, A01): confirmed in `people.persons.share_invitation`. The spec's *Security* section does not cover this case.
   - W-2 (PR #835, A08): confirmed in the workflow file. The fork-PR approval policy is `first_time_contributors`. On 2026-12-02 no self-hosted runner was registered and the opt-in variable was unset, so W-2 is not reachable today.
   - Spot-checked six minor findings (#875, #914, #949, #831, #991, #814) at main.
6. Disclosure: the repository is public, so both majors are withheld. Each went to a private draft security advisory (GHSA-xgpj-542m-q4f6, GHSA-m6rp-jm8p-cp2q) and got a detail-free public issue (#1048, #1049), following lesson `security-findings-in-a-public-repo-go-to-a-private-advisory`. Per that lesson I removed the `cezar` label from #1048 and reworded indirect hints in the #888 and #835 fragments.
7. Filed 15 issues for the confirmed minor (= medium) findings: #1050 to #1064, `cezar` where the fix needs no owner decision. #920's design note was not filed: the spec accepts it.
8. Pre-publish gate on both artifacts: the disclosure check against both withheld files found nothing, the secret-leak grep found nothing, there is no trailing whitespace, and the only personal-data or hostname hit is the loopback address. The HTML mirror was rendered with the installed `marked` and has no scripts or remote assets.

## Decisions

- **Severity mapping:** "medium or higher" in #1032 means minor and above, matching the report convention (minor = medium) used in `sec-report-whole-codebase-2026-11-26`.
- **Docs-only PRs** (specs, decisions) were analysed as units for their design intent instead of being excluded. Only run-log-only PRs were excluded, as the skill says.
- **Consolidated next steps** are a curated, deduplicated list; every unit's full next-step list stays in its fragment.

## Files changed

- `.ai/analysis/sec-report-since-2026-11-27.md`, `.ai/analysis/sec-report-since-2026-11-27.html` (new)
- `.ai/lessons/security-findings-in-a-public-repo-go-to-a-private-advisory.md` (two rules added)
- this run log

## Open problems and next steps

- The withheld detail is kept locally in `.ai/tmp/om-auto-sec-report-pr/withheld/pr-888-2026-12-02.md` and `pr-835-2026-12-02.md` in the primary checkout, and in the two private advisories.
- Recommended next run: fix W-1 (#1048) through its advisory, then re-run `om-auto-sec-report-pr` on the fixing PR.
- Finish the partial unit with `om-auto-sec-report-pr pr:887 --deep-scan`.
