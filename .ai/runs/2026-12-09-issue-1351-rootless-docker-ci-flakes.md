# Run: rootless Docker port flakes and image-smoke failures on the self-hosted slots (#1351)

- **Trigger:** Cezar run `b2bdc7a9-2a93-4478-bf03-83558cbc91a9`, `om-auto-fix-issue` for #1351 (label `cezar`, filed by the owner, 2026-12-09).
- **Issue:** #1351. **Branch:** `fix/issue-1351-rootless-docker-ci-flakes`. **Related:** #1336, PR #1337 (runner-side fixes, still open; this PR touches none of its lines).
- **Route:** `debugging` + `testing` (CI tooling); direct fix, no spec (bug).

## Goal

Make the integration shards, `perf` and `image-smoke` pass on the self-hosted `vereino-ci` slots, and document the fix in the runner runbook, without changing `maxParallel`, automations, the repository variable or the server by hand.

## Steps and findings

1. Duplicate guard: no other queued or running run for #1351. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the failed job logs of runs 48157654466, 48168951474, 48157204601, 48209420153 and the `image-smoke` job of every CI run since 2026-12-08 19:00 UTC (21 runs).
   - **Integration shards and `perf`:** every failure is `RootlessKit PortManager.AddPort(): listen tcp4 0.0.0.0:<port>: bind: address already in use`, with ports 32796–33071: the rootless daemon allocates host ports in RootlessKit's network namespace from the ephemeral range, where it cannot see the host's own sockets on the same ports. `perf` (run 48209420153) is the same cause (Vault start). Shard failures with "runner has received a shutdown signal" were runners being stopped, not this bug.
   - **`image-smoke`, two different causes** (the issue saw only the first):
     - 6 runs (20:11–21:32 UTC): `yarn workspaces focus @vereino/app --production` in the `Dockerfile` crashed with ``The `onCancel` handler was attached after the promise settled``. In Yarn 4.17.1's bundled got 11 the crash comes from the retry path (`emit("retry")` → `onCancel` attached after settle), so any retried download inside the build kills Yarn. The runner-side Yarn settings of PR #1337 do not reach a build's `RUN` step.
     - 10 runs (all others, including the latest): `FAIL no-store — sign-in as the smoke account failed (POST /api/auth/login 503)`. The app log shows `EACCES: permission denied, open '/smoke-capture/email-capture.jsonl'`: the capture directory came from `mktemp -d` under the slot's private `/tmp` (`PrivateTmp=yes`), which the rootless daemon (outside the namespace) does not see, so it mounted an empty directory of its own that uid 1001 cannot write. Deterministic on the slots.
     - Run 48138090946 (19:06): Docker socket not visible, fixed by #1336.
3. Fixes (job side only; no server change, so no owner step besides the existing one):
   - `packages/app/scripts/vereino-container-start.mjs` (new): `isPortBindError`, `startWithPortRetry` (5 attempts, growing wait, only on the port-bind error).
   - `vereino-ephemeral.mjs` `startDatabase` and `vereino-ephemeral-vault.mjs` `startVault` start through it (Ryuk is started inside the first `start()` and retried by Testcontainers on the next one; `GenericContainer.start()` is safe to call again).
   - `scripts/image-smoke.sh`: capture directory and step log under `RUNNER_TEMP`; `docker build` again (up to 3) only on the Yarn crash; the app's `docker run -p` again (up to 3) only on the port-bind error.
   - Runbook `docs/ops/ci-runners.md`: new section *Shared rootless Docker: what jobs must allow for (#1351)*; the *Ports* bullet points to it.
   - Lesson `ci-slot-bind-mounts-never-from-private-tmp`.

## Decisions

- Retry on the exact error rather than choosing host ports ourselves: the daemon's allocator moves to the next port, so a retry nearly always succeeds, and the code stays small. Self-chosen ports would still race between slots and need the same retry.
- Fix the `/tmp` mount instead of moving `image-smoke` to `ubuntu-latest`: the issue allowed both, but moving would hide a real incompatibility that the next job with a bind mount would hit again.
- Retry the image build in the smoke script instead of changing the production `Dockerfile` (no `YARN_*` build args): the deployed image build stays as it is.
- No change to `scripts/ci-runner-setup.sh`: nothing on the server causes these failures; a machine-wide `ip_local_port_range` change was rejected as a system setting.

## Commands and results

- `node --test` of `vereino-container-start.test.mjs`, `vereino-ephemeral.test.mjs`, `vereino-ephemeral-vault.test.mjs` with coverage: all pass, 100 % lines/branches/functions for the three files (a `for (;;)` loop first left an unreachable branch at 93.33 %; rewritten as a recursive attempt).
- `yarn lessons:check`: valid (the first try rejected the area `ci`; now `testing`, `debugging`).
- `RUNNER_TEMP=<private dir> scripts/image-smoke.sh` against this server's Docker: `[image-smoke] PASS: pre-deploy, initialize, app (Redis cache) and worker run from the runner image …`, exit 0 (sign-in with the captured second-factor code works with the capture directory under `RUNNER_TEMP`).
- `yarn verify`: the first run failed at `format:check` (`4 unformatted`, the new and edited script files); after `yarn format`, `yarn verify --from format:check` passed all remaining steps (`[verify] all 21 step(s) passed`); every step before `format:check` had passed in the first run on the same code.
- `yarn test:integration:vereino --filter ISSUE-1152` (starts the real PostgreSQL and Vault through `startWithPortRetry`): `1 passed (1.5m)`, exit 0.

## Open problems / next steps

- The owner turns `CI_SELF_HOSTED` back on after this PR and #1337 are merged (issue constraint); watch the first full runs for `host port taken` lines in the integration logs to see how often the retry fires.
- A Docker daemon per slot, or bot branches off the slots, remain open choices of the runbook.
