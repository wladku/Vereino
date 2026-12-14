---
title: "Self-hosted integration shards that lose their containers in the same second are a runner fault, not the PR"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["ci", "integration-tests", "shard", "runner", "testcontainers", "self-hosted"]
---

# Self-hosted integration shards that lose their containers in the same second are a runner fault, not the PR

**Context**: PR #1578 (#1568, 2026-12-13/14) failed `integration (shard 1/9)` and `(shard 2/9)` in two CI runs in a row.
Run 49177035058: both shards (`cezar-ws-1`, `cezar-ws-4`) lost the app and the Testcontainers PostgreSQL at
23:58:40Z. Run 49187042722: both shards (`cezar-ws-4`, `cezar-ws-2`) logged `terminating connection due to unexpected
postmaster exit` at 01:43:09.62Z, the queue worker exited with code 1, and every later test failed with
`connect ECONNREFUSED`. A Renovate PR's shard on `cezar-ws-3` ended with `(HTTP code 404) no such container` at the
same second. The PR's new `enterprise-overlay` job ran on a GitHub-hosted runner and could not touch them. The first
failing test of each shard passed locally (`E27-S01`, `E03-S04`).

**Problem**: The failure list looks like a broken PR (twenty tests across many specs, on two shards, twice in a row),
and an agent may start changing tests or fixtures that are fine. The shards that fail are simply the ones that were
scheduled on the self-hosted machine when its containers went away; GitHub-hosted shards stay green.

**Rule**: Before touching code for a red integration shard, grep its log for `postmaster exit`, `no such container`
and `ECONNREFUSED`, note the first timestamp, and list every self-hosted job (`runner_name` matching `cezar-ws`) of
other runs that ended within a few minutes of it (`gh api repos/<repo>/actions/runs/<id>/jobs`). Several shards or
PRs losing their containers within one second is a runner-machine fault: rerun the first failing test of each shard
locally, record the timestamps on the PR, and start a fresh CI run without a code change. Report a repeat to the
owner, since the machine-level cause (Docker events, journal, OOM killer) is not readable from the agent account.

**Applies to**: `integration (shard N/M)` jobs on the self-hosted `cezar-ws-*` runners, `om-auto-fix-pr` CI
stabilization, `.github/workflows/ci.yml`.
