# Run log — #1336 fifth failure: slots see no rootless Docker socket; download timeouts (PR #1337)

- **Trigger**: cezar run `054d4d83-40b2-4d35-976d-eed22c5d6a79` (workflow `vereino-pr`, skill `om-auto-fix-pr`), owner
  instruction 2026-12-08 ~20:45 CET: the runner user's rootless Docker runs and `/run/user/999/docker.sock` exists on the
  host, yet jobs fail with `dial unix /run/user/999/docker.sock: no such file or directory` and Testcontainers' `Could
  not find a working container runtime strategy`; cause found by the owner (`ProtectHome=tmpfs` also covers
  `/run/user`). Second problem: connect timeouts while 12 slots install at once (corepack fetching Yarn:
  `ConnectTimeoutError` to 104.16.169.120:443; Yarn 4.17.1 `onCancel handler was attached after the promise settled`
  in browser-smoke *Install dependencies*).
- **Issue / PR**: #1336 / #1337, branch `fix/issue-1336-slot-units-chdir-first-start` (detached HEAD at its tip, pushed
  with `git push origin HEAD:fix/issue-1336-slot-units-chdir-first-start`). No spec (bug fix, `direct`). Nothing run on
  the server with sudo; `CI_SELF_HOSTED` left unset.

## Steps

1. Duplicate guard: no other queued/running run for 1336/1337.
2. Unit: `BindPaths=/run/user/$uid` next to `BindPaths=$home` (other users' runtime directories stay hidden).
3. Audits: `audit_runtime_dir` (install, status: warns when the installed unit lacks the bind) and `audit_slot_sockets`
   (status: `nsenter -t <MainPID> -m test -S /run/user/<uid>/docker.sock` for every running slot).
4. `scripts/check-ci-runners.mjs`: `SETUP_ISOLATION` requires `BindPaths=/run/user/$uid`; new `SETUP_FORBIDDEN` refuses a
   bind of `/run/user` as a whole.
5. Network mitigation (no new dependency, SLOTS unchanged):
   - `install_package_manager`: `corepack install` of the checkout's `packageManager` (hash-verified by corepack) into
     the root-owned `/opt/vereino-ci/corepack`, stamped, skipped when unchanged; `reset-slot` copies it to the slot's
     `HOME/.cache/node/corepack` (corepack's default cache), so no job downloads Yarn.
   - `JOB_YARN_ENV`: `YARN_NETWORK_CONCURRENCY=16`, `YARN_HTTP_TIMEOUT=120000`, `YARN_HTTP_RETRY=5` in the unit and in
     the slot's `.env`.
   - Not chosen: a lower default `SLOTS` (every full run would wait for a second round of shards, #1039); kept as the
     documented fallback.
6. Runbook `docs/ops/ci-runners.md`: *Hidden homes*, *Fresh slot per job*, *Capacity → Network*, a #1336 recovery
   section with the owner commands (clone to /tmp, install, stop, reset-failed, start, status, nsenter socket check).
7. Lesson `systemd-protecthome-tmpfs-also-hides-run-user`.

## Decisions

- Bind only `/run/user/<uid>`: the owner and other users have sockets there (D-Bus, agent, Docker).
- Pre-provisioning was verified locally: `COREPACK_HOME=<tmp> corepack install` for the repo's `packageManager` fills
  `v1/yarn/4.17.1/yarn.js`; a copy of that cache as `~/.cache/node/corepack` answered `corepack yarn --version` →
  `4.17.1` with `COREPACK_ENABLE_NETWORK=0`.
- `systemd-run --user` ignores `ProtectHome=` (no privileges), so the namespace behaviour could not be reproduced
  without sudo; it follows systemd.exec(5) and the owner's diagnosis, and `status` now checks it on the server.

## Commands and results

- `node --test scripts/__tests__/ci-runner-setup.test.mjs` (packages/app): 26 pass, 0 fail.
- `node --test scripts/__tests__/check-ci-runners.test.mjs`: 12 pass, 0 fail.
- `yarn test:scripts`: 964 pass, 0 fail, all files 100 % lines/branches/functions.
- `yarn ci-runners:check`: 8 workflow(s) … runner instances isolated.
- `yarn format:check` (after `yarn format`), eslint on the changed test files: clean. `yarn lessons:check`: see commit.

## Open problems / next steps

- Owner: run the recovery commands on cezar-ws (comment on #1336), then set `CI_SELF_HOSTED` again and watch one full
  run (integration shard starts PostgreSQL; no Yarn download in *Install dependencies*).
- If timeouts persist with the Yarn limits, lower `SLOTS` (documented fallback).
