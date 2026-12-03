# Manual QA scenarios for changes merged since 27 November (#1031)

- **Date:** 2026-12-02
- **Agent / tool:** Claude Code (Opus 5.5), Cezar run, `om-auto-fix-issue` → `om-auto-qa-scenarios`
- **Trigger:** the `cezar` label on issue #1031 (opened by the owner)
- **Spec / issue / branch:** issue [#1031](https://github.com/wladku/Vereino/issues/1031); branch `docs/issue-1031-manual-qa-scenarios`
- **Status:** completed

## Goal

Run `om-auto-qa-scenarios` for PRs merged since 2026-11-27 (previous report: #843, `qa-scenarios-2026-11-26`) and ship
the report as a docs PR. Write it for the owner and for the pilot coaches who test on staging (phone first for every
role except the administrator), use only the fictional pilot club data, and cover at least parent lifts, the pilot
register and the administrator's pilot view, SZSP copy view phases 1–4, invitation links/QR and the installable app,
section sign-up and the cash handover.

## Steps

1. Duplicate guard: no other queued or running run for #1031. Claimed #1031 (assignee, `in-progress`, `🤖` claim
   comment naming this run, worktree and branch).
2. Enumerated merged PRs in three date chunks (27–28 November, 29–30 November, 1–2 December): 47 + 33 + 30 = 110,
   every chunk under the 250 limit, all into `main`. Excluded #854 (the previous report). #831, #835 and #837 were
   open-PR sections (Q3, Q4, Q1) of the previous report and are only listed. 106 PRs are new.
3. Listed open PRs: SZSP phases 2–4 are open (#1029, #1025 with `merge-train-failed`, #1026), so they get "not yet
   merged" cards (Q1–Q3) for the owner's sandbox preview. The cash handover (#795) merged on 26 November, before the
   window; it gets one regression card for the pilot coaches, as the issue asks.
4. Ran five read-only research subagents (Sonnet) in parallel with disjoint PR sets: lifts, cash handover and moving
   one session; pilot seed and pilot register; guardians (invitation links, installable app, section sign-up, image
   consent and photos, password change); SZSP and training; sign-in, keys, platform upgrade and the VPS. Each read the
   PRs, diffs, routes and `pl.json` catalogs and wrote a fragment outside the repository. The lifts agent first put
   every lifts PR under "no manual check" (my brief said the lifts spec and decision were context only); it was sent
   back and added three lifts cards.
5. Edited the fragments: filled the back-office route of the cash custody list (`/backend/payments/cash-custody`)
   and the allowed `VEREINO_ENVIRONMENT` values (`docs/ops/deploy.md`); replaced English texts and a realistic
   example person name that sat in Polish quotes; replaced illustrative child names with descriptions.
6. Built the markdown and HTML from the same data with a throw-away generator outside the repository, which
   renumbers the cards (S01–S35 merged, Q1–Q3 open) and the cross-references between them.

## Decisions

- Kept the previous report's structure (order table, cards, no-check list, unresolved items, appendix) so the owner
  reads both the same way. Areas: lifts and cash; pilot programme; guardians; SZSP and training; sign-in, keys,
  platform and VPS.
- Open SZSP PRs come after the merged scenarios: the pilot coaches test merged work on staging; the Q-cards are for
  the owner's sandbox preview and a re-check after merge.
- The window starts on 2026-11-27; the previous report covered PRs merged up to 26 November.

## Files changed

- `.ai/qa/scenarios/qa-scenarios-2026-12-02.md`
- `.ai/qa/scenarios/qa-scenarios-2026-12-02.html`
- `.ai/runs/2026-12-02-issue-1031-qa-scenarios-since-27-november.md`

## Commands and results

- `gh pr list --state merged --search "merged:<range>" --limit 250` per chunk → 110 PRs, none truncated.
- `gh pr list --state open` → 4 open PRs: #1029, #1025, #1026 (SZSP) and the draft release PR #732.
- Generator → 38 cards (S01–S35: 14 P0, 16 P1, 5 P2; Q1–Q3 open) covering 48 of the 106 new PRs; 58 in "no manual
  check"; every new PR in exactly one of the two; 27 unresolved items; appendix 113 entries (110 merged + 3 open),
  each once.
- GraphQL `issueOrPullRequest` over the 96 linked numbers → 0 mismatches (pull vs issue).
- Label check: every quoted „label” was searched in the Polish catalogs on `main` and in the open PRs' diffs; the
  misses left are interpolated templates („Bez transportu: N”) and fictional pilot data names („Orliki”).
- Self-check: links only to `github.com/wladku/Vereino/(pull|issues)/<n>`, no script, handler, import or `src=` in
  the HTML, no diff hunks, no credential-shaped strings.
- `yarn verify` → see the PR body.

## Open problems

- 27 unresolved items are listed in the report, most about what the pilot seed already contains (lifts switched on,
  a second guardian, a treasurer account, the certification level) and a few unverified labels.
- No integration tests were run: the change is documentation only.
