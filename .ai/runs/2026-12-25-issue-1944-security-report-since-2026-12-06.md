# Run — security report for merges since 2026-12-06 (#1944)

- **Goal and trigger:** cezar run (`vereino-issue` workflow, label `cezar` on #1944, filed by the owner on 2026-12-25). An OWASP-style security report, made with `om-auto-sec-report`, over every PR merged into `main` since 2026-12-06. It ships as a docs-only PR in `.ai/analysis/`. Access-touching units come first: routes and scopes, invitations and personal links, public pages and framing, the calendar feed, imports and module seams.
- **Issue:** #1944 · **Branch:** `docs/issue-1944-security-report-merges` · **Base:** `main` at `7eee7848f`.
- **Route:** `om-auto-fix-issue` → `om-auto-sec-report 2026-12-06`. Docs-only, so no spec gate.

## Steps

1. **Start.**
   - Duplicate guard: no other queued or running run for #1944.
   - Claimed the issue: assignee, `in-progress`, and the `🤖` claim comment.
2. **Window.** 397 PRs were merged into `main` on or after 2026-12-06, none into other bases.
   - The previous report (`docs/compliance/sec-report-since-2026-11-29.md`) analysed up to `fe029a07` (#1206). 13 PRs (#1188–#1206) are carried over by reference.
   - Excluded 1: that report's own PR, #1226.
   - Queue: 383 units (308 with code, configuration, CI or tests; 75 docs-only).
3. **Analysis.** Nine parallel analysts ran `om-auto-sec-report-pr` in sub-unit mode, one shared brief (`.ai/tmp/om-auto-sec-report/since-2026-12-06/BRIEF.md`, git-ignored). Batches by area:
   - A: `club_core`, `pilot_register`
   - B: `people`, `account_links`
   - C1/C2: `activities`
   - D: `payments`, `facilities`
   - E: `foundation`, `web_push`, `communication`, app shell
   - F: `training`, `club_documents`, `groups`, `enrolment`, `lifts`, `duties`
   - G: ops, CI, scripts, shared packages, tests
   - H: docs (Sonnet)

   They read the code read-only in this worktree and the PR diffs through `gh`.
4. **Results.** All 383 units are complete. Totals: 0 blocker, 0 major, 13 minor, 32 nit, 496 info; 3 withheld (W-5 in #1248, W-6 in #1292, W-7 in #1906, all minor).
5. **Verification.** I re-checked all three withheld findings against `main` myself and confirmed them. For W-5 I checked only that the file and the variable name exist, never the value. I also spot-checked the public minor findings (#1745, #1751, #1829, #1295) against the code.
6. **Disclosure.**
   - #1944 asks that a finding exploitable on `main` reach the owner in the run summary only. So the three withheld findings have no advisory and no public issue, only placeholders in the report.
   - Reworded hints in the withheld units' fragments (vector names, one intro sentence, one next step) and in one fragment that pointed at #1906.
   - The token gate then hit 11 info lines of other units that cite the same widely used account files. Reworded them to module level.
7. **Issues.**
   - Filed #1954 (calendar feed revocation), #1955 (contract notes erasure, `cezar`), #1956 (release-please token), #1957 (tenant deny letter case, `cezar`) and #1958 (Enterprise platform grants, `question`).
   - The five A09/A04 audit-log findings joined the open #1664 through a comment. Of these, `facilities.rental_series.cancel_from` is new to #1664.
8. **Pre-publish gate on both artifacts.** Disclosure check (tokens of all three withheld files, run over the aggregate and its HTML): no hit. Secret-leak grep: no hit. No trailing whitespace. The HTML mirror was rendered with the installed `marked` (raw HTML dropped, links `rel="noopener noreferrer"`) and has no scripts or remote assets.

## Decisions

- **Location:** `.ai/analysis/`, as #1944 asks (the previous report went to `docs/compliance/` on that issue's request).
- **Withheld ids:** W-5 to W-7 continue W-1 to W-4 of the earlier reports.
- **Withheld threshold:** minor and higher, when a realistic actor below club administrator can exploit it on `main`. Admin-only and defence-in-depth findings stay public.
- **Deduplication:** findings already covered by the open #1664 were added there instead of becoming new issues. Every new issue was searched against open and closed issues first.
- **`cezar` label:** only where the fix needs no owner decision, no secrets and not the private Enterprise package.

## Files changed

- `.ai/analysis/sec-report-since-2026-12-06.md`, `.ai/analysis/sec-report-since-2026-12-06.html` (new)
- `.ai/lessons/security-findings-in-a-public-repo-go-to-a-private-advisory.md` (three rules added)
- this run log

No code changes.

## Open problems and next steps

- The withheld detail is kept only in the git-ignored files `.ai/tmp/om-auto-sec-report-pr/withheld/pr-{1248,1292,1906}-2026-12-25.md` of this worktree, and in the run summary to the owner.
- The unit heading of #1248 is that PR's public title. Next to the W-5 placeholder it hints at the area. The PR title cannot change, so the owner should act on W-5 first.
- **Recommended next run:** fix W-5, W-6 and W-7 from the private hand-off, then re-run `om-auto-sec-report-pr` on each fixing PR.
