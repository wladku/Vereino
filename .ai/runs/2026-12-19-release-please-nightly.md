# Run: release-please nightly with a CI-starting token (PR #732)

- **Date:** 2026-12-19
- **Trigger:** cezar quick-task, owner decision of 2026-12-19 on PR #732 ("fix the workflow, keep the release").
- **Branch:** `ci/release-please-nightly` (off `origin/main` `db9c98ca8`)
- **Spec:** `.ai/specs/2026-10-21-engineering-standards-and-patterns.md` (ADR-021, S14.1, ENG-12)

## Goal

The release pull request #732 never got a green CI run: every push to `main` (batch train, ~every 1.5 h) made
release-please rewrite it with `GITHUB_TOKEN` (no CI) and the workflow turned it back into a draft. Change the release
workflow so release-please updates the PR once a day at night (plus manual dispatch), the rewritten PR gets a full CI
run, and the PR passes through the merge train like any other. Workflow and docs only.

## Steps

1. Read the owner comments on PR #732 (2026-12-05 status, 2026-12-19 decision), `release.yml`, `ci.yml` triggers,
   `docs/ops/github-settings.md` sections 6–7 and the train's eligibility (`scripts/merge-train-plan.mjs`: drafts and
   skip labels left out, MT-D02 holds only `risk-high` + `needs-qa`; release PRs are `risk-low`).
2. `release.yml`: trigger `schedule` (`17 2 * * *`) + `workflow_dispatch` instead of `push: main`; release-please
   `token: secrets.MERGE_TRAIN_TOKEN || github.token`; the re-draft step runs only in the fallback without the secret;
   header comment rewritten.
3. `docs/ops/github-settings.md`: section 7 documents the schedule, the token choice and alternatives, the fallback and
   the new release steps (no close/reopen; mark ready when green; the train merges it); section 6 names the second reader
   of `MERGE_TRAIN_TOKEN`.
4. Engineering standards spec: S14.1 sentence and the event-flow row; changelog file
   `.ai/specs/changelog/2026-10-21-engineering-standards-and-patterns/2026-12-19-release-please-nightly.md`.

## Decisions

- **Token, not a dispatched CI run:** `MERGE_TRAIN_TOKEN` already exists with Contents, Pull requests and Issues write,
  so a push with it starts the normal `pull_request: synchronize` CI and the required checks land on the head like on any
  PR. A `workflow_dispatch` of `ci.yml` would need a new trigger, scope and concurrency path in CI; a new token or
  GitHub App would need a settings change, which the task excludes.
- **Keep `draft-pull-request: true`:** the merge train merges every ready PR with green checks, so the draft remains the
  owner's "cut a version now" switch; the nightly rewrite no longer un-readies it when CI runs.
- **02:17 UTC:** night in Warsaw, off the full hour that GitHub's scheduler crowds.
- Fallback to the old draft behaviour when the secret is unset, so the workflow never hands the train a head without CI.

## Files changed

- `.github/workflows/release.yml`
- `docs/ops/github-settings.md`
- `.ai/specs/2026-10-21-engineering-standards-and-patterns.md`
- `.ai/specs/changelog/2026-10-21-engineering-standards-and-patterns/2026-12-19-release-please-nightly.md`
- `.ai/runs/2026-12-19-release-please-nightly.md`

## Commands and results

See the PR body (checks run before the push).

## Open problems / next steps

- After merge, the first nightly run (or a manual *Run workflow*) rewrites #732 with the token and starts its CI; the
  owner then marks it ready, the train merges it, and the owner tags `v0.1.0` (section 7 steps 4–5).
- A nightly rewrite while the release PR rides a batch drops that batch (`head-moved`) once; documented in section 7.
- No repository settings were changed, the train was not dispatched, nothing was merged, no owner-only label was set.
