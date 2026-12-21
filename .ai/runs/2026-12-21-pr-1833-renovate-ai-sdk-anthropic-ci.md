# Run: red `integration (shard 5/10)` on the Renovate PR #1833 (`@ai-sdk/anthropic` 4.0.121)

- **Date:** 2026-12-21
- **Trigger:** cezar `vereino-pr` run 733896de (`om-auto-fix-pr 1833`) after the required check
  `integration (shard 5/10)` of run 50765997224 failed; an earlier run (73f951d2) had resolved the PR's conflict with `main`
- **Issue / PR:** none / #1833
- **Branch:** PR head `renovate/ai-sdk-anthropic-4.x-lockfile` (`36a9c902`, nothing pushed to it); test fix and this log on
  `test/lifts-phone-leak-check-uuid-flake`

## Goal

Tell whether the red shard comes from the lockfile bump or is a flake, and get the required checks green without changing
anything that is not broken.

## Steps

1. Duplicate guard: the only other run for #1833 is 73f951d2 (status done, created earlier); no queued or running one.
2. The PR head is 0 commits behind `origin/main`, so there was nothing to merge in. Diff against `main`: `yarn.lock` only,
   the `^4.0.1`/`^4.0.44` ranges of `@ai-sdk/anthropic` now resolve to 4.0.121 (dedupe), and the orphaned 4.0.116 and
   `@ai-sdk/provider-utils@5.0.89` entries are gone. No Ask First item.
3. Job 156657119001 log: 81 passed, 1 skipped, 1 failed — `TEST-LF12` (lifts), both attempts, at
   `expect(JSON.stringify(view.body)).not.toContain('600')`. The received body holds no phone (`counterpartPhone: null`);
   the `600` is UUID hex: `requestId` `0a490d40-14e0-4e16-b600-ecae37c32142` (attempt 1) and
   `557e27b3-b7bf-434c-b76e-cdd670600b98` (retry). The lifts module does not use `@ai-sdk`.
   Verdict: a flake caused by a test bug, not by the bump.
4. After the run completed, `gh run rerun 50765997224 --failed` (attempt 2).
5. Root cause fix on a separate PR (the Renovate PR stays a lockfile-only change): the three bare `'600'` leak checks in
   `TEST-LF12` and `TEST-LF06` now use `not.toMatch(/\+48|600 /)`, the pattern `TEST-LF06` already used for the G2
   view: it still catches the seeded phones (`+48 600 100 200`, `+48 600 300 400`, returned verbatim) and never matches
   a UUID, which holds no `+` or space.

## Files changed

- `packages/app/.ai/qa/tests/lifts/TEST-LF12-teen.spec.ts`
- `packages/app/.ai/qa/tests/lifts/TEST-LF06-circle-and-phones.spec.ts`
- `.ai/lessons/leak-check-on-a-json-body-matches-the-secret-shape.md`
- `.ai/runs/2026-12-21-pr-1833-renovate-ai-sdk-anthropic-ci.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-LF12`: 1 passed (1.5m)
- `yarn test:integration:vereino --filter TEST-LF06`: 1 passed (1.5m)
- Rerun of shard 5/10 on #1833 (job 156729992476): still running when this log was committed; result goes into the run summary and the PR comment

## Open problems / next steps

- None for #1833 once the rerun is green; the merge stays with the train.
