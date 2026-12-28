# Run: PR #2087 node-forge 1.5.0 lockfile refresh

- **Trigger:** cezar `vereino-pr` run `9e193f01`, om-auto-fix-pr on PR #2087 (Renovate, `renovate/npm-node-forge-vulnerability`); the required `gate` check concluded FAILURE.
- **Branch:** detached HEAD at `origin/renovate/npm-node-forge-vulnerability`, pushed with `git push origin HEAD:renovate/npm-node-forge-vulnerability`.

## Cause

Renovate raised the root `resolutions` entry `node-forge` from 1.4.4 to 1.5.0 (GHSA-8vcw-c7rf-mfwq, CVE-2026-159084) but could not update `yarn.lock` (`renovate/artifacts` failed). Version 1.5.0 was published 2026-12-27, inside the `npmMinimalAgeGate: 5d` of `.yarnrc.yml`, so the `gate` job's install stopped with `YN0016: node-forge@npm:1.5.0: All versions satisfying "1.5.0" are quarantined`.

## Steps

1. Duplicate guard: no other queued or running run for 2087.
2. Claimed the PR (assignee, `in-progress`, 🤖 comment).
3. Merged `main`: the branch already contained `origin/main` (`c8fd466d5`), so there was nothing to merge.
4. Followed lesson `security-patch-inside-yarn-age-gate`: `YARN_NPM_MINIMAL_AGE_GATE=0 yarn install`. 1.5.0 is the patched version the advisory names. The `yarn.lock` diff changes only the `node-forge` entry (1.4.4 → 1.5.0), so no other package younger than the gate came in.
5. `yarn install --immutable` with the gate on, normal and in hardened mode (`YARN_ENABLE_HARDENED_MODE=1`): both passed.
6. `yarn guard`: no blocking findings (the resolution already existed; only its version changed).
7. `yarn verify`: see the results below.

## Decisions

- No Ask First item: no new dependency or resolution. The gate was lifted for one install only, by the procedure the lesson records, and `.yarnrc.yml` is unchanged.
- No integration test added or edited. `node-forge` reaches the app only through `@parse/node-apn` (Apple push).

## Files changed

- `yarn.lock`
- `.ai/runs/2026-12-28-pr-2087-node-forge-lockfile.md`

## Results

- `yarn verify`: all 28 steps passed (exit 0), including test, test:scripts and build.

## Next

- CI on the pushed head; the merge train takes the PR from there. This agent never merges.
