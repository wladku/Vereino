# Run — security report for merges since 2026-11-29 (#1208)

- **Goal and trigger:** cezar run (`vereino-issue` workflow, label `cezar` on #1208, filed by the owner). OWASP-style security report over every PR merged into `main` since 2026-11-29 (E36–E40 and the rest of the window), made with `om-auto-sec-report`. It ships as a docs-only PR under `docs/compliance/`. Each high or critical finding gets its own issue; the medium findings go into one follow-up issue without `cezar`.
- **Issue:** #1208 · **Branch:** `docs/issue-1208-security-report-merges` · **Base:** `main` at `fe029a07`.
- **Route:** `om-auto-fix-issue` → `om-auto-sec-report 2026-11-29`. Docs-only, so no spec gate.

## Steps

1. **Start.**
   - Duplicate guard: no other queued or running run for #1208.
   - Claimed the issue: assignee, `in-progress`, and the `🤖` claim comment.
2. **Window: 158 PRs merged into `main` on or after 2026-11-29**, none into other bases.
   - 59 of them, merged up to `f8aa814f`, were already analysed by the previous report (`.ai/analysis/sec-report-since-2026-11-27.md`, #1032). They are carried over by reference, not re-analysed.
   - Excluded 11: the previous report #1065 and 10 run-log-only PRs.
   - Queue: 88 units (72 with code or config, 16 docs-only).
3. **Analysis.** Seven parallel analysts (batches A–G by area: account links, duties, open events, web push, SZSP and pilot register, ops/CI/Google Play, fixes and the rest) ran `om-auto-sec-report-pr` in sub-unit mode for every PR of their batch.
   - They followed one shared brief, with the exact finding-heading shape the lesson asks for.
   - They read the code read-only from this worktree at `fe029a07` and the PR diffs through `gh`.
   - Fragments stayed in the primary checkout's git-ignored `.ai/tmp/om-auto-sec-report/since-2026-11-29/`.
4. **Results:** 88 units, all complete. Totals: 0 blocker, 1 major, 17 minor, 44 nit, 213 info; 1 withheld.
5. **Re-checked the major finding (W-3, PR #1146, A07) against the code myself and confirmed it.** The detail is only in the private advisory. Production keeps the affected feature switch off.
6. **Disclosure.**
   - W-3 went to a private draft security advisory, plus the detail-free public issue #1222 (`security`, `question`, `priority-high`, no `cezar`).
   - The 17 medium findings are listed in #1223 (`security`, no `cezar`) with an owner-decision column.
   - Reworded one vector row of the #1146 fragment and one next step of the #1167 fragment that pointed toward the withheld weakness.
7. **Pre-publish gate on both artifacts.**
   - The first disclosure check found one hit: an analyst of another batch had named the withheld file in a next step of #1178. Reworded it, rebuilt the report, and the second check found nothing.
   - The secret-leak grep found nothing, and there is no trailing whitespace.
   - The HTML mirror was rendered with the installed `marked` and has no scripts or remote assets.

## Decisions

- **Location:** the report sits in `docs/compliance/`, as #1208 asks, with a row in its README. The earlier reports stay in `.ai/analysis/`.
- **Overlap with the previous report:** the 59 PRs it already covered are listed, not re-analysed. Every issue filed from it (#1048–#1064) is closed; the fixes merged in this window are analysed as units.
- **Severity mapping:** blocker = critical, major = high, minor = medium. W-3 needs an owner decision (it changes a spec design decision), so its issue carries `question` instead of `cezar`, as #1208 allows.
- **Withheld id:** the withheld finding is named W-3, to keep W-1 and W-2 of the previous report unambiguous.

## Files changed

- `docs/compliance/sec-report-since-2026-11-29.md`, `docs/compliance/sec-report-since-2026-11-29.html` (new)
- `docs/compliance/README.md` (index row)
- `.ai/lessons/security-findings-in-a-public-repo-go-to-a-private-advisory.md` (two rules added)
- this run log

## Open problems and next steps

- The withheld detail is kept locally in `.ai/tmp/om-auto-sec-report-pr/withheld/pr-1146-2026-12-06.md` in the primary checkout, and in the private advisory.
- **Recommended next run:** fix W-3 (#1222) through its advisory before the account-links switch goes on with real data, then re-run `om-auto-sec-report-pr` on the fixing PR.
- The owner triages #1223 and splits out the rows marked "owner: no" for autonomous runs.
- The private advisories of #1048 and #1049 are still drafts. Publish them once M-13 is fixed or accepted.
