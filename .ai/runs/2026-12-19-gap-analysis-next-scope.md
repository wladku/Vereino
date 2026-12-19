# Run: gap analysis for the next scope (E05 #24)

- **Trigger:** cezar run `8dbecaa7` (`quick-task`), owner decision of 2026-12-19 on #24.
- **Branch:** `docs/issue-24-gap-analysis`, reset to `origin/main` at `db9c98ca8`.
- **Output:** `.ai/analysis/2026-12-19-gap-analysis.md`.

## Goal

Run a docs-only gap analysis of `main` against the product brief, every active spec and the parked list of #24. The
output is a ranked list of proposed epics and stories, each with value, size, dependencies, Ask First items and lawyer
items, preferring work that lets a club start in January 2027 on staging. No issues are created and no `cezar` label
is added.

## Steps

1. Duplicate guard: the only other running run was a different task (release PR #732), so this run went ahead.
2. Read the issue #24 body and every owner comment, the brief's Scope, Open questions and Riskiest assumptions, the
   backlog, the onboarding runbook `docs/ops/clubs.md` and `docs/compliance/legal-verification.md`.
3. Listed the open issues and the checklist and last comment of each open epic (`gh issue view`).
4. Two read-only Explore subagents surveyed the 21 active specs: unbuilt phases, unticked criteria, open questions,
   lawyer and Ask First items, each spot-checked in code.
5. Re-checked by hand the gaps the proposals rest on:
   - no bulk invitation command (`people/commands/accounts.ts`, `imports.ts`);
   - no calendar feed (no `text/calendar` or `.ics` in `packages/app/src`);
   - the dashboard widgets that exist;
   - the 2026-12-13 leftovers (B-01, B-34, P-07);
   - the IDs in the lawyer table.
6. Wrote the analysis.

## Decisions

- The `om-gap-analysis` batch engine was not used. It grades requirements against the platform through a `platform`
  config and interactive phase stops, and this repository has neither, the same as the 2026-12-13 analysis. Its
  evidence rule was kept.
- The ranking puts launch friction (family invitations, the administrator's first steps, the lawyer list, the
  production gate list) above new capabilities, because the approved product is built and the January start is the
  goal.
- Enterprise work (E41–E47, E50, the operator usage statistics and CRM after #1739) is listed but not ranked: it is
  built in the private repository.
- Only the fictional club KS Victoria is named. Owner comments on #853 contain other club labels; they are not
  repeated here.

## Results

- Checks run on the docs change: see the PR body (`yarn format:check`, `yarn secrets:check`, `yarn glossary:check`,
  `yarn lessons:check`, `yarn spec-changelogs:check`, `yarn guard`).

## Open problems / next steps

- The owner answers the five questions at the end of the analysis in a decision session. `om-backlog` then files the
  approved proposals.
