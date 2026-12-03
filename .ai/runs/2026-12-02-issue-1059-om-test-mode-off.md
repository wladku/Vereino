# Run: #1059 — keep OM_TEST_MODE off in .env.example

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #1059), skill `om-auto-fix-issue`.
- **Issue:** #1059 (security report #1032, A05 Security Misconfiguration; origin PR #914 / #912).
- **Branch:** `fix/issue-1059-keep-om-test-mode-off-in-env-example`.
- **Route:** `debugging` (direct fix, no spec).

## Goal

`packages/app/.env.example` set `OM_TEST_MODE=1`, so any deployment copied from it outside Railway or a Vereino VPS
(where the boot check refuses it) silently captured every e-mail, sign-in codes included, to a file. Keep the switch
commented in the example and let `yarn setup` turn it on only in the local `.env` it creates, so a clean clone still
signs in (#912).

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run for #1059. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `packages/app/.env.example`: `OM_TEST_MODE=1` → `# OM_TEST_MODE=1`; comment rewritten (setup turns it on; a manual
   copy uncomments it; refused on Railway or a VPS).
3. `scripts/setup.mjs`: new `withEnvValue(text, key, value)` (replaces a line that sets the key, commented or not, but
   never a sentence that only mentions it, e.g. `# OM_TEST_MODE=1 appends every e-mail …`); `localEnvText` now sets
   `OM_TEST_MODE=1` and `OM_TEST_EMAIL_CAPTURE_PATH`.
4. `packages/app/scripts/__tests__/setup.test.mjs`: updated expectations, a `withEnvValue` test, and a test reading the
   real `.env.example` (capture off there, on in the setup's local `.env`, same line count).
5. `README.md`: installer step 4 and the manual `cp` step mention the capture switch.

## Decisions

- Chose the first acceptance option (setup writes it) over a `NODE_ENV=production` boot refusal: `yarn
  test:integration:vereino` runs a production build with `OM_TEST_MODE=1`, so a production refusal would need an
  integration-runner exception and widens the boot contract (BACKWARD_COMPATIBILITY.md: boot check rules).
- Other copiers of `.env.example` (`packages/app/scripts/setup.mjs` via `yarn initialize`, `dev.mjs`) are left as they
  are: the root `yarn setup` env step runs first on a clean clone, and the integration runner and image smoke set
  `OM_TEST_MODE` themselves.

## Files changed

- `packages/app/.env.example`, `scripts/setup.mjs`, `packages/app/scripts/__tests__/setup.test.mjs`, `README.md`,
  this log.

## Commands and results

- `node --test … scripts/__tests__/setup.test.mjs` (in `packages/app`): 40/40 pass.
- `yarn verify` (first run): 24 steps passed, `build` reported FAIL after 75 s with only Turbopack tracing warnings and no
  compile error; the session hit a provider usage limit at that moment, so the build was cut off.
  `yarn verify --from build`: pass (50 s).
- `yarn verify` (full, final): all 25 steps passed.
- No integration test was added or changed; the integration runner and the image smoke set `OM_TEST_MODE` themselves.
  The #912 clean-clone sign-in is covered by the unit test that runs the setup's env step on the real `.env.example`
  and finds `OM_TEST_MODE=1` and the capture path in the local `.env` (the same content as before this change).

## Open problems / next steps

- None known.
