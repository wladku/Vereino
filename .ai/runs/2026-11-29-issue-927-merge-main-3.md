# Run: merge main into PR #928 a third time (#927)

- **Trigger:** cezar run of `om-auto-fix-pr 928`; the PR was `DIRTY` (`merge-train-conflict`) after #930 and #939 landed on `main`.
- **Branch:** `refactor/issue-927-clear-om-0-10-advisories`, worked on a detached HEAD at its origin tip (`d0368d70`), pushed with `git push origin HEAD:<branch>`; no force-push, no rewritten history.

## Steps and decisions

1. Merged `origin/main` (`79d88846`). One conflict: `packages/app/.ai/qa/tests/lifts/TEST-LF03-offers.spec.ts`. `main` (#930) fixed the same passenger-order flake inside the test (it sorts the received names); this PR fixes it on the server (`names.passengers` in `lifts/services/views.ts`, kept by the merge) and asserts the sorted order. Kept the PR's side: it proves the server order is deterministic, which `main`'s test-side sort would not.
2. Checked #930's new lifts code for the same flake: `TEST-LF14` already sorts the car passengers it reads; the new `lifts/services/transport.ts` is not touched by this PR.
3. No Ask First item: no migration, dependency or contract change.

## Files changed (this run)

- merge of `main` (conflict resolution in `TEST-LF03-offers.spec.ts`)
- this run log

## Commands and results

- `yarn verify` on the merged tree: all 24 steps passed.
- `yarn test:integration:vereino --filter TEST-LF03`: first attempt did not start a test (`Next.js production server exited unexpectedly with exit code 143`, a SIGTERM during start-up, environment); re-run: 1 passed (1.2m).
- `yarn test:integration:vereino --filter TEST-LF14`: 1 passed (1.4m).

## Open problems / next steps

- None beyond the merge train.
