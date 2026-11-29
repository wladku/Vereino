---
title: "A ScopedEntityBase id is set by the database: assign randomUUID() before a child row references it"
modules: ["lifts", "platform"]
areas: ["module-data", "debugging"]
topics: ["mikro-orm", "uuid", "flush", "child-rows"]
---

# A ScopedEntityBase id is set by the database: assign randomUUID() before a child row references it

**Context**: Parent lifts phase 1 (#922, 2026-11-29): `lifts.requests.create` created a `LiftRequest` and its
`LiftPassenger` rows in one flush, each passenger carrying `requestId: request.id`.

**Problem**: `ScopedEntityBase` declares its primary key with `defaultRaw: 'gen_random_uuid()'`, so `em.create(...)`
leaves `id` undefined until the INSERT returns. The children were persisted with `requestId: undefined` and the flush
failed with `ValidationError: Value for LiftPassenger.requestId is required`, answered as a 500. Unit tests do not reach
it (it lives in a command); only the integration test did.

**Rule**: When a row created in a command is referenced by another row in the same flush (a scalar id, never a
relation across modules), pass `id: randomUUID()` (`node:crypto`) to `em.create` for the parent. Ids read only after
`em.flush()` (events, responses) need nothing.

**Applies to**: every Vereino command that creates a parent and its child rows in one transaction.
