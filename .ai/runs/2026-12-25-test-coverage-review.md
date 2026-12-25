# Run: test coverage review of built specs (#1960)

- **Goal:** compare the acceptance criteria of the built specs with the integration and unit tests, list criteria that
  no test proves, rank them by harm, file at most 10 issues, one test file each.
- **Trigger:** issue #1960 (owner, 2026-12-25), run by cezar (`om-auto-fix-issue`, vereino overrides).
- **Branch:** `docs/issue-1960-test-coverage-review`. **Base:** `main` at `7eee7848f`.
- **Spec:** none (analysis only, no code change).

## Steps

1. Duplicate guard: a second run for #1960 was queued after this one; this run is the earliest and proceeded. Claimed
   the issue (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
2. Split the built specs into ten disjoint sets (access, links and the second factor, money, facilities, personal data,
   foundation, activities, enrolment, UI and seed, clubs and guardians). Ten read-only subagents each wrote a table of
   gaps, using one shared brief (read the test's assertions, "none" only after reading the candidate files, rank 1–5,
   flag likely defects, keep any exploitable access defect private).
3. Re-checked by hand every row marked "likely" or "not verified":
   - AC-M04 (club notices and an e-mail override) is a likely defect. `createClubNotificationBatch` sets no channel,
     the platform override replaces the declared channels, and club administrators hold `notifications.*`.
   - AC-L07 (former guardian) is not a defect: the grant is built from guardianships active today,
     `people/lib/people-rules.ts:161`.
   - AC-L13 (editing another person's message) is not a defect: the target person is the author,
     `communication/commands/threads.ts:841`.
4. Searched open and closed issues and open PRs for duplicates (second factor, rate limits, other-section coordinator,
   redo, notification channels, club host, treasurer statements, former guardian, duties, enrolment tokens, departure
   roles). Found none.
5. Filed #1968–#1976 (test only: `quality`, `cezar`, `risk-low`, `priority-medium`) and #1977 (`bug`, `quality`,
   `risk-medium`, no `cezar`).
6. Merged the ten tables into `.ai/analysis/2026-12-25-test-coverage-review.md` and linked the issue numbers.

## Decisions

- Tooling and process specs and nine in-progress specs were not checked. They are listed in the analysis, with the
  recommended next ones.
- When one criterion spanned several existing test files, each issue asks for one new test file, so that one issue is
  one test file.
- #1977 has no `cezar` label. It changes a shared helper (risk-medium), and the owner's approval covers `risk-low` fixes
  only. It is listed in the PR with a recommendation.
- The rank-2 conditional charge checks (three test files) were left unfiled because of the cap of 10. Rank-1 gaps came
  first, following the owner's order.
- No exploitable access defect was found, so the owner got no private note.

## Files changed

- `.ai/analysis/2026-12-25-test-coverage-review.md` (new)
- `.ai/runs/2026-12-25-test-coverage-review.md` (new)
- `.ai/lessons/assertions-inside-if-prove-nothing.md` (new)

## Commands and results

- `yarn format:check`, `yarn secrets:check`, `yarn lessons:check`, `yarn spec-changelogs:check`, `yarn guard`: see the PR
  body for the results.
- No integration test was added or changed, so none was run.

## Open problems and next steps

- The owner decides on `cezar` for #1977 and picks from the unfiled list in the analysis ("For the owner").
- Next round: the training outlines and medical expiry spec, then the key store and the family invitations.
