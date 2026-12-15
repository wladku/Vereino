---
title: "A test database that drops at the same moment in several CI jobs is runner infrastructure, not the PR"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["ci-runners", "testcontainers", "flaky-ci", "renovate"]
---

# A test database that drops at the same moment in several CI jobs is runner infrastructure, not the PR

**Context**: On 2026-12-14 the Renovate PRs #1584, #1589 and #1590 (lockfile-only `@ai-sdk/*` bumps) failed
`integration (shard 1/9)`. In every log the app first logs `Connection terminated unexpectedly`, the next `yarn mercato`
call gets `connect ECONNREFUSED 127.0.0.1:<pg port>` (or `(HTTP code 404) no such container`), the queue worker exits,
and every remaining test of the shard fails within 100 ms with `ECONNREFUSED 127.0.0.1:<app port>`. The drops happened
at the same wall-clock second in unrelated runs: 01:03 (merge-train batch and #1589), 01:43 (#1590), 02:51 (#1584 and
`feat/issue-1568-…`), while another branch passed the same tests on the same base in between. All six failed tests
passed locally on the #1590 head.

**Problem**: The failing test names look like a real regression (the same six tests on two PRs, after exactly 73
passes, because the shard order is fixed), so a run may try to "fix" a test or the dependency bump. The real cause is
on the self-hosted runner (#1593): the `job-completed.sh` hook of a bot-branch job (`renovate/*`, `dependabot/*`)
force-removes every container of the shared rootless Docker daemon created since that job started, so the first shard
to finish removes the PostgreSQL containers of every shard still running, its own run's and other runs'. A new push to
a bot branch starts nine such shards again and usually fails the same way.

**Rule**: Before changing code for an integration failure that begins with `Connection terminated unexpectedly` or
`ECONNREFUSED` on the database port, compare the timestamp of the first drop with the shard logs of other runs of the
same hour (`gh api repos/<repo>/actions/jobs/<id>/logs`). The same second in another job means runner infrastructure:
change nothing, run the named tests locally for evidence, and once the run has finished rerun only the failed jobs
(`gh run rerun <run> --failed`); do not push to a bot branch to rerun CI while #1593 is open.

**Applies to**: `.github/workflows` integration shards on the self-hosted runners, `scripts/ci-runner-setup.sh`,
`om-auto-fix-pr` runs on Renovate and other PRs.
