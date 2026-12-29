# Run log: issue #2054 — how a role withdrawn by a CLI process reaches the running app (P31)

- **Trigger:** cezar `vereino-issue` run `9c60e751-d9ff-41f0-a9ca-03ac56bef897` (issue labelled `cezar`, 2026-12-28).
- **Issue:** #2054 (gap analysis round 3, P31). Owner decision 2026-12-27: reproduce and record, no fix without a
  further decision. Ask First: none.
- **Branch:** `chore/issue-2054-confirm-cli-role-withdrawal`.

## Goal

Find out whether the delay recorded in the #1852 run log (a role ended by `people sync-role-expiry` in a CLI process
stayed in the running app's feature checks) is the platform's designed cache lifetime or an invalidation that misses
another process; reproduce it outside the integration runner and record the result.

## Steps

1. Duplicate guard: no other queued or running run for #2054. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the installed platform (0.11.0): `core/dist/modules/auth/services/rbacService.js` (ACL cache, 5-minute
   `cacheTtlMs`, tags `rbac:user:<id>`, `rbac:tenant:<id>`; `invalidateUserCache` deletes in the current and the
   global cache tenant only; `invalidateTenantCache` adds the tenant as a hint), `cache/dist/service.js` (keys and
   tags prefixed `tenant:<current cache tenant>:`), `auth/commands/users.js` (`auth.users.update` invalidates
   without a cache tenant), and Vereino's path: `people sync-role-expiry` → `people.persons.sync_roles` →
   `syncAllPersonRoles` → `foundation` `syncAuthRoles` → `auth.users.update`. The API catch-all runs every handler in
   `runWithCacheTenant(auth.tenantId)`; no queue, events or CLI code sets a cache tenant.
3. Reproduced outside the integration runner with a two-process script (scratch file in the run's private temp dir,
   not committed; its minimal form is in the upstream draft): an "app" process caches an ACL inside
   `runWithCacheTenant(T)` on a shared SQLite cache file with a 20 s TTL and polls it; a second process runs the
   platform invalidation.
4. Verified on upstream `main` `8f8b7984fc` (same `invalidateUserCache`/`deleteCacheByTags`/`deleteByTags`; no
   `runWithCacheTenant` in auth commands, queue, events or CLI) and searched upstream issues for duplicates (none).
5. Recorded: upstream draft and lesson (below). No code change (owner decision).

## Decisions

- **Classification:** an invalidation that misses the app's cache scope, not a cross-process transport problem: the
  shared backend (SQLite here, Redis in production per `scripts/vereino-start.sh`) carries the delete, but under the
  global cache tenant's tag namespace. The effect is bounded by the ACL TTL (5 minutes); nothing beyond a bounded
  delay showed up, so nothing was reported privately.
- **Both a lesson and an upstream draft:** the cause is in the platform (upstream draft), and future agents need the
  rule for the nightly role sync and for integration tests (lesson).
- **No local fix:** the owner asked for reproduce-and-record only. A possible fix for a later decision: run the role
  sync job in `runWithCacheTenant(scope.tenantId)` or call `rbacService.invalidateTenantCache(scope.tenantId)` after a
  sync that changed roles.

## Files changed

- `.ai/upstream/2026-12-28-rbac-user-invalidation-misses-tenant-cache-scope.md` (new, status `draft`)
- `.ai/lessons/role-change-outside-a-request-reaches-the-app-after-the-acl-ttl.md` (new)
- `.ai/runs/2026-12-28-issue-2054-cli-role-withdrawal-cache.md` (this log)

## Commands and results

Reproduction (`cwd packages/app`, shared SQLite file, app TTL 20 s, second process started 4 s after the app):

```
=== 1: CLI invalidation, no cache tenant (TTL 20 s)
[app 10:06:38.098] cached ACL for the user in tenant 11111111: features=[activities.calendar_feed.coach]
[cli 10:06:42.067] auth.users.update invalidation ran with no cache tenant
[app 10:06:43.105] still cached (5 s)
...
[app 10:06:58.122] cache miss after 20 s: the next request reloads the ACL

=== 2: same invalidation inside runWithCacheTenant(tenant)
[cli-tenant 10:07:02.337] auth.users.update invalidation ran inside runWithCacheTenant(tenant)
[app 10:07:02.349] cache miss after 4 s: the next request reloads the ACL

=== 3: invalidateTenantCache from the CLI
[cli-tenant-hint 10:07:06.893] invalidateTenantCache(tenant) ran with no cache tenant (it passes the tenant as a hint)
[app 10:07:06.908] cache miss after 4 s: the next request reloads the ACL
```

Upstream duplicate search (`gh search issues --repo open-mercato/open-mercato`): `invalidateUserCache tenant`,
`rbac cache CLI invalidation`, `runWithCacheTenant deleteByTags`, `stale ACL cache`, `cache tenant invalidation
worker` — no results.

Gate: `yarn lessons:check` — valid (after cutting the lesson's topics to six); `yarn verify` — all 28 steps passed;
`yarn guard` — no blocking findings.

## Open problems / next steps

- Owner: decide whether Vereino works around it locally (role sync job in the club's cache tenant) before upstream
  fixes it, and approve filing the upstream issue from the draft.
