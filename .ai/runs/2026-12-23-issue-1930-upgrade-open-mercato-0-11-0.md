# Run: upgrade Open Mercato from 0.10.1 to 0.11.0 (#1930)

- **Trigger:** cezar issue run (`om-auto-fix-issue 1930`), issue labelled `cezar` by the owner; owner approval comment of
  2026-12-23 ("Approved: upgrade Open Mercato from 0.10.1 to 0.11.0 now, as scoped in this issue").
- **Issue:** #1930. **Branch:** `chore/issue-1930-upgrade-open-mercato-0-11-0`.
- **Status:** stopped for owner decisions (see *Open problems*). The upgrade builds, `yarn verify` is green, the
  integration environment starts; three platform behaviour changes break Vereino features and need the owner.

## Steps

1. Duplicate guard: no other queued or running run for #1930. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read the release's upgrade skill (`om-auto-upgrade-0.10.0-to-0.11.0`, copied to `.ai/skills/` and registered in
   `.ai/skills/tiers.json` and `.ai/harness/manifest.json`) and its upgrade checks.
3. Bumped every `@open-mercato/*` in `packages/app` and `packages/ui` from 0.10.1 to 0.11.0; `yarn install` (only the
   known `playwright-core` peer warning). P2: none needed (next 16.4.6 ≥ scaffold 16.4.5, MikroORM 7.2.5).
4. Three-way merge of the `create-mercato-app` template (0.10.1 base, 0.11.0 theirs, Vereino ours) with
   `git merge-file`; every conflict resolved by hand (table below).
5. `yarn generate`, `yarn typecheck`, `yarn verify` until green (fixes below).
6. Two read-only scans (subagents): every 0.11.0 upgrade check against Vereino code, and every `.ai/upstream/` record
   against the installed 0.11.0 code. Their findings were checked against the installed sources before acting.
7. Local integration run (`TEST-I06`) to see the attachment finding in practice.

## Local platform patches and template files

