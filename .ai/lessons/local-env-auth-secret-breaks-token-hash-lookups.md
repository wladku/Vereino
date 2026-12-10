---
title: "The ephemeral runner pins AUTH_TOKEN_SECRET for the app and Playwright so a local .env AUTH_SECRET cannot split token hashes"
modules: ["platform", "facilities"]
areas: ["testing", "debugging"]
topics: ["integration-tests", "ephemeral-runner", "token-hash", "env", "worktrees"]
---

# The ephemeral runner pins AUTH_TOKEN_SECRET for the app and Playwright so a local .env AUTH_SECRET cannot split token hashes

**Context**: TEST-R10 (#280) failed in a cezar worktree at `heldRequest` with `[internal] no request row for the token`, before any assertion of the change. The request had been submitted (202) and confirmed (200). The same cause cost two failed local runs and a diagnostic on PR #1294 (TEST-SR08, #1244, 2026-12-07) and again on PR #1295 (TEST-SR08, TEST-035, 2026-12-08); TEST-035 and TEST-036 failed the same way. A fourth time on #1302 (PR #1305, 2026-12-08): `main`'s unchanged TEST-SR08 failed the same way in a fresh worktree, and passed with `AUTH_SECRET=` and `NEXTAUTH_SECRET=` set empty in the runner's shell.

**Problem**: `hashAuthToken` (an HMAC) takes its secret from `AUTH_TOKEN_SECRET`, then `AUTH_SECRET`, `NEXTAUTH_SECRET`, `JWT_SECRET`, in that order. `scripts/vereino-ephemeral.mjs` gave the app only a random `JWT_SECRET`, but the app also loads `packages/app/.env` (written by `yarn initialize`/`yarn setup` from `.env.example`): its non-empty `AUTH_SECRET` won on the server. The Playwright process does not load `.env`, so the fixtures (`requestIdByToken`, every lookup by `hashAuthToken(token)`) hashed with the runner's `JWT_SECRET` and never found the row. CI has no `.env`, so the same tests passed there.

**Rule**: Since #1303 `buildAppEnv` sets `AUTH_TOKEN_SECRET` to the run's secret in the one environment the app and the Playwright run both receive; dotenv never overrides a set variable, so no export is needed any more. Keep it there, and give any other process that hashes or verifies tokens for a run (a second app process a spec starts, a helper script) the runner's environment rather than a fresh one. A secret the app must keep against `.env` belongs in `buildAppEnv`, set (even to an empty string) rather than left out. Do not edit `.env` to work around such a split, and do not read a token-hash failure in setup as a bug of the change under test.

**Applies to**: `packages/app/scripts/vereino-ephemeral.mjs` (`buildAppEnv`), `packages/app/.ai/qa/tests/_fixtures/facility-requests.ts` and every fixture that calls `hashAuthToken`; local and worktree integration runs.
