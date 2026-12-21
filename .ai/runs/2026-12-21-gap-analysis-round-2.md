# Run: gap analysis round 2 (#1859)

- **Goal and trigger:** issue #1859 (owner, 2026-12-21, label `cezar`). The issue asks for a docs-only ranked list of
  next proposals (P10+) for the decision session of 2026-12-22 09:00 Europe/Warsaw.
- **Run:** Cezar task `f7d4d191`, workflow `vereino-issue`, branch `docs/issue-1859-gap-analysis-round-two`, base `main`
  at `031a8f1c0`.
- **Output:** `.ai/analysis/2026-12-22-gap-analysis-round-2.md`.

## Steps

1. Duplicate guard: no other queued or running run for #1859. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read round 1 (`.ai/analysis/2026-12-19-gap-analysis.md`), the open issues (61) and the commits since 2026-12-19.
3. Three read-only research subagents, each with a disjoint source set:
   - (a) the brief, #24 and the decision records;
   - (b) the active specs and their changelogs;
   - (c) the implemented specs, the 2026-12-13 mockup analysis and the bodies of the PRs merged since 2026-12-19.
4. Re-checked by hand every code claim behind a proposal:
   - `foundation/services/accounts.ts:403-416` (the re-send mails a 60-minute reset link);
   - `activities/services/absence-notices.ts:445` (the notice id is logged as the session id);
   - the `finally { setBusy(false); await refresh() }` blocks in four components;
   - the "My units" links;
   - the `lifts.calledUp` seam with no registration;
   - epic #1779 lists only S01, and #1853 excludes the undo of phase 2;
   - the brief's "no synthetic walkthrough" line;
   - D-036 point 1;
   - the D-063 move plan, step 4.
5. Corrected two subagent claims while checking:
   - the session page is `/club/occurrences/{id}`, not `/club/sessions/{id}`;
   - a derived "match squad" block already exists (`MatchSquad.tsx`, #682), so P18 is framed as the coach's own
     selection.
6. Wrote the analysis and this log. No issue, label, spec or code was changed.

## Decisions

- **Ranking:** rank 1–7 are what Cezar can build without the owner, the lawyer, the company or a real club, as the
  issue asks. Owner-gated capabilities come after them.
- **Excluded:** anything already in an open issue (E53, E54, E56, E58 phase 1, #1849, #1857, the go-live gates).
- **Enterprise items** are listed under "Not proposed". This includes D-063 step 4, which is gated on #853.

## Checks

The change is Markdown only. The docs checks that apply were run (results in the PR body):

- `yarn format:check`;
- `yarn lessons:check`;
- `yarn spec-changelogs:check`;
- `yarn spec-questions:check`.

## Open problems / next steps

- The owner picks from the list on 2026-12-22. Then `om-backlog` / `om-prepare-issue` file the chosen proposals.
