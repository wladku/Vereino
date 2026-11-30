# Run: RSS guard for every test process (#977)

- **Goal and trigger:** cezar run `e80bc526` (workflow `vereino-issue`), issue #977 labelled `cezar` by the owner. Follow-up to #970 / PR #971: the heap cap does not stop a leak outside the V8 heap.
- **Issue:** https://github.com/wladku/Vereino/issues/977 (bug, no spec needed per the issue)
- **Branch:** `fix/issue-977-rss-guard-test-processes`

## Steps

1. Duplicate guard: no other queued or running run for #977. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Measured the RSS peak of every unit-test process before the change (`/usr/bin/time -v`, largest descendant): core 333 MiB, db 200 MiB, ui 494 MiB, app `test:scripts` 245 MiB, app jest 405 MiB.
3. Added `scripts/test-rss-guard.mjs` (pure threshold logic, side effects injected) and `scripts/test-rss-guard-preload.mjs` (the `--import` preload for `node --test`).
4. Wired it in: `--import ../../scripts/test-rss-guard-preload.mjs` in `packages/core|db|ui` `test` and `packages/app` `test:scripts`; `packages/app/jest.setup.ts` installs it with `expect.getState()` as the file/test source and stops it in `afterAll`.
5. Jest could not load the `.mjs` ("Must use import to load ES Module", ts-jest keeps `.mjs` as ESM); added `packages/app/scripts/jest-esm-transformer.cjs` and mapped only that file to it (lesson `jest-setup-loads-mjs-through-own-transformer`).
6. Unit tests `packages/app/scripts/__tests__/test-rss-guard.test.mjs` (100 % lines/branches/functions for both new files), including a check that every `node --test` suite keeps the preload.
7. AGENTS.md Validation: one sentence on the guard and why the heap cap is not enough.

## Decisions

- **Limit 2048 MiB** (`TEST_RSS_LIMIT_MB`, 0 = off): about 4x the largest measured peak (ui, 494 MiB), a quarter of the server watchdog's 8 GiB. The issue suggested ~3x; 2 GiB is the round value just above it.
- **Check every 1 s on an unref-ed interval:** it never keeps a finished process alive. Jest's timers are captured in the setup file before any test can install fake ones.
- **node --test test name:** in a per-file child (`NODE_TEST_CONTEXT` set) the preload registers root-level `beforeEach`/`afterEach` hooks of `node:test` and reports `t.fullName`; the runner process registers none.
- **Limitation:** an interval fires only between event-loop turns, so a purely synchronous allocation loop is left to the heap cap and the watchdog (documented in the module header and the lesson).

## Verification (throw-away tests, not committed)

- `node --test` (packages/core, `TEST_RSS_LIMIT_MB=1024`), a test pushing 64 MiB Buffers with `await` between them:
  `[test-rss-guard] process 4160647 uses 2036 MiB of memory (RSS), above the limit of 1024 MiB (TEST_RSS_LIMIT_MB): stopping it.` / `file: …/leak.test.mjs` / `test: suite > leaks buffers`; the file failed after 1.13 s.
- `npx jest --config jest.config.cjs src/__rssleak__` (same leak): `uses 2218 MiB … file: …/src/__rssleak__/leak.test.ts … test: suite leaks buffers`, `process.exit called with "1"`, exit 1 after 1.6 s. With `--maxWorkers=4` and the foundation suites, jest retried the crashed file in new workers, then reported `Test Suites: 1 failed, 25 passed`, exit 1, in 6 s.
- Suites with the guard: core 191, db 12, ui 314, app `test:scripts` 873, app jest 2503 tests, all pass; wall times and peaks unchanged (ui 3.6 s/502 MiB, core 1.0 s/331 MiB, jest 2.7 s/288 MiB).
- `yarn verify`: first run failed at `typecheck` (`jest.setup.ts`: `Cannot find name 'expect'`/`'afterAll'`, and the `timers` option inferred as `typeof globalThis`); fixed by importing `afterAll`, `expect` from `@jest/globals` and a JSDoc type on `installRssGuard`. Then `format:check` failed on the new test file (`yarn format`). Final full run: `[verify] all 25 step(s) passed`.
- `yarn guard`: no blocking findings (one warning: `AGENTS.md` changed).

## Files changed

- `scripts/test-rss-guard.mjs`, `scripts/test-rss-guard-preload.mjs` (new)
- `packages/app/scripts/jest-esm-transformer.cjs` (new), `packages/app/jest.config.cjs`, `packages/app/jest.setup.ts`
- `packages/app/scripts/__tests__/test-rss-guard.test.mjs` (new)
- `packages/{app,core,db,ui}/package.json` (test scripts)
- `AGENTS.md`, `.ai/lessons/jest-setup-loads-mjs-through-own-transformer.md`, this log

## Open problems / next steps

- No integration tests touched (test setup only).
- Mistake during cleanup: `rm -rf $HOME/tmp/tmp.*` removed every mktemp directory under `~/tmp`, not only this run's, while the runs for #978, #980 and #984 were active; any temp files they kept there are gone. Clean up by the exact path you created, never by a glob over a shared directory.
