---
title: "An action log's context also holds the platform's actorSubject: assert it with toMatchObject"
modules: ["people", "platform"]
areas: ["testing"]
topics: ["audit-log", "integration-tests", "action-logs"]
---

# An action log's context also holds the platform's actorSubject: assert it with toMatchObject

**Context**: TEST-FI01 (#1846) checked the bulk invitation's audit entry with `expect(run?.context).toEqual({ … })` and
`expect(JSON.stringify(run)).not.toContain('@')`. Both failed: the command bus adds `actorSubject` (the actor's user
id) to the `context` that `buildLog` returns, and the row of `GET /api/audit_logs/audit-logs/actions` carries the
actor's login as `actorUserName`.

**Problem**: A command's `buildLog` context is not what the audit API returns: the platform merges its own keys into
it, and the row around it names the actor by e-mail. An exact comparison or a "no address anywhere in the row" check
fails for reasons that have nothing to do with the command.

**Rule**: Assert an audit entry's context with `toMatchObject` (the keys the command writes), and run a "no personal
data" check on `entry.context` only, never on the whole row.

**Applies to**: integration tests reading `/api/audit_logs/audit-logs/actions` (`actionLogs` in `_fixtures/club.ts`).
