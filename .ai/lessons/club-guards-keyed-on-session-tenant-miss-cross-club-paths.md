---
title: "A guard keyed on the session's tenant misses every cross-club path; give the cross-club module a hook"
modules: ["club_core", "pilot_register", "account_links"]
areas: ["module-data", "architecture"]
topics: ["lapse-rule", "cross-club", "job-context", "optional-di-hook"]
---

# A guard keyed on the session's tenant misses every cross-club path; give the cross-club module a hook

**Context**: #1262 (security report finding F-1 on PR #1068). The pilot lapse guards (API request guard, page
middleware, command interceptor `pilot_register.lapse-read-only`) all look up the restricted club of
`auth.tenantId`. `account_links` reads a linked club in that club's scope from a session of another club ("All
clubs" contributors) and writes into it with `jobCommandContext` (no user), so a lapsed club stayed readable and
writable from a linked club.

**Problem**: Any club-level restriction keyed on the session's tenant is blind to code that runs in another club's
scope on the caller's behalf, and an interceptor that lets commands without `auth.sub` through (so jobs and the shell
keep working) also lets every request-started job-context command through.

**Rule**: When a module adds a club-level restriction, list the modules that read or write a club other than the
session's (today `account_links`; grep `jobCommandContext` and `createRequestContainer`) and give them an optional DI
hook in the target club's own scope (`account_links.clubAccess`, `account_links.clubLapse` before #1529), asked before reading and inside the command before
writing. A new cross-club reader or writer asks the existing hooks.

**Applies to**: `club_core/services/access-guards.ts` (the guards and the hook since #1529, moved from
`pilot_register/services/lapse.ts` and `account-links-lapse.ts`), `account_links/services/club-access.ts`, any future
club restriction or cross-club feature.
