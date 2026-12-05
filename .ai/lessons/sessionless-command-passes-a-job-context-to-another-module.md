---
title: "A sessionless command passes a job context of its found club to another module's DI write"
modules: ["open_events", "payments", "foundation"]
areas: ["module-data", "architecture"]
topics: ["sessionless", "token-links", "di-contracts", "data-scoping", "job-context"]
---

# A sessionless command passes a job context of its found club to another module's DI write

**Context**: #1113 (open tournaments phase 3). The entrant withdraws an accepted entry through the status link
(`open_events.entries.withdraw`, a sessionless route: `auth: null`, no organization scope). Withdrawing must cancel the
entry fee's charge through `payments.chargeService.cancelForSource`, which — like every `payments.chargeService`
method — takes the tenant and organization from the command context (`trustedScopeOf(ctx)` or the job scope) and
never from its input. With the sessionless context it would find neither and throw `[internal]
payments.chargeService needs a command context with a trusted scope`, rolling back the withdrawal (found by reading
`scopeOf` in `payments/services/charge-service.ts` while building the call, before any run).

**Problem**: The calling command already derived a trusted club (the slug lookup of `clubCorePublicSite` and the scoped
token redeem, DD-OE07), but that scope lives in the command's own variables, not in `ctx`. Passing the scope in the
input would break the other module's rule (scope from the context only), and widening that module to accept a
sessionless context would weaken it for every caller.

**Rule**: When a sessionless command (public route, token link) has derived its club and must call another module's
scoped DI write, pass `jobCommandContext(ctx.container, scope)` built from that derived scope — only after the
command's own scoped lookup succeeded, and keep the original `ctx` when it carries a session or is already a job
(`ctx.auth || ctx.systemActor === true`). `open_events/services/fees.ts` → `chargeContext` is the reference. Cover the
sessionless path in the integration test (TEST-OE05 withdraws an accepted entry through the status link).

**Applies to**: sessionless commands of any module that call `payments.chargeService`, or another DI service that
derives scope with `trustedScopeOf(ctx)` / `{ job: true }`; `open_events`, `facilities` public links, `enrolment`.
