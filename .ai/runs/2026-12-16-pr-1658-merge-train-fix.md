# Run: PR #1658 merge train failure (ISSUE-1409)

- **Trigger:** cezar `vereino-pr` run: merge train batch `3718191` (main `3b49769` + PR #1658) failed integration
  shard 3/9, `people/ISSUE-1409-extra-data-export-contributor.spec.ts`.
- **Issue / PR / branch:** #1638 / #1658 / `feat/issue-1638-training-data-export` (worked on a detached HEAD).

## Steps

1. Duplicate guard: no other queued or running run for 1658.
2. Detached HEAD at `origin/feat/issue-1638-training-data-export`, merged `origin/main` (no conflicts).
3. Read the CI log (run 49723790674): `expect(document.sections.at(-1)?.table).toBe('qa_fixture_rows')` received
   `training_authors`, on the first try and the retry — deterministic, not a flake.
4. Cause: `dataExportContributors` puts the extra modules (outside `DATA_EXPORT_CONTRIBUTOR_MODULES`) after the listed
   ones, sorted by module id. This PR adds `training`, the app's first real extra contributor; `qa_fixture` < `training`,
   so the fixture is no longer the last section. The app behaves as #1409 specifies; the test's "last" assumption was
   stale.
5. Fix: the test asserts that only sections of modules whose id sorts after `qa_fixture` follow the fixture's section
   (after every listed module, extras by id). The existing check that the document without the fixture equals the
   baseline still pins every other section and its order.
6. Lesson `extra-data-export-contributor-is-not-last`.

## Decisions

- No change to `people/services/data-export.ts` or to `training`'s registration: the order is the #1409 contract, and
  #1638 keeps `training` outside the listed modules.

## Commands and results

- See the PR comment of this run for the local `yarn test:integration:vereino --filter ISSUE-1409` / `ISSUE-1638`
  results.

## Open problems / next steps

- None.
