# Run: issue #1414 — restore apt sources before `playwright install --with-deps`

- **Trigger**: cezar `vereino-issue` run (task `7a03f486`), issue #1414 labelled `cezar` by the owner (owner decision comment 2026-12-10: "Build it").
- **Branch**: `fix/issue-1414-integration-shards-playwright-deps`
- **Skill**: `om-auto-fix-issue` (bug route; CI workflow change approved on the issue)

## Goal

GitHub-hosted integration shards (and `enterprise-overlay`) failed in "Install Playwright browser" with apt `Unable to locate package fonts-…` on Hosted Compute Agent `20261207.648`, because apt had no Ubuntu source. Make the step survive such a runner.

## Steps

1. Duplicate guard: only this run for #1414. Claimed the issue (assignee, `in-progress`, claim comment).
2. Confirmed the fault is current: jobs 149105813504 (shard 3/9, run 48532851172), 149357240099 (shard 9/9, run 48603263148) and 149358687278 (`enterprise-overlay`, run 48603051126) all ran on agent `20261207.648` and failed with the same apt errors.
3. Added `scripts/ci-apt-sources.sh`: drops `microsoft-prod.*` (#889), prints the apt sources, probes `apt-cache policy fonts-unifont`; when there is no candidate it writes `/etc/apt/sources.list.d/vereino-ubuntu.sources` (deb822, Azure mirror + security archive, codename from `/etc/os-release`) and updates again; fails with an `::error::` if apt still offers nothing.
4. Wired it into both GitHub-hosted `--with-deps` steps of `.github/workflows/ci.yml` (`integration-shard`, `enterprise-overlay`), replacing the inline `rm`.
5. Updated lesson `ci-playwright-install-deps-fails-on-new-runner-image` with the third failure mode.

## Decisions

- Restore sources instead of pinning `runs-on: ubuntu-24.04`: pinning would only move the problem until 24.04 retires and would leave the self-hosted/hosted split expression in `integration-shard` more complex; the script is a no-op on a healthy runner.
- One shared script rather than two inline copies, so a future `--with-deps` job reuses it.
- `browser-smoke` untouched: it runs `agent-browser install --with-deps` only when `doctor` fails, and it did not fail on the new agent.

## Tests

Local Docker containers with a fake pass-through `sudo` (no runner available locally):

- `ubuntu:24.04`, sources removed: warning, sources restored, `apt offers fonts-unifont after restoring the sources`, exit 0; `apt-get install fonts-unifont fonts-wqy-zenhei` OK.
- `ubuntu:24.04`, intact: `apt offers fonts-unifont; sources unchanged`, exit 0; install OK.
- `ubuntu:26.04` (`resolute`, the runner's release), sources removed: restored, exit 0.
- First draft failed both cases: `apt-cache policy … | grep -q` under `pipefail` returned non-zero (SIGPIPE), so it rewrote the sources even on a healthy image and then reported failure. Fixed by reading the output into a variable first.

## Gate

`yarn verify`: all 27 step(s) passed.

## Open problems / next steps

- The real proof is a CI run that lands on agent `20261207.648`; the PR's own CI may or may not hit it. The step's log group "apt sources on this runner" shows what the agent left behind.
