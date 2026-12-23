# Run: issue #1939 — the OAuth fake's fixed port can be taken during a long shard

- **Trigger**: cezar `vereino-issue` run `11732cbb-532a-4e43-ac8d-242bbdc0a34f` on the `cezar` label of #1939 (owner issue).
- **Skill**: `om-auto-fix-issue` with the repo-local override.
- **Branch**: `test/issue-1939-oauth-fake-fixed-port`.

## Goal

`ISSUE-628` and the identity specs cannot fail on `EADDRINUSE` for `VEREINO_QA_OAUTH_FAKE_PORT`.

## Root cause

`runEphemeral` picked the fake's port with `findEphemeralPort` (listen on 0, close) and gave it to the app at boot; a
spec listened on it much later (`seedFoundation` about 45 minutes into a CI shard). Between the two the port was free for
any other process on the shared runner, including as the source port of an outgoing connection (it comes from the same
ephemeral range).

## Decisions

- **Hold the port for the whole run** instead of retrying on `EADDRINUSE`: a retry only helps when the other holder
  lets go soon, a long-lived connection would not. The runner starts a TCP relay (`scripts/vereino-oauth-fake-relay.mjs`)
  on a free port before the app boots and keeps it until the run ends; that port is `VEREINO_QA_OAUTH_FAKE_PORT`.
- **Registration through a file**, `VEREINO_QA_OAUTH_FAKE_TARGET_FILE` in the run's state directory: the fake listens on
  port 0, writes its port (write + rename) and removes it on stop when it still holds its own port. The relay reads it
  per connection and closes a connection at once when nothing is registered. TCP piping keeps HTTP keep-alive and the
  `hang` behaviour intact.
- **Playwright runs through `runYarnAsync`** (spawn, not `spawnSync`): the relay lives in the runner's process, whose
  event loop must keep running during the suite.
- `findEphemeralPort` is removed (no other caller); `startOAuthFake(port)` with an explicit port still listens there
  itself, and without the runner's target file it falls back to the old behaviour.

## Files changed

- `packages/app/scripts/vereino-oauth-fake-relay.mjs` (new) and `scripts/__tests__/vereino-oauth-fake-relay.test.mjs`
- `packages/app/scripts/vereino-ephemeral.mjs` and its test
- `packages/app/.ai/qa/tests/foundation/identity/_fixtures/google-fake.ts`
- `packages/app/src/modules/foundation/README.md`
- `.ai/lessons/test-runner-holds-a-fixed-port-for-the-whole-run.md`

## Commands and results

- `yarn test:scripts`: 1152 pass, 0 fail; `vereino-ephemeral.mjs` and `vereino-oauth-fake-relay.mjs` at 100 % lines,
  branches and functions.
- `yarn lessons:check`: valid.
- `yarn test:integration:vereino --filter TEST-S01`: 1 passed (2.3m), including the hanging token endpoint (`hang`)
  through the relay.
- `yarn test:integration:vereino --filter ISSUE-628-cross-club-isolation`: 1 passed (7.2m).
- `yarn verify`: every step up to `format:check` passed; `format:check` failed on the new files, fixed with
  `yarn format` (whitespace only), then `yarn verify --from format:check`: all remaining steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None known. CI shards will show the relay in use; a spec that starts the fake outside the runner keeps the old
  direct listen.
