---
title: "A command that peeks at an id before authorizeScoped parses it with a lenient schema, never a .strict() one"
modules: ["activities", "foundation"]
areas: ["module-data", "debugging"]
topics: ["commands", "zod", "authorize-scoped", "not-found"]
---

# A command that peeks at an id before authorizeScoped parses it with a lenient schema, never a .strict() one

**Context**: #1581 (coach cover requests). The confirm and decline commands read the request's id before `authorizeScoped` to find its session, the row they lock first. They parsed it with `coverRequestDecisionSchema.pick({ id: true })`. The route sends `{ id, updatedAt }`, so the picked schema, still `.strict()`, refused the body. The peek found nothing, `loadTarget` returned null, and every confirmation answered 404. Accept and withdraw used the whole schema and worked, so only TEST-CS01 caught it.

**Problem**: `.pick()` and `.omit()` keep `.strict()`. A narrowed strict schema rejects the very input its full schema accepts, and a failed `safeParse` in a pre-authorization lookup turns into "not found", not into a 400. That looks like a scope or isolation answer, so the bug hides.

**Rule**: A lookup before authorization reads only the key it needs, with its own non-strict schema (`z.object({ id: z.uuid() })`, which drops unknown keys) shared by every command of the module. Leave the full validation, strict and with every field, to the command's `authorizeScoped` input. Give every write route an integration test that sends its real body (version included).

**Applies to**: `packages/app/src/modules/*/commands/*.ts` that peek at a row before `authorizeScoped` (lock order: parent row first), e.g. `activities/commands/cover-requests.ts`.
