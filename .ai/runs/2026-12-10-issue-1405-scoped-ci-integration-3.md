# Run: PR #1407 — integration shard 3/9 failure (issue #1405)

- **Trigger:** cezar `vereino-pr` run `e41af99b-780b-4a40-bf01-224e9343392e`: required check `integration (shard 3/9)` concluded FAILURE on e2e1d6497 (CI run 48525551474).
- **Issue / PR / branch:** #1405 / #1407 / `ci/issue-1405-scoped-integration-tests` (worked on a detached HEAD, pushed with `git push origin HEAD:ci/issue-1405-scoped-integration-tests`).

## Steps

1. Duplicate guard: no other queued or running run for 1407/1405.
2. Read the failed shard log: 66 passed, 1 failed — `TEST-PW02` (`foundation/TEST-PW02-password-forms.spec.ts`).
   - Attempt 1: after the change-password save the page was sent to `/login?redirect=/backend/profile/change-password`, so `auth.profile.form.success` never showed.
   - Retry: `POST /api/auth/login` failed with `read ECONNRESET` from the app server.
3. Classified as a flake unrelated to the PR: the PR changes only CI tooling (`scripts/ci-scope.mjs`, `vereino-shard-plan.mjs`, `playwright.config.ts` narrowing by `VEREINO_SPECS`, `ci.yml`, docs). This run was a full-suite run (the PR changes `.github/`), so `VEREINO_SPECS` was empty and `shardTestMatch` returned the same files as before. No app code, no foundation/auth code changed.
4. Merged `origin/main` (f499bcdc8) into the PR head: clean, no conflicts, nothing under auth/foundation.
5. Ran the failing test locally on the merged head.

## Commands and results

- `yarn test:integration:vereino --filter TEST-PW02` → `1 passed (1.4m)`.
- `yarn test:scripts` → exit 0, coverage 100 % for all files.
- `yarn guard` → exit 0 (one non-blocking warning: `.github/workflows/ci.yml` agent rule file changed).

## Decisions

- No code change for the flake: the test passes locally and the failure path (session ended right after the password change, then a connection reset) points at the runner/app process, not at this PR. Pushing the merge of `main` reruns the whole suite.

## Open problems / next steps

- If TEST-PW02 fails again the same way, file a flake issue about the session renewal after an own password change (#876, `foundation/services/own-password.ts`).
- PR still needs a review (`review` label) and green required checks on the new head.
