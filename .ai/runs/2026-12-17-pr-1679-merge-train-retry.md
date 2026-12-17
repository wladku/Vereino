# Run: PR #1679 — second merge train failure (issue #1676)

- **Trigger:** Cezar run `82d57493-0cc8-4def-a4d2-1a63859954bb` (`om-auto-fix-pr`, workflow `vereino-pr`): PR #1679 labelled `merge-train-failed` again after the batch of 2026-12-16T23:55Z.
- **PR:** https://github.com/wladku/Vereino/pull/1679 — **Issue:** https://github.com/wladku/Vereino/issues/1676
- **Branch:** `fix/issue-1676-public-groups-youngest-first` (detached HEAD, pushed with `git push origin HEAD:<branch>`).
- **Previous run:** `.ai/runs/2026-12-16-pr-1679-merge-train-retry.md` (Docker Hub pull failures, no code change).

## Goal

Find why the second train batch failed on #1679 and make the PR trainable again.

## Steps

1. Duplicate guard: no other queued or running run for #1679 or #1676.
2. `merge-train/verdict` on head `202bafe59` = failure, target batch commit `43b65ff48`; CI run 49926843710. Failed jobs: `integration (shard 8/9)` and the `integration` summary; Docker Hub pulls worked this time.
3. Shard 8: 78 passed, 1 failed, `club_core/ISSUE-485-home-route-and-titles.spec.ts`. That test ran right after this PR's `ISSUE-1676` (which passed), but the two share no data: ISSUE-1676 uses random slugs.
   - Attempt 1: `apiRequestContext.post: read ECONNRESET` on `POST /api/auth/login` (`getAuthToken` at line 119, after `signInBrowser`), a transient connection reset after the test had published its club under the fixed home slug `qa-home-club`.
   - Retry: `publish` answered 409 `{"error":"This address is already taken. Choose another one.","code":"public_slug_taken"}` (`_fixtures/publication.ts:83`, test line 72).
4. Root cause in the test (pre-existing, not the PR's change): the PR #1562 clean-up (lesson `fixed-public-slug-test-unpublishes-before-cleanup`) only switched the page off. `club.cleanup()` leaves the club's settings row, and its `public_slug` keeps the unique index, so a retry can never publish `qa-home-club` again. The clean-up did run: the log has no "could not switch the home club page off" warning.
5. Fix (`packages/app/.ai/qa/tests/club_core/ISSUE-485-home-route-and-titles.spec.ts`): the test tracks `holdsHomeSlug` (set after `publish`, never cleared) and in `finally` sends `{ publicSlug: null, publication: { enabled: false } }` (valid: `clubPublicationProblem` only requires a slug while the page is on), failing soft with a warning. Lesson updated.
6. `origin/main` was already merged into the head (no new commits on `main` since `cb47db3c8`).

## Decisions

- Fix the test's clean-up rather than retry ECONNRESET: the reset is transient and the retry exists for it. What broke the batch is that the retry could not pass.
- Release the slug in every path, not only on failure, so a second run against the same database also starts clean.
- Not this PR's scope, but the PR is the one the train blames, and the fix is a small change to one test file nobody else touches.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-485-` with a temporary, uncommitted copy of the spec (`ISSUE-485-zz-local-second-run.spec.ts`, `workers: 1`), which runs the test a second time against the same database, as the retry does: **2 passed (2.0 m)**.
- Oracle, the same two copies of the spec as it was before this run (`--no-build`): run 1 passed, the second copy failed on both attempts with `{"error":"This address is already taken. Choose another one.","code":"public_slug_taken"}`, the error of the train batch.
- `yarn tsc --noEmit -p .ai/qa/tests/tsconfig.json` (in `packages/app`) — ok; `yarn qa-texts:check` — 0 problems; `yarn lessons:check` — valid; `yarn guard` — no blocking findings.

## Open problems

- The `ECONNRESET` on `POST /api/auth/login` itself is not explained; it shows up as a rare transient (PR #1562 shard 7, this batch's shard 8).