| File / patch | Outcome | Reason |
|---|---|---|
| `src/app/api/[...slug]/route.ts` | adapted | took the 0.11.0 catch-all (request scope, admission, interceptors) and re-applied Vereino's club request limit, sessionless rate limiter, `apiRequestGuard`, `tenantPrefixDenied` |
| `src/app/api/auth/login/route.ts` | adapted | 0.11.0 `admitRequest` first, then Vereino's e-mail limit and second factor |
| `(backend)/backend/layout.tsx`, `page.tsx`, `[...slug]/page.tsx` | adapted | `runInOwnedRequestScope`, `getStaffAuthForServerRender`, tenant branding; Vereino chrome, product name and access-denied actions kept |
| `(frontend)/layout.tsx`, `(frontend)/[...slug]/page.tsx` | adapted | tenant branding and request scope taken; `PlatformA11yRepairs`, bootstrap and `generateMetadata` patches kept |
| `src/app/layout.tsx`, `AppProviders.tsx` | adapted | demo-mode prop removed upstream; Vereino theme script, flash translator, web push, web app kept |
| `src/app/login/page.tsx` | kept Vereino | upstream tenant branding and demo hint not adopted (no new features, issue scope) |
| `src/app/start/page.tsx` | adapted | production `notFound()` kept, request scope taken |
| `src/bootstrap-common.ts` | adapted | provider manifest loaders taken; e-mail channel stripping of notification types kept |
| `src/providers/*` | not adopted | `kms.ts` imports `@open-mercato/kms-driver-vault`, a new direct dependency (Ask First) |
| `src/proxy.ts` | adapted | guided-tour ancestors and request gates taken; Vereino cross-site `/api` branch and Select viewport style hash kept |
| `next.config.ts` | adapted | sandboxed file route CSP list, guided-tour frame ancestors, CI gate typecheck skip taken; Vereino headers kept |
| `src/components/OrganizationSwitcher.tsx` | adapted | upstream confirm flow taken; `organizationScopeSeed.announce` kept |
| `scripts/dev-service-connections.mjs` | dropped (took upstream) | 0.11.0 renamed the variable the Vereino lint patch (#498) worked around |
| `scripts/dev.mjs`, `dev-runtime.mjs` | merged | both env additions kept |
| `Dockerfile` | kept Vereino | upstream enterprise backup stages and corporate certs not used |
| `src/instrumentation.ts` | adapted | enterprise maintenance import removed (no `@open-mercato/enterprise`, ADR-023) |
| `src/modules.ts` | kept Vereino | no change needed |
| `src/i18n/*.json` | merged | new `ui.anchor.ariaLabel`; pl decision panel strings reworded for the glossary |

## Fixes made for 0.11.0

- `people`: entity class `ConsentEvent` renamed to `PersonConsentEvent` (entity id `people:person_consent_event`). The
  0.11.0 `auth` module adds its own `ConsentEvent`; entity ids and the query index resolve classes by bare name, so
  `yarn initialize` failed with `Ambiguous query-index entity metadata: auth:consent_event`. The deploy's
  `foundation encryption-keys sync-maps` adds the renamed map to every tenant; no migration.
- Integration harness: the seeded admin password is now `qa-admin-secret` (0.11.0 `initialize` checks a pinned
  password against the policy, minimum 12 here); `login-smoke.mjs` default follows.
- `@vereino/ui` `PlatformA11yRepairs`: dropped the search box name, breadcrumb page role and `LookupSelect` selection
  repairs (fixed upstream: `SearchInput` names itself, `BreadcrumbPage` carries sr-only text, the selection button is
  named by its content). `matchLinkName` stays (#10120 still open).
- `@vereino/ui` calendar list test: the outline button class is `bg-control` in 0.11.0.

## Commands and results

- `yarn generate`: ok (after the rename, no duplicate entity warning).
- `yarn typecheck`: ok.
- `yarn verify`: green through `build` (run 1 failed at `glossary:check`, run 2 at `test`; both fixed).
- `yarn test:integration:vereino --filter TEST-I06`: run 1 `yarn initialize failed` (password policy); run 2
  `Ambiguous query-index entity metadata: auth:consent_event`; run 3 starts and fails:
  `Error: /api/club_core/public/<slug>/events/<event>/files/<id>` answers 404, log
  `"reason":"subject_projection_failed","msg":"Attachment owner access denied"`.

## Open problems (need the owner)

1. **Attachment reads (0.11.0 private-attachment parent authorization).** `readScoped` now runs a parent-entity check;
   a Vereino owner entity has no resolver and no platform ACL entry, so every non-superadmin read answers 403 and the
   public routes that fabricate an auth (`club_core/api/public-shared.ts`, `club_core/services/web-app.ts`) answer 404.
   Private-partition bytes through `/api/attachments/file|image` also need `attachments.view`, which no Vereino role
   holds (`club_core/services/place-files.ts`, `section-content.ts`, `club_core/lib/files.ts`,
   `activities/lib/club-event-files.ts`). Owners affected: `club_core` (club settings, section, place, contract),
   `people` (person, person import), `activities` (club event, event picture), `training` (outline, exercise, library
   entry, library exercise), `facilities` (incident), `payments` (bank import).
2. **Feature-gated widgets on `/club`.** 0.11.0 `InjectionSpot` drops a widget with `metadata.features` when the page
   has no ACL source (no `BackendChromeProvider` payload, no portal). About 42 member widgets on `vereino:club:*` spots
   no longer render (Today tiles, notification bell, club switcher, profile, ward and session sections). The AGENTS.md
   rule that `InjectionSpot` mounts a widget whatever its features is no longer true.
3. **E-mail sender name.** With the instance `RESEND_API_KEY`, the 0.11.0 Resend adapter replaces `from` with the bare
   `NOTIFICATIONS_EMAIL_FROM`, so "<club> via Vereino" (REQ-M03, `foundation/services/email-render.ts`) is lost in
   production. Tests capture e-mail before the adapter and do not show it.

## Not done yet (next steps after the decisions)

- Fix 1–3 as decided; run the integration tests of the touched areas, `ISSUE-483`, `ENG-TEST-11`, `ISSUE-744`,
  `ISSUE-738`, `TEST-2F01`, `ISSUE-1744`, `TEST-PR09`, `TEST-M07` (new platform tables vs `PLATFORM_CLUB_TABLES`),
  the full suite and `browser-smoke`.
- Remove the StepIndicator `aria-allowed-attr` axe baseline entry (fixed upstream, `data-orientation`).
- Small: catch `isCredentialsUndecryptableError` in `payments/services/stripe-keys.ts`.
- Docs: drop "integration credentials need re-entry" (`docs/ops/key-store.md`, `docs/compliance/key-inventory.md`;
  fixed by #11818); `docs/ops/email.md` example sender.
- Update `CONTRIBUTING.md` (versions, patch table), the engineering spec stack baseline with a changelog file, the
  `.ai/upstream/` record statuses (fixed upstream: LookupSelect name, tabs props, tag contrast, Vault CAS create, key
  rotation, encrypted writes without DEK, audit strip), new drafts (entity class name collision across modules; the
  three behaviour changes above if the owner wants them reported), a lesson for the class-name collision.
- Encryption guard removal (platform `OM_ENCRYPTION_UNAVAILABLE_POLICY=reject` now covers it) waits for
  `TEST-K05` against the platform's 503; `stripForResources` exists
  (`audit_logs/services/actionLogService.ts:1553`), adoption waits for #1664.
- Operator follow-ups for the deploy: 0.11.0 migrations, `sync-maps` for the renamed consent map, search-token cutover.
