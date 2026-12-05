# Run: issue #1061 — cross-club probes for the platform translations routes

- **Trigger:** cezar `vereino-issue` task ad677eed (`om-auto-fix-issue 1061`), issue labelled `cezar`.
- **Issue / branch:** #1061 / `fix/issue-1061-translations-isolation-probes`.
- **Route:** `debugging` + `testing` (regression guard for A01 Broken Access Control), direct (no spec: QA tooling).

## Steps

1. Duplicate guard: no other queued or running run for #1061. Claimed the issue (assignee, `in-progress`, `🤖` comment
   naming this run).
2. Read the installed handlers (`@open-mercato/core` 0.10.1, `translations/api`): `GET|PUT|DELETE
   /api/translations/{entityType}/{entityId}` filter `entity_translations` by the session's tenant and organization;
   `GET|PUT /api/translations/locales` read and write the tenant-level `supported_locales` setting. The PUT and DELETE
   are keyed by an entity id the caller chooses (upsert, delete-if-present): they answer 2xx for any id.
3. `route-isolation:check` covered only Vereino modules. Extended it: an inventory file with
   `"platform": "<package>"` declares the platform module named by its file name; the check lists that module's
   installed routes (`node_modules/<package>/src/modules/<id>/api`, `route.ts` files and method-directory handlers such
   as `api/get/locales.ts`), so every route and method must be probed and a platform upgrade that adds one fails.
4. Added `inventory/translations.json`: `GET locales` read; `PUT locales` exempt (names no record, tenant-level
   setting; ISSUE-628's club B shares club A's tenant, so a probe could not tell the two apart); entity GET as a read of
   club A's own row and a `foreign-id` probe with club B's id (404 like an unknown id); entity PUT and DELETE as reads
   with club B's id.
5. Added `seed-translations.ts` (each club stores a translation for its person without an account; the text is a club
   marker) and a generic after-probe hook: `ModuleCheck` / `MODULE_CHECKS` in `seeds.ts`, called by
   `ISSUE-628-cross-club-isolation.spec.ts` after the probes. `checkTranslations` proves club B's row still holds its
   text after club A's PUT and DELETE named club B's id.
6. First local run failed in the seed: `club A: PUT /api/translations/people:person/… {"error":"Forbidden",
   "requiredFeatures":["translations.manage"]}`. A real club administrator holds the platform `admin` role
   (`CLUB_ADMIN_PLATFORM_ROLE` in `club_core/services/club-onboarding.ts`), whose defaults grant `translations.*`; the
   test club's administrator holds a test role reduced to the audit features. The seed now adds `translations.*` to
   that role (read-modify-write of `/api/auth/roles/acl`, keeping the other grants), matching production.
7. Unit tests for the new check paths (`scripts/__tests__/check-route-isolation.test.mjs`), lesson
   `foreign-club-record-answers-404-not-403` extended.

## Decisions

- Variant of the acceptance criteria: **probes** (keep `translations.*` on club roles). Removing the features would
  change platform role defaults for a guard, and the probes now also catch a platform upgrade that adds a route.
- PUT/DELETE by id cannot be `foreign-id` probes (2xx for any id is by design); a read probe plus an after-probe check
  of club B's row is the honest test of "club A's write never reaches club B".
- `PUT locales` exempt rather than a read: a read probe would rewrite the shared test tenant's setting mid-run and
  prove nothing about isolation (in production a club is its own tenant).

## Commands and results

- `node scripts/check-route-isolation.mjs` — `315 route(s), 716 probe(s), 0 problem(s)`; with the DELETE probe
  removed: `DELETE /api/translations/[entityType]/[entityId] is not in the inventory` (exit 1).
- `node --test --experimental-test-coverage … check-route-isolation.test.mjs` — 16 passed, 100 % lines/branches/functions.
- `VEREINO_ISOLATION_MODULES=translations yarn test:integration:vereino --filter ISSUE-628` — first run failed (403
  above), after the fix `1 passed (1.4m)`. The server log shows `QueryIndexScopeError: Query index event
  organizationId does not match source row scope (payload=<club A org>, row=<club B org>)` from the platform's
  `translations` reindex subscriber after club A's PUT/DELETE keyed by club B's person: the query index refuses to
  index club A's translation onto club B's person. Logged by the platform, no leak, no failure.
- `yarn test:integration:vereino --filter ISSUE-628` (all modules) — `1 passed (4.1m)`.
- `yarn verify` — all 25 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known.
