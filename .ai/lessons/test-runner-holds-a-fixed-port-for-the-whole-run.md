---
title: "A port the app learns at boot is held by the runner for the whole run, never picked and released"
modules: ["foundation"]
areas: ["testing"]
topics: ["integration-tests", "ports", "eaddrinuse", "oauth-fake"]
---

# A port the app learns at boot is held by the runner for the whole run, never picked and released

**Context**: `ISSUE-628-cross-club-isolation` failed in CI shard 1/12 of PR #1937 with `listen EADDRINUSE 127.0.0.1:35329`.
The runner had picked the OAuth fake's port at the start (listen on 0, close) and handed it to the app at boot; the fake
only listened on it about 45 minutes later (`seedFoundation`), and by then another process on the shared runner held it
(#1939).

**Problem**: A port taken from the operating system's ephemeral range and released is free only at that instant: the
same range supplies the source ports of outgoing connections, and several shards share one machine. The longer the gap
between picking and listening, the likelier the race; `retries: 0` turns one race into a red shard.

**Rule**: When a test process must answer on an address the app reads at boot, the runner keeps a listener on that port
from the start of the run to its end and forwards to wherever the test server actually listens (here
`scripts/vereino-oauth-fake-relay.mjs`: the fake listens on port 0 and registers its port in
`VEREINO_QA_OAUTH_FAKE_TARGET_FILE`). A runner that serves anything in-process must not block its event loop while
Playwright runs (`runYarnAsync`, not `spawnSync`).

**Applies to**: `packages/app/scripts/vereino-ephemeral.mjs`, `vereino-oauth-fake-relay.mjs`,
`.ai/qa/tests/foundation/identity/_fixtures/google-fake.ts`, and any new fake service a spec starts on a runner-named port.
