# Run: upgrade Open Mercato from 0.10.1 to 0.11.0 (#1930)

- **Trigger:** cezar issue run (`om-auto-fix-issue 1930`), issue labelled `cezar` by the owner; owner approval comment of
  2026-12-23 ("Approved: upgrade Open Mercato from 0.10.1 to 0.11.0 now, as scoped in this issue").
- **Issue:** #1930. **Branch:** `chore/issue-1930-upgrade-open-mercato-0-11-0`.
- **Status:** done; PR opened (see *Pull request*). The run stopped once for three owner decisions (*Decisions*); the
  owner then told the run to continue autonomously with the recommended defaults, and the run re-claimed the issue.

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
8. Stopped for three owner decisions, released the claim (comment 7987950213), pushed the branch.
9. The owner said to continue autonomously; re-claimed (comment 7987966538) and applied the recommended defaults
   (*Decisions*).
10. Checked the new 0.11.0 platform tables against the club export and deletion list, the upstream records, the docs and
    the engineering spec; wrote the run's upstream drafts and lesson; opened follow-up #1932.
11. Ran the integration tests of every touched area locally, then `yarn verify`, `yarn install --immutable`, the browser
    smoke and `yarn guard`.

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
- Integration harness: the seeded admin password is now `qa-placeholder-admin` (0.11.0 `initialize` checks a pinned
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
- Final gate on the branch tip: `yarn install --immutable` ok; `yarn verify` green (on the way: two lint errors in
  test files, five unformatted files, and a `jest.fn` typing the build's typecheck refused; each fixed).
- `yarn guard`: 30 blocking `new-lock-package` findings, all transitive packages of the `@open-mercato/*` 0.11.0 bump
  (`@node-rs/argon2*`, `@open-mercato/cache-provider-*`, `kms-driver-vault`, `queue-provider-*`,
  `rate-limit-provider-*`, `search-token-provider-postgres`, `@radix-ui/react-dropdown-menu`, `react-menu`, `utils`,
  `hucre`); 4 warnings (agent rule files). No direct dependency was added; the owner decides `guard-approved` on the PR.
- Browser smoke (`yarn test:integration:vereino:start` + `login-smoke.mjs`, agent-browser v0.38.2 as in CI): signed in
  and reached `/backend`; the footer shows `Version 0.11.0`. Chromium needs a short `TMPDIR` (the cezar temp path is
  too long for its singleton socket).
- Integration, after the decisions (`yarn test:integration:vereino --filter <ID>`, one id per run), all passed:
  ISSUE-483, E02-S03, TEST-GA02, TEST-F11, TEST-I05, TEST-I07, TEST-026, E31-S01, TEST-OA05, TEST-OA04, TEST-L18,
  E02-S05, TEST-EX06, TEST-EX12, ENG-TEST-11, TEST-2F01, TEST-040, TEST-PR09, ISSUE-744, ISSUE-738, E07-S08, TEST-U08,
  TEST-T08, E06-S22, TEST-M07, ISSUE-628 (8.6 min), ISSUE-1646, ISSUE-1471, TEST-G06, ISSUE-1410, ISSUE-1860,
  ISSUE-1744. Failures on the way (each fixed, see *Further changes*): TEST-040 (logo URL and `next/image`),
  ISSUE-628 (`400 unregistered_translation_entity`, then 187 problems, all 429), ISSUE-744 (`403 {"error":"Forbidden"}`),
  ISSUE-738 (6th sign-in refused), TEST-PR09 (uncovered `scheduled_job_occurrences`, `system_email_deliveries`),
  TEST-M07 (`delete-club` exit 1), ISSUE-1744 (`req.nextUrl` undefined; `Attachment access registry is invalid`;
  an extra `undefined` tenant in the `acl-deny status` lines).

## Decisions (open problems at the stop, resolved with the recommended defaults)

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

Resolution:

1. Every Vereino file read goes through `readOwnedFile` (`foundation/lib/owned-file.ts`, the platform's
   `attachmentService.readScopedForOwner`) after the module's own authorization: the module's record names the
   attachment, its owner, assignment and private partition, so a wrong id answers 404. The links to the generic
   `/api/attachments/file|image` routes are replaced by module routes: `GET /api/club_core/files/{attachmentId}` (club and
   section logos for any signed-in user, section materials and place files after the section or structure read check;
   `club_core/services/staff-files.ts`) and `GET /api/activities/club-events/{id}/files/{fileId}/content` (now also the
   poster and funder logos, with the event read check). Converted: `facilities` incident photos, `club_core` contracts,
   public files and web app icons, `training` exercise, outline and library images, `activities` event files,
   `people` person photos. Bank and person imports parse the upload and read no stored file.
2. `metadata.features` removed from the 39 widgets on `vereino:club:*` spots; 31 already feature-check themselves
   before their first read, the others are gated by their page or spot context. 0.10.1 never filtered them on `/club`
   either. `AGENTS.md` and the lesson `club-spot-widgets-hide-themselves-when-refused` say so.
3. The bare operator sender is accepted for this upgrade: `docs/ops/email.md` asks for a bare
   `NOTIFICATIONS_EMAIL_FROM`, the boot check warns when it is not (with `RESEND_API_KEY`), and #1932 brings
   "<club> via Vereino" back (upstream draft `2026-12-23-operator-sender-drops-display-name.md`).

## Further changes after the decisions

- Club export and deletion (`club_core/lib/club-offboarding.ts`) cover the 0.11.0 tables with a `tenant_id`:
  `consent_subjects` (data, tenant or user), `consent_events` (data), `attachment_privacy_cleanups` (derived),
  `search_token_backfill_state` (derived), `scheduled_job_occurrences` and `system_email_deliveries` (derived work
  queues; found by TEST-PR09) and `search_tokens_v2` (derived, optional: it exists only during the
  search-token cut-over of a database that already had tokens).
- Club logo in the staff header: the platform `AppShell` sends a relative logo URL through the `next/image`
  optimizer, which throws on the new route's `?size=` (and would cache an authenticated image for everyone); the
  backend layout now passes an absolute same-origin URL (`sameOriginUrl` in `club_core/lib/files.ts`), which the shell
  passes through unoptimized (found by TEST-040).
- API catch-all: the 0.11.0 template's `isCrossOriginSessionMutation` also refuses same-site requests and cookie requests
  with a bearer token, against the owner decision ENG-Q-11 (#744); it now refuses only what Vereino's
  `crossSiteApiVerdict` refuses too, so production keeps its current behaviour (found by ISSUE-744).
- Integration harness: `RATE_LIMIT_ENABLED=false` in the runner, because 0.11.0's `OM_INTEGRATION_TEST` switches the
  platform limiter off only outside a production build and the runner starts one (ISSUE-628's 9,000 calls were
  refused with 429, ISSUE-738's sign-in at the 6th attempt; production unchanged); the
  `delete-club` deletion reads back only attachments and schedules, because the compact `search_tokens` and
  `search_token_backfill_state` have no `id` column (TEST-M07); the
  tenant deny probe hands the catch-all a `NextRequest` (0.11.0 admission reads `nextUrl`, ISSUE-1744); the ISSUE-628
  translation probes use a club's dictionary entry, because 0.11.0 translates only registered entity types and
  answers 404 for a record outside the caller's scope (stricter than before); TEST-040, TEST-U08 and TEST-T08 assert
  the module file routes.
- QA probes that load the generated registries in plain Node import `_fixtures/app-boot-hooks.mjs` first: the 0.11.0
  bootstrap registry reaches `next/navigation` and `@vereino/ui` TSX sources, which plain Node cannot load (the probe
  then logged `Failed to load generated registry` and every attachment access check failed). The tenant deny probe also
  drops the platform's log records from a command's stdout: 0.11.0's pino logger writes JSON to stdout unless
  `OM_LOG_DESTINATION=stderr`, so a script that parses a `yarn mercato` command's JSON lines must skip records with
  `level`, `time` and `msg` or set that variable.
- Axe baseline: the `StepIndicator` `aria-allowed-attr` entry removed (0.11.0 uses `data-orientation`).
- Docs: `CONTRIBUTING.md` (versions, patch table), the engineering spec's stack baseline (changelog file
  `2026-12-23-issue-1930-open-mercato-0-11-0.md`), `docs/ops/email.md`, `deploy.md`, `key-store.md`,
  `docs/compliance/key-inventory.md` (integration credentials are re-sealed by rotation since 0.11.0).
- `.ai/upstream/`: set to `fixed-upstream` with an *Upgrade check*: LookupSelect selection name, tabs rest props (the
  Vereino workaround stays until checked in a browser), tag brand contrast (the AGENTS rule stays until axe confirms),
  Vault CAS create; an *Upgrade check* added to key rotation, encrypted writes without a DEK (Vereino guard stays until
  `TEST-K05` runs against the platform's 503) and audit rows (`ActionLogService.stripForResources` exists at
  `audit_logs/services/actionLogService.ts:1553`; adoption is #1664). README: #10119 fixed in 0.11.0.
- New drafts (owner approves filing): `2026-12-23-entity-class-name-collision-breaks-initialize.md`,
  `2026-12-23-operator-sender-drops-display-name.md`. New lesson `entity-class-names-unique-across-platform-modules`.

## Not done (deliberately)

- `payments/services/stripe-keys.ts` does not catch the new `isCredentialsUndecryptableError`: no behaviour change
  needed for the upgrade (the read still fails closed); adopting it is a new feature, out of the issue's scope.
- `src/providers/kms.ts` of the template not adopted: it needs `@open-mercato/kms-driver-vault`, a new direct
  dependency (Ask First); Vereino's own Vault key store keeps working.
- Encryption guard removal waits for `TEST-K05`; `stripForResources` adoption is #1664.

## Operator steps for the deploy

1. Set `NOTIFICATIONS_EMAIL_FROM` to the bare operator address of `docs/ops/email.md` step 3 before the deploy (every e-mail fails
   otherwise; the app warns at start).
2. The predeploy runs the 0.11.0 platform migrations (`auth` consent ledger and anonymization, `attachments` privacy
   clean-up, `audit_logs` stripped-at, `query_index` compact search tokens) and `foundation encryption-keys sync-maps`,
   which adds the encryption map of the renamed `people:person_consent_event`.
3. A database that already has search tokens builds `search_tokens_v2` beside them and cuts over later (platform
   upgrade check); nothing to do by hand.

## Upgrade hours

The run started at about 09:20 UTC on 2026-12-23 and ended at about 14:35 UTC the same day (agent time, including the
stop for the owner decisions and the integration runs).

## Pull request

#1937 (`review`, `dependencies`, `needs-qa`, `priority-high`, `risk-high`). It waits for the owner's `guard-approved`
(30 transitive lockfile packages of the bump) and QA; the run does not merge it.
