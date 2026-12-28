---
title: "A role changed by a CLI command or a queue job reaches the running app's feature checks only after the 5-minute ACL cache TTL"
modules: ["platform", "people", "foundation"]
areas: ["architecture", "testing"]
topics: ["rbac", "acl-cache", "role-sync", "cli", "worker", "integration-tests"]
---

# A role changed by a CLI command or a queue job reaches the running app's feature checks only after the 5-minute ACL cache TTL

**Context**: #1852 (TEST-CF10) ended a coach role with `people sync-role-expiry` in a CLI process; the app still
answered `available.coach: true`. #2054 reproduced it outside the integration runner (two Node processes on one
SQLite cache file, the platform's own `RbacService`, Open Mercato 0.11.0 and upstream `main` `8f8b7984fc`) and
found the cause.

**Problem**: The platform cache namespaces every key and tag by the *cache tenant* of the async context
(`runWithCacheTenant`). An API request caches the ACL inside `runWithCacheTenant(auth.tenantId)`
(`src/app/api/[...slug]/route.ts`), so its `rbac:user:<id>` tag lives in `tenant:<T>:`. `auth.users.update` calls
`rbacService.invalidateUserCache(userId)`, which deletes only in the current and the global cache tenant. A CLI
command and a queue worker (the nightly `people:sync-role-expiry` job) set no cache tenant, so the invalidation
misses the app's entry and the old ACL holds until `cacheTtlMs` (5 minutes). The delay is bounded: nothing outlives
the TTL. A role change made inside a request (or a subscriber that runs in the request's context) clears the cache at
once. `invalidateTenantCache(tenantId)` passes the tenant as a hint and works from anywhere.

**Rule**:
- Treat a role granted or withdrawn by a CLI command, a queue job or a scheduled job (role sync, seeds, operator
  commands) as reaching the running app's feature checks within 5 minutes, not at once. Do not promise an immediate
  feature loss for the nightly role sync.
- An integration test that must see a feature appear or disappear at once changes the role through the app (an API
  call whose post-commit sync runs in the app), not through a CLI process; or waits out the TTL.
- A Vereino fix (wrapping the job in `runWithCacheTenant(scope.tenantId)` or calling `invalidateTenantCache`) needs an
  owner decision first (#2054); the upstream draft is
  `.ai/upstream/2026-12-28-rbac-user-invalidation-misses-tenant-cache-scope.md`.

**Applies to**: `people` role sync (`people/services/role-sync.ts`, `people:sync-role-expiry`), `foundation`
`syncAuthRoles`, any CLI command or job that runs `auth.users.update`, integration tests asserting a feature change.
