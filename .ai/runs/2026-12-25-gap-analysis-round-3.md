# Run: gap analysis round 3 (#1961)

- **Goal and trigger:** issue #1961 (owner, 2026-12-25, label `cezar`). The issue asks for a docs-only ranked list of
  next proposals (P24+) for the decision session of 2026-12-26 09:00 Europe/Warsaw.
- **Run:** Cezar task `57df1e37`, workflow `vereino-issue`, branch `docs/issue-1961-gap-analysis-round-3`, base `main`
  at `7eee7848f`.
- **Output:** `.ai/analysis/2026-12-26-gap-analysis-round-3.md`.

## Steps

1. Duplicate guard: one later queued run for #1961 (`13944e88`, created 08:58Z); this run (08:46Z) is the earliest
   and does the work. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read round 2, the owner decision on #1859 (2026-12-22), the 66 open issues and the 66 PRs merged since 2026-12-21.
3. Three read-only research subagents, each with a disjoint source set:
   - (a) the brief, #24, the decision records and the backlog;
   - (b) the active specs and their changelogs, plus the specs moved to `implemented/` this week;
   - (c) the synthetic walkthrough of #1880, the phone UX review round 3, the bodies of the PRs merged since
     2026-12-21, the upstream drafts and the new lessons.
4. Re-checked by hand every code claim behind a proposal:
   - the unticked boxes of the club, E53, call-up and fixture import specs, and that every named TEST file exists;
   - 45 files outside `.ai/runs` link to the club spec;
   - `BulkInvitationsPage.tsx:128-139` (Reason column only on `noBirthDate`) and `email_taken` text;
   - the "joined" counter texts and that TEST-FI06 reads them through `uiText`;
   - `pilot-indicators.ts` counts accounts only; `InvitationLink` has `createdByUserId`, `usedCount`, `lastUsedAt`;
   - `clubHelpHref` has one caller; `docs/help/` has three roles; `docs/ops/clubs.md` names no bulk invitation;
   - the #1852 run log note on the CLI role sync and the cache;
   - the 48-hour text of the first invitation and the E53 non-goal (`:69`);
   - no "chat" text in `people` or `groups`; no squad in `share-text.ts`; `SQUAD_ACTIVITY_TYPES`;
   - D-042 "Old pending handovers" and no handover reminder job; the brief's stale counts; Q16 closed.
5. Dropped two subagent candidates while checking: coach cash payouts (Q16 closed it, no new evidence) and the bulk
   invitation of adults (Q-FI03 decided it). Merged "lifts follow the squad" into P34's phase 3 list.
6. Wrote the analysis and this log. No issue, label, spec or code was changed.

## Decisions

- **Ranking:** rank 1–8 are what Cezar can build without the owner, a lawyer, the company or a real club, as the issue
  asks. Owner-gated items follow.
- **Synthetic findings** are marked `[SYNTHETIC]` and are only used for cheap, reversible slices.
- **P31** (role withdrawal and the cache) is worded as an investigation of what an already public run log records; if
  anything security-relevant shows up, the owner is told privately.
- **Excluded:** P21–P23 (parked by the owner), anything in an open issue or PR (#1944–#1966 included), Enterprise
  ideas beyond their names.

## Checks

The change is Markdown only. The docs checks that apply were run (results in the PR body).

## Open problems / next steps

- The owner picks from the list on 2026-12-26. Then `om-backlog` / `om-prepare-issue` file the chosen proposals.
