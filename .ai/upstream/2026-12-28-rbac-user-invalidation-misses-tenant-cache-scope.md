---
title: "bug(auth): a role change made outside a request (CLI, queue worker) leaves the user's cached ACL until the TTL expires"
status: draft
channel: issue
upstream: ""
found: 2026-12-28
open_mercato_version: 0.11.0
---

## Upstream evidence

- Upstream `main` at `8f8b7984fc` (2026-12-27):
  - `packages/core/src/modules/auth/services/rbacService.ts` — `invalidateUserCache(userId)` calls
    `deleteCacheByTags([rbac:user:<id>, org-scope:user:<id>])` with **no tenant hints**. `deleteCacheByTags` deletes in
    the current cache tenant and in the global (`null`) cache tenant only. `invalidateTenantCache(tenantId)` passes
    `[tenantId]` as a hint and is not affected.
  - `packages/cache/src/service.ts` — `deleteByTags` hashes every tag under `resolveTenantPrefixes()`
    (`tenant:<current cache tenant>:tag:`), so a tag written in tenant T's cache scope can only be deleted from inside
    `runWithCacheTenant(T)`.
  - An authenticated API request caches the ACL inside `runWithCacheTenant(auth.tenantId)`, so the entry and its
    `rbac:user:<id>` tag live in `tenant:<T>:`.
  - The `auth.users.update` command's helper (`invalidateUserCache` in `auth/commands/users.ts`, which also calls
    `cache.deleteByTags(['rbac:user:<id>'])`) sets no cache tenant, and neither does the queue worker runtime nor the
    CLI runner (a code search for `runWithCacheTenant` finds no caller in `packages/queue`, `packages/events`,
    `packages/cli` or `auth/commands`).
- So a role change made outside an HTTP request (a `yarn mercato` command, a queue job, a scheduled job) runs the
  invalidation in the global cache scope only and leaves the user's entry in tenant T. The running app keeps
  answering from the old ACL until the entry's TTL ends (`cacheTtlMs`, 5 minutes). The delay is bounded by that TTL;
  nothing outlives it.
- Reproduced on 0.11.0 (same code as `main`) outside any test runner: two Node processes share one SQLite cache file
  (`CACHE_STRATEGY=sqlite`; Redis goes through the same tenant-aware wrapper). The "app" process caches an ACL inside
  `runWithCacheTenant(T)` with a 20 s TTL and polls it; a second process runs the platform's user invalidation.

  | Second process runs | App's entry |
  |---|---|
  | `invalidateUserCache(user)` + `cache.deleteByTags(['rbac:user:<id>'])`, no cache tenant (CLI / worker) | still cached until the TTL: miss after 20 s |
  | the same inside `runWithCacheTenant(T)` | gone at once: miss after 4 s (the moment of the call) |
  | `invalidateTenantCache(T)`, no cache tenant | gone at once: miss after 4 s |

- Duplicate search on `open-mercato/open-mercato` (2026-12-28), issues and pull requests, open and closed:
  `invalidateUserCache tenant`, `rbac cache CLI invalidation`, `runWithCacheTenant deleteByTags`, `stale ACL cache`,
  `cache tenant invalidation worker` — no results.

## Vereino workaround

None. Vereino's nightly `people:sync-role-expiry` job (queue worker) and its `people sync-role-expiry` CLI twin end
roles through `auth.users.update`; a withdrawn feature therefore stays usable in the running app for up to 5 minutes.
The owner decided on #2054 (2026-12-27) to record the behaviour without a local fix. Integration tests that must see
a feature disappear at once change the role through the app (as TEST-CF10 of #1852 does). Lesson:
`role-change-outside-a-request-reaches-the-app-after-the-acl-ttl`. Remove the lesson's workaround note once upstream
fixes this.

## Text to file

### Bug: a role change made outside a request leaves the user's cached ACL until the TTL expires

**Version:** 0.11.0, and `main` at `8f8b7984fc`.

**What happens**

`RbacService.invalidateUserCache(userId)` deletes the `rbac:user:<id>` tag only in the current cache tenant and in the
global cache scope. An API request caches the ACL inside `runWithCacheTenant(auth.tenantId)`, so the entry is tagged
under `tenant:<tenantId>:tag:…`. When a user's roles change outside a request — a `mercato` CLI command, a queue
worker or a scheduled job, where no cache tenant is set — `auth.users.update` invalidates in the global scope only,
and the running app keeps the old ACL until `cacheTtlMs` (5 minutes) passes. A withdrawn feature stays usable for up
to 5 minutes; a granted one appears late.

`invalidateTenantCache(tenantId)` does not have the problem because it passes `[tenantId]` as a tenant hint to
`deleteCacheByTags`.

**Steps to reproduce**

1. Use a shared cache backend (`CACHE_STRATEGY=sqlite` or `redis`) for the app and the CLI.
2. Sign in as a user who has a role granting feature F and call an API that requires F (it answers 200; the ACL is
   now cached).
3. In a separate process, remove the role: any command that runs `auth.users.update` with new `roles`, e.g. from a
   module CLI command or a queue job.
4. Call the API again within 5 minutes: it still answers 200. After the TTL it answers 403.

Minimal script (two processes, no database; run from an app directory):

```js
// node repro.mjs app <sqlite path> | node repro.mjs cli <sqlite path>
import { createCacheService, runWithCacheTenant } from '@open-mercato/cache'
import { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
const [mode, sqlitePath] = process.argv.slice(2)
const T = '11111111-1111-4111-8111-111111111111', O = '22222222-2222-4222-8222-222222222222'
const U = '33333333-3333-4333-8333-333333333333', scope = { tenantId: T, organizationId: O }
const cache = createCacheService({ strategy: 'sqlite', options: { sqlitePath } })
const rbac = new RbacService(null, cache, null)
const key = rbac.getCacheKey(U, scope)
if (mode === 'app') {
  rbac.setCacheTtl(20_000)
  await runWithCacheTenant(T, () => rbac.setCache(key, { isSuperAdmin: false, features: ['f'], organizations: [O] }, U, scope))
  const t0 = Date.now()
  while (await runWithCacheTenant(T, () => rbac.getFromCache(key))) await new Promise((r) => setTimeout(r, 1000))
  console.log(`miss after ${Math.round((Date.now() - t0) / 1000)} s`) // 20 s, although `cli` ran at 4 s
} else {
  await rbac.invalidateUserCache(U) // what auth.users.update does
  await cache.deleteByTags([`rbac:user:${U}`])
}
await cache.close?.()
```

Start `app`, run `cli` a few seconds later: the app reports the miss only when the TTL ends. Running the `cli` body
inside `runWithCacheTenant(T, …)` makes the miss immediate.

**Expected**

A role or user-ACL change invalidates the user's cached ACL in every tenant scope it can be cached in, wherever the
change runs.

**Suggested fix**

In `invalidateUserCache`, pass the user's tenant as a tenant hint (as `invalidateTenantCache` does): either take an
optional `tenantId` argument that `auth.users.*` commands supply from the user row, or look up `users.tenant_id`
there. Alternatively, have the command bus or the queue/CLI runners enter `runWithCacheTenant(ctx.auth.tenantId)`
for scoped work. The same applies to the per-process `invalidateStaffAuth` cache on `main`, which a separate
process cannot reach at all.
