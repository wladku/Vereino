# Run: issue #912 — a clean clone cannot sign in (second-factor e-mail without a local transport)

- **Goal and trigger:** Cezar task (`om-auto-fix-issue`, label `cezar`) for #912, opened by the owner. After `yarn setup` on a clean clone the superadmin must be able to sign in, the guide must say where the e-mail code lands, and the second factor stays on.
- **Spec:** none needed (bug fix). ENG-TEST-19 / ENG-AC-05 of `.ai/specs/2026-10-21-engineering-standards-and-patterns.md` gets a changelog row for the Linux re-run.
- **Branch:** `fix/issue-912-clean-clone-sign-in-email`.

## Steps

1. Claimed #912 (assignee, `in-progress`, 🤖 claim comment naming this worktree and branch).
2. Traced the failure. The second-factor gate (`foundation/services/second-factor/gate.ts`) sends the code through `foundation.emailSender`, which calls the platform's `sendEmail`. With `OM_TEST_MODE=1` the platform appends the e-mail to the capture and treats delivery as disabled, so no transport is needed. Without it, the communication-channels transport throws `SYSTEM_EMAIL_CHANNEL_NOT_CONFIGURED`, and the gate answers 503 `second_factor_unavailable`.
3. Checked what else `OM_TEST_MODE=1` changes in the installed platform: the test rate-limit and telemetry opt-ins need extra variables and a header or cookie; there is one test-only undo interceptor on `auth.users.update`; and the inbox reply send refuses with 503. All are harmless on a local run.
4. Checked that it cannot reach a deployment. The Railway boot check refuses `OM_TEST_MODE` (`vereino-boot-env.mjs`). The Docker runner stage copies named directories only, never `packages/app/.env`. `docs/ops/deploy.md` already lists it under "Never set".
5. Implemented and committed `927eec1a`:
   - `.env.example`: `OM_TEST_MODE=1` on, with a "LOCAL RUNS ONLY" note, and a `# OM_TEST_EMAIL_CAPTURE_PATH=` placeholder.
   - `scripts/setup.mjs` env step: writes `OM_TEST_EMAIL_CAPTURE_PATH=<repo>/packages/app/.mercato/email-capture.jsonl` (ignored by git, not the shared temp directory) and prints the path and `yarn dev:mail`.
   - `packages/app/scripts/vereino-dev-mail.mjs` and `yarn dev:mail` (root and app): print the newest captured e-mails with the sign-in code; `--to` and `--count` narrow the output.
   - `packages/app/scripts/vereino-dev-warmup.mjs`, wired into `dev-runtime.mjs`: on a second-factor challenge the warmup skips `/backend`. When the code e-mail cannot be sent it stops at once and names the fix. `dev-memory-sampler.mjs` accepts the shorter completion line.
   - `CONTRIBUTING.md` → *Local setup* names the step.
6. Linux clean-clone run (ENG-TEST-19 re-run): see `docs/ops/clean-clone-setup.md`. Logs with passwords and codes redacted are in the cockpit artifacts of this task.
7. Recorded the lesson `sign-in-requirements-must-keep-the-clean-clone-working`, the spec changelog row, and this log.

## Decisions

- **Capture on in `.env.example` rather than written only by setup.** `dev.mjs` and `mercato` also copy `.env.example` to `.env` when none exists, so the fix had to work without `yarn setup`. Setup adds only the private capture path; without it the platform default (OS temp directory) applies, and `yarn dev:mail` reads that too.
- **The warmup does not finish the second factor itself.** The challenge cap is 5 per user per hour (`CHALLENGE_HOURLY_LIMIT`), so a warmup that verified codes would use up the user's own sign-ins. It opens one challenge, as it did before, and skips the authenticated step.
- **No refusal of `OM_TEST_MODE` when `NODE_ENV=production`.** The integration stack runs a production build with it, so the existing Railway refusal stays the guard, as the issue asked ("as today").
- **`yarn dev` itself was not run.** The host's inotify limits are below the preflight's minimum, and this run may not change host settings. The dev runtime that owns the warmup was started directly.

## Files changed

- `packages/app/.env.example`, `scripts/setup.mjs`, `package.json`, `packages/app/package.json`
- `packages/app/scripts/vereino-dev-mail.mjs` (new), `packages/app/scripts/vereino-dev-warmup.mjs` (new), `packages/app/scripts/dev-runtime.mjs`, `packages/app/scripts/dev-memory-sampler.mjs`
- `packages/app/scripts/__tests__/vereino-dev-mail.test.mjs` (new), `packages/app/scripts/__tests__/vereino-dev-warmup.test.mjs` (new), `packages/app/scripts/__tests__/setup.test.mjs`
- `CONTRIBUTING.md`, `docs/ops/clean-clone-setup.md`
- `.ai/specs/changelog/2026-10-21-engineering-standards-and-patterns/2026-11-28-issue-912-eng-test-19-linux-rerun.md` (new)
- `.ai/lessons/sign-in-requirements-must-keep-the-clean-clone-working.md` (new)
- `.ai/runs/2026-11-28-issue-912-clean-clone-sign-in-email.md` (this file)

## Commands and results

- `yarn test:scripts`: `tests 746, pass 746, fail 0`; coverage 100 % lines, branches and functions, including `vereino-dev-mail.mjs`, `vereino-dev-warmup.mjs` and `setup.mjs`.
- Clean clone, `yarn setup --no-dev`, first attempt: `done env … local e-mails (sign-in codes) go to …/packages/app/.mercato/email-capture.jsonl, read them with: yarn dev:mail`, then `FAIL database` because `redis … can't open config file '/usr/local/etc/redis/redis.conf': Permission denied`. The cause was the `0700` temp directory of this run. PostgreSQL was started alone, and the second attempt gave `done generate / migrate / initialize` and `exit=0`.
- Dev runtime (port 3912): `📄 Warmed /login in 12.2s (200)`, `🔐 Warmed POST /api/auth/login in 4.5s (200)`, `🔑 Skipped authenticated /backend: the warmup account needs a second-factor code (read it with: yarn dev:mail)`, `🚪 Login flow warmed in 16.7s`.
- Sign-in: `login 200` with `secondFactor.method=email_code`, code from `yarn dev:mail --to superadmin@acme.com`, `verify 200` with a full token, `GET /backend 200`.
- With `OM_TEST_MODE=0`: `⚠️ Warmup incomplete: login warmup failed: the sign-in code e-mail could not be sent: set OM_TEST_MODE=1 in packages/app/.env (local runs only), restart yarn dev and read the code with: yarn dev:mail` (no retries).
- The first attempt at the negative check failed with `EADDRINUSE :3912`: killing the first runtime by its pid left `next dev` and the workers running. They were stopped by pid, and the second runtime was started with `setsid` and stopped by process group.
- Cleanup: compose project `vereino-issue912` removed with its volumes and network, clone deleted, no process left.
- Gate: see below and the PR.

## Open problems / next steps

- The Windows 11 row of ENG-TEST-19 stays with the owner (#578).
- The `tsconfig.json` rewrite on Windows is out of scope (#912).
