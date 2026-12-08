# Run: issue #1303 — ephemeral runner sets AUTH_TOKEN_SECRET

- **Trigger**: cezar `vereino-issue` run `99a9c223` (label `cezar` on #1303, 2026-12-08).
- **Issue / branch**: #1303, `test/issue-1303-ephemeral-runner-auth-secret`. No spec (tooling fix, `direct`).

## Goal
A local `packages/app/.env` (with `AUTH_SECRET`) must no longer split the token-hash secret between the app and the Playwright process (lesson `local-env-auth-secret-breaks-token-hash-lookups`).

## Steps and decisions
1. Duplicate guard: no other queued/running run for #1303. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `buildAppEnv` in `packages/app/scripts/vereino-ephemeral.mjs` now sets `AUTH_TOKEN_SECRET` to the run's `secret` (the same value as `JWT_SECRET`). `runEphemeral` already passes that one env to `yarn start` and `yarn playwright test`, so both hash with it; dotenv never overrides a set variable. It also overrides an `AUTH_TOKEN_SECRET` exported in the caller's shell, which is harmless because both processes get the same value.
3. Unit tests: the env pins `AUTH_TOKEN_SECRET` to the given secret (over one in `baseEnv`) and to the random default secret.
4. Lesson rewritten: the manual export step is gone; the rule now says to keep the secret in `buildAppEnv` and hand other processes the runner's env.

## Files changed
- `packages/app/scripts/vereino-ephemeral.mjs`
- `packages/app/scripts/__tests__/vereino-ephemeral.test.mjs`
- `.ai/lessons/local-env-auth-secret-breaks-token-hash-lookups.md`
- this run log

## Commands and results
- `node --test --experimental-test-module-mocks --experimental-test-coverage … scripts/__tests__/vereino-ephemeral.test.mjs`: 39 passed, `vereino-ephemeral.mjs` 100 % lines/branches/functions.
- With `packages/app/.env` copied from `.env.example` (`AUTH_SECRET=change-me-dev-auth-secret`) and no `AUTH_TOKEN_SECRET` in the shell: `yarn test:integration:vereino --filter TEST-035` → `1 passed (1.7m)`. The `.env` was removed afterwards.
- `yarn lessons:check`: valid.
- `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps
None.
