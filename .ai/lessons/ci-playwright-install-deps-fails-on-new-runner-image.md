---
title: "A shard that dies in `playwright install --with-deps` with apt 'Unable to locate package fonts-…' is a runner-image fault, not the PR"
modules: ["platform"]
areas: ["testing"]
topics: ["ci", "playwright", "integration-tests", "flaky-infra"]
---

# A shard that dies in `playwright install --with-deps` with apt 'Unable to locate package fonts-…' is a runner-image fault, not the PR

**Context**: On PR #610 (2026-11-23, run 45106619691) `integration (shard 6/6)` failed after 1 min in the step "Install Playwright browser". The job had landed on an `ubuntu-latest` runner with the Ubuntu 26.04 (`resolute`) image, where apt has none of the font packages Playwright's dependency list names (`fonts-unifont`, `xfonts-cyrillic`, `fonts-freefont-ttf`, …), so `npx playwright install --with-deps chromium` exited with code 100. The other five shards of the same run, and every CI run before and after it, ran on the older image and passed. No test ran on shard 6.

**Problem**: The red required check looks like a failing PR, and the obvious reaction is to change the PR's code or tests. Nothing in the PR can fix it.

**Rule**: Read the failed step before touching code. When a shard fails in "Install Playwright browser" with apt `Unable to locate package`, classify it as infra: push the branch's next real commit (or rerun the failed job) and check that the new run's shards install the browser. If two consecutive runs hit it, the `ubuntu-latest` rollout has reached the repository: propose to the owner pinning `runs-on: ubuntu-24.04` for the jobs that run `playwright install --with-deps` (or a Playwright version that supports the new image) in a separate CI PR; never change `ci.yml` from a feature PR.

**Second failure mode (#889, 2026-11-27)**: On PR #883 two consecutive runs lost one shard each in the same step with `packages.microsoft.com/ubuntu/26.04/prod resolute InRelease 403 Forbidden` … `is no longer signed`. That source ships with the runner image, and Playwright needs nothing from it. Since #889 every GitHub-hosted `--with-deps` step in `ci.yml` removes `/etc/apt/sources.list.d/microsoft-prod.*` before the install. A new job that runs `playwright install --with-deps` does the same.

**Third failure mode (#1414, 2026-12-10)**: Hosted Compute Agent `20261207.648` (image ubuntu-26.04 `20261207.23.1`) started jobs with no Ubuntu apt source at all: Playwright's `apt-get update` printed no `Hit:`/`Get:` line and every font package was "Unable to locate". The same image on the older agent `20261111.635` passed. Both GitHub-hosted `--with-deps` steps (`integration-shard`, `enterprise-overlay`) now run `scripts/ci-apt-sources.sh` instead of the bare `rm`: it drops the Microsoft source, prints the sources it found, and when apt offers no `fonts-unifont` writes `/etc/apt/sources.list.d/vereino-ubuntu.sources` for the image's own codename and updates again. A new `--with-deps` job calls that script, never a copy of it. A shell probe under `set -o pipefail` reads the command's output into a variable before `grep -q`: `cmd | grep -q` fails the pipe when grep exits early (SIGPIPE), which made the first draft of the script rewrite the sources on a healthy runner.

**Applies to**: `.github/workflows/ci.yml` jobs `integration-shard`, `enterprise-overlay` and `browser-smoke`, `scripts/ci-apt-sources.sh`; CI triage in `om-auto-fix-pr` runs.
