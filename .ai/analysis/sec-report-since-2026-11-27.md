# Security report — merges since 27 November 2026 (#1032)

Window: **2026-11-27 → 2026-12-02** (base: `main`, analysis ref `f8aa814f`) · Units analyzed: 105 PRs (83 with code, configuration or CI; 22 docs-only) · Excluded: 5 (run-log-only PRs #952, #933, #932, #931, #921) · Merged into other bases: 0 · Residue past `--max-units`: 0 (cap raised to cover the whole window, as #1032 asks)
Partial or failed units: #887 (Open Mercato 0.9.0 → 0.10.1 upgrade, 106 files) is partial — app runtime, headers, dispatcher, compose, Docker and lockfile pins reviewed; dev-only setup scripts skimmed by name only.

The repository is public, so this report follows the `withhold-live` disclosure policy: a live high or critical finding appears only as a placeholder, and its detail goes to the maintainers through a private draft GitHub security advisory (`SECURITY.md`). Severity names follow the skill: blocker = critical, major = high, minor = medium. The external penetration test (#743) is out of scope.

## Executive summary

- **Total findings: 0 blocker, 2 major (high), 16 minor (medium), 17 nit, 52 info; 2 withheld for private disclosure** (W-1 in #1048, W-2 in #1049, each with a private draft advisory).
- **Top OWASP categories (minor and above):** A04 Insecure Design (5), A05 Security Misconfiguration (3), A01 Broken Access Control (2 minor + 1 major), A07 (2), A08 (1 minor + 1 major).
- **Owner's focus areas:**
  - **Sessionless routes** (invitation links, group sign-up QR, public club pages and pictures, TLS ask, app manifest and icon): tokens are 256-bit, stored as HMAC hashes, compared in constant time; each approved system-scope lookup narrows to the found club at once. Gaps: header hardening of the invitation page (#1064), revocation not reaching an already started password setup (#1054), unthrottled manifest/icon lookups (#1060).
  - **`pilot_register` (operator-only):** the operator scope comes only from `VEREINO_OPERATOR_*`; every operator route refuses sessions of any other tenant, superadmin included; the club-status route reads only the caller's own club; all new tables joined `lib/club-tables.ts`. Gaps: audit entry for the operator account (#1051) and the seed's environment guard (#1050).
  - **Cross-club isolation:** every new route of `pilot_register`, `lifts`, `enrolment`, `people` invitations and `activities` pictures/SZSP view has isolation-inventory probes and takes its scope from the session; no finding lets one club read or change another club's data. The platform `translations` routes enabled in #947 are the one surface without a probe (#1061).
  - **Deletion and erasure paths:** picture undo and erasure release bytes after commit; consent withdrawal is a veto; per-club key deletion fails closed. Gap: a failed byte release is never retried (#1052).
- **Deep vectors surfaced:** two withheld (A01, A08), token lifetime after revocation, provenance pinning of deploy images, build secrets in image layers, unthrottled public lookups, payload-scope fallback in subscribers (nits, several modules).
- **Riskiest remaining area:** delivery and infrastructure — tag-triggered deploys, image provenance and build secrets (#1057, #1058, #1056) — reviewed from repository files only; the live GitHub and host settings were not inspected.

## Filed issues

Each confirmed medium-or-higher finding (minor and above) has its own issue, labelled `security`; `cezar` where the fix needs no owner decision. The two withheld findings carry no detail in public.

| Issue | Severity | OWASP | Finding | Found in | `cezar` |
|---|---|---|---|---|---|
| #1048 | Major | A01 | withheld — private advisory W-1 | #888 | no (an autonomous run cannot read the advisory) |
| #1049 | Major | A08 | withheld — private advisory W-2 | #835 | no (an autonomous run cannot read the advisory) |
| #1050 | Minor | A04 | seed-pilot runs when no environment marker is set | #991 | yes |
| #1051 | Minor | A09 | operator account created without an audit entry | #1013 | yes |
| #1052 | Minor | A04 | failed release of event picture bytes is never retried | #897 | yes |
| #1053 | Minor | A04 | reused existing person invited at the applicant's address | #891 | yes |
| #1054 | Minor | A07 | revoked invitation link leaves its password-setup token valid | #888 | yes |
| #1055 | Minor | A07 | no long-window cap on failed second-factor codes | #831 | no (limits are the owner's) |
| #1056 | Minor | A05 | ENTERPRISE_TOKEN passed as a build ARG | #814 | yes |
| #1057 | Minor | A01 | any `v*` tag can deploy to staging | #979 | no (settings) |
| #1058 | Minor | A08 | image attestation not pinned to a source ref | #949 | yes |
| #1059 | Minor | A05 | `OM_TEST_MODE=1` on in `.env.example` | #914 | yes |
| #1060 | Minor | A04 | sessionless app icon and manifest routes not rate-limited | #882 | yes |
| #1061 | Minor | A01 | platform translations routes have no cross-club probe | #947 | yes |
| #1062 | Minor | A06 | high and critical advisories in `yarn npm audit` | #1019 | yes |
| #1063 | Minor | A02 | Vault unseal shares on the same host (design) | #937 | no (owner decision) |
| #1064 | Minor | A05 | invitation link page lacks no-referrer and no-store | #875 | yes |

Not filed: the minor design note of #920 (free-text pickup place and message shown to other parents) — the spec accepts it and the lifts batch found it rendered as text and capped; it stays a check for the next lifts review.

## Consolidated next steps — go deeper

Deduplicated from the per-unit lists below and ordered by expected impact (the full per-unit lists stay in each fragment). Exactly one is **[recommended]**.

- **[recommended]** Fix the withheld major finding W-1 (#1048) through its private advisory, then re-run `om-auto-sec-report-pr` on the fixing PR — the only high finding reachable by a signed-in user.
- Fix W-2 (#1049) through its private advisory, then re-run `om-auto-sec-report-pr` on the fixing PR.
- Audit the delivery chain end to end — `v*` tag rulesets, `staging`/`production` environment rules, attestation `--source-ref`, build secrets (#1057, #1058, #1056) — against the live GitHub settings, not only the repository files.
- `om-auto-sec-report-pr pr:887 --deep-scan` — finish the partial unit: the dev scripts, the platform's default role features added between 0.9.0 and 0.10.1 (club administrators hold the platform `admin` role, so `sync-role-acls` grants them whatever the enabled modules added), and upstream auth and route-metadata defaults.
- Audit every persistent subscriber for the `ctx.tenantId ?? payload.tenantId` fallback (seen in `enrolment` and `lifts`, and in older `facilities` and `payments` subscribers) and decide one repository rule.
- Audit the sessionless family (`/club/i`, `/club/d`, `/p/...`, manifest, app icon, public pictures) for one shared header and rate-limit policy (#1060, #1064).
- Audit queue payloads for personal data now that a deleted club's one-off jobs stay on the shared Redis until they run (#881).
- `om-auto-sec-report-pr pr:926 --deep-scan` — parent lifts is the largest new surface that shows one family's data to another (phones, pickup places, messages).

## Risk heatmap

| OWASP category | Blocker | Major | Minor | Notes |
|---|---|---|---|---|
| A01 Broken Access Control | 0 | 1 | 2 | in-club reach and settings; cross-club isolation held everywhere |
| A02 Cryptographic Failures | 0 | 0 | 1 | design: where the Vault unseal shares live |
| A03 Injection | 0 | 0 | 0 | new filters bind parameters; notification links validated |
| A04 Insecure Design | 0 | 0 | 5 | environment guard, retry of byte release, duplicate reuse, public lookups, lifts free text (design) |
| A05 Security Misconfiguration | 0 | 0 | 3 | build secret, test-mode switch default, token page headers |
| A06 Vulnerable and Outdated Components | 0 | 0 | 1 | audit advisories, mostly tooling |
| A07 Identification and Authentication Failures | 0 | 0 | 2 | second-factor long window, setup token after revocation |
| A08 Software and Data Integrity Failures | 0 | 1 | 1 | deploy image provenance |
| A09 Security Logging and Monitoring Failures | 0 | 0 | 1 | operator account creation |
| A10 Server-Side Request Forgery | 0 | 0 | 0 | no new outbound fetch of user-supplied URLs |
| Out of scope (not OWASP) | — | — | — | 2 info findings |

Withheld findings count in their row; the notes never describe them.

## Deep vectors — coverage matrix

Abbreviated to the vectors that surfaced a risk or stayed inconclusive; every unit's full table is in its fragment below.

| Vector | Units | Outcome |
|---|---|---|
| Withheld A01 finding | #888 | risk surfaced | withheld |
| Withheld A08 finding | #835 | risk surfaced | withheld |
| Supply chain: provenance pinning of deploy images | #949, #979 | risk surfaced |
| Secrets in build layers | #814 | risk surfaced |
| Token lifetime after revocation | #888 | risk surfaced |
| Header hardening of token pages | #875, #888 | risk surfaced |
| Brute force over a long window | #831 | risk surfaced |
| Unthrottled sessionless lookups | #882, #907 | risk surfaced |
| Fail-open environment guard | #991, #969, #914 | risk surfaced |
| Retention after a failed delete | #897 | risk surfaced |
| Identity merge on duplicate reuse | #891 | risk surfaced |
| Payload-scope fallback in subscribers | #905, #891, #926 | risk surfaced (nit) |
| TOCTOU on audit-once entries | #926 | risk surfaced (nit) |
| Platform default role features after upgrade | #887 | inconclusive (next step) |
| Production reachability of audited dependencies | #1019 | inconclusive (next step) |

## Per-unit findings

Every fragment as written by its unit, newest merge first.

## PR #1028 — docs(specs): record owner decisions of 2026-12-02 (Q-SZ01, Q-PR09, lawyer batch)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Specs only (SZSP copy view, pilot register, training outlines, section sign-up, parent lifts) plus run log and changelog files; no code.
- Pilot register phase 4 (REQ-PR12, DD-PR09, DD-PR11): the lapse rule is built behind an operator switch `VEREINO_PILOT_LAPSE_RULE` (off by default): grace 14 days, then 90 days read-only with export, then a "to delete" list; deletion never automatic, only `club_core delete-club` (dry run + `--confirm`).
- SZSP spec: an editable per-club dictionary table seeded by a subscriber and a lazy first read.
- Lawyer items (training, sign-up form, lifts) are batched into one consultation; production-release gates stay as written.
- Top OWASP categories: A04 Insecure design. Deep vectors surfaced: Phase 4 global write-refusing interceptor is.
- Recommended next run: `om-auto-sec-report-pr 1028` — When phase 4 is built (#1027), run `om-auto-sec-report-pr` on it: interceptor scope, operator-tenant exclusion, switch parsing (`on` only), and the `club_read_only` / `club_access_lapsed` error paths.

### info: Phase 4 global write-refusing interceptor is a broad availability lever

- OWASP: A04 Insecure design; status: info

A wildcard command interceptor that refuses every write for a lapsed club (spec, REQ-PR12) must resolve the club from the trusted session scope, never from payload, must never match the operator tenant, and must be inert when the switch is off (stated). Intent only; verify at implementation with the isolation inventory (club B must be unaffected).

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Scope and tenant isolation (design) | checked | the lapse guards are a global command interceptor and an API/page guard of `pilot_register` (spec table, "Read-only and no-access guards"); the spec says they act only for the club in the session, which the implementation phase must prove with cross-club probes |
| Data retention / deletion (design) | checked | reuses the existing offboarding notice (90 days), the club export and `delete-club`; no second deletion path (DD-PR11); the export window is the data subject safeguard |
| Consent / legal (design) | checked | restricting guardians and participants from a club on lapse and the later deletion are legally sensitive; the spec defers them to the owner lawyer consultation and keeps the switch off |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] When phase 4 is built (#1027), run `om-auto-sec-report-pr` on it: interceptor scope, operator-tenant exclusion, switch parsing (`on` only), and the `club_read_only` / `club_access_lapsed` error paths.
2. Add an isolation test: a lapsed club A must not change club B writes or the operator tenant.
3. Keep the lawyer gate for turning the switch on in production in the release checklist.

## PR #1024 — feat(activities): SZSP copy view phase 1 — certification setting, Do SZSP list, planned mark, planning reminders (#1020)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none; both new routes resolve scope from the session and check grants per team or session.
- Recommended next run: `om-auto-sec-report-pr pr:1024 --deep-scan` — confirm `authorizeReportTeam` callers all share the 404-for-other-club behaviour.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/api/szsp/sessions/route.ts:14`

- **What:** the route declares `requireAuth` without `requireFeatures`; the feature check (`activities.reports.view` / `view_own`) is done inside `authorizeReportTeam` (`services/pzpn-export.ts:79-81`).
- **Why:** correct today, but the gate is not visible in metadata or OpenAPI feature lists, so a refactor could drop it unnoticed.
- **Fix:** keep as is or document the in-service gate next to the metadata (the PZPN export routes use the same pattern).
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Other club's team / sessions in the SZSP view | covered | `services/szsp-view.ts` → `authorizeReportTeam`: group read in session scope, grant on group/section, 404 otherwise; inventory entries `isolation/inventory/activities.json:714,720` |
| Marks on sessions outside grant | covered | `commands/szsp.ts` `authorizedSessions`: scoped find, all-or-nothing 404, school-team check, re-run in the write transaction and in undo |
| Raw SQL | covered | `commands/szsp.ts` `writeMark` parameterized, filtered by tenant + organization |
| Certification setting | covered | `club_core.manage` PUT; `pzpnSchoolSectionIds` limited to the club's sections (404 otherwise) |
| Reminder job scope | covered | `workers/szsp-planning-reminders.ts` via `clubJobWorker` trusted scope; digest with team names and counts only |
| New tables | not applicable | columns only (`activities_occurrences`, `club_core_club_settings`, `club_core_sections`) — no club-tables entry needed |
| Injection / SSRF / crypto / upload | not applicable | none introduced |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1024 --deep-scan` — all routes that delegate their feature gate into a service.
- Audit the reminder dedupe key `szsp-plan:{personId}:{periodFrom}` for cross-club collision in the foundation dispatch store.
- `om-auto-sec-report-pr pr:1011` — coach authority over series sessions that this view lists.

## PR #1013 — fix(pilot_register): operator landing, mark-paid tier error, localized operator invite (#999)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 1 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: A09. Deep vectors surfaced: none; the sign-in interceptor only rewrites the platform default redirect for a verified operator session.
- Recommended next run: `om-auto-sec-report-pr pr:991` — it introduced the direct user write this PR now uses on production.

### [Minor] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/pilot_register/services/operator-scope-init.ts:162`

- **What:** the operator's account is now created with `sendInviteEmail: false`, which routes `createAccount` to `createInvitedUser` (`packages/app/src/modules/foundation/services/accounts.ts:81`, `:107`): a direct ORM write of the user and its role links instead of the platform command `auth.users.create`.
- **Why:** on production this is the most privileged Vereino account outside the platform superadmin (it reads every club's register row), and its creation leaves no platform action-log entry; only the shell's JSON line records it.
- **Fix:** record an action-log entry (or a structured audit log line) in the operator scope when `init-operator-scope` creates or re-invites the operator user, or create the user through the platform command and send the localized invitation afterwards.
- **Apply elsewhere:**
  - `packages/app/src/modules/people/services/pilot-seed-contributor.ts:137` — same pattern, different context — worth a look — the pilot seed's test accounts, staging only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Open redirect through the login interceptor | covered | the redirect is replaced only when it equals `/backend` and only with the fixed `/backend/operator/pilots` (`lib/operator-landing.ts:174-176`) |
| Trusting unverified token claims | covered | `verifyJwt` on the token the platform just issued; the operator scope comes from the environment (`services/operator-landing.ts:115-143`) |
| Interceptor blocking or breaking sign-in | covered | after-hook only, 5 s timeout, any failure keeps the answer and logs a warning (`api/interceptors.ts:87-95`) |
| Feature check by role name | covered | `rbacService.userHasAllFeatures(['pilot_register.view'])` in the operator scope |
| Invitation token handling | covered | unchanged platform flow: one-time link stored as a hash, 48 h; only the copy variant changed |
| Mark-paid tier error and dialog fields | covered | client-side field mapping only; server validation unchanged |
| Audit of operator account creation | risk surfaced | minor above |
| All other vectors (SSRF, uploads, injection, CSP, supply chain) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:991` — the origin of `createInvitedUser`, which now has a production caller.
- Audit every caller of `createAccount` with `sendInviteEmail: false` for an audit trail and a uniqueness guarantee on the e-mail hash under concurrency.
- `om-auto-sec-report-pr pr:996` — the operator scope checks this PR's landing relies on.

## PR #1012 — feat(club_core): pilot club seed, phase 3 — fees and messages (#968)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 1 nit, 0 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none above nit; the charge generation refactor keeps its lock and scope.
- Recommended next run: `om-auto-sec-report-pr pr:991` — the seed's environment guard is the main control of all three phases.

### [Nit] A04 Insecure Design — `packages/app/src/modules/payments/services/generation.ts:132`

- **What:** `writeGeneration` moved from the command file into an exported service, so it now runs without the command's authorization, period-range check and advisory lock unless each caller adds them.
- **Why:** both current callers do (the commands, and the seed at `packages/app/src/modules/payments/services/pilot-seed-contributor.ts:116` with `tryLockGeneration`), so nothing is exposed; a future caller that skips the lock could write a month twice.
- **Fix:** take the advisory lock inside `writeGeneration` (or assert it is held) and document that the caller must pass a trusted scope.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Refactor dropped a check of `payments.charges.generate` | covered | authorization, `periodInGenerationRange` and `tryLockGeneration` stay in the command before the call (`payments/commands/generate.ts`) |
| Double charge on concurrent generation | covered | the seed takes `tryLockGeneration` and adopts an existing `ChargeGeneration` of the month |
| Receipt numbering race | covered | the seed locks receipt numbering before it writes paid receipts |
| Writes outside the found scope | covered | payments and communication contributors spread the scope into every read and create (`communication/services/pilot-seed-contributor.ts:61`) |
| Money in floating point | covered | amounts come from the pure plan in `club_core/lib/pilot-seed/money.ts`, unit-tested |
| Seeded message content | covered | fixed fictional text from the plan, no user input; rendering unchanged |
| Environment guard | covered | unchanged from PR #991 (see its fragment) |
| New tables / isolation inventory | not applicable | no table or route added |
| All other vectors (SSRF, uploads, auth, CSP, supply chain) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:991` — every seed phase relies on its environment guard and fresh-club preflight.
- Audit exported write helpers moved out of command files (`writeGeneration` and similar) for locks and authorization that stayed behind in the command.
- `om-auto-sec-report-pr pr:1000` — the calendar phase this one builds on.

## PR #1019 — chore(deps): update dependency node-forge to v1.4.4 [security]
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 1 minor, 0 nit, 0 info; 0 withheld.
- `yarn.lock` node-forge 1.4.3 -> 1.4.4 (published 2026-11-23, merged 2026-12-02); the root `resolutions` entry `node-forge: 1.4.4` is at `package.json:84`, so one copy remains (`yarn.lock` has a single `node-forge@npm:1.4.4` entry).
- The old version is the target of a Renovate security update; the new one clears it at the main tip.
- Main-tip audit (see finding) shows other advisories still open.
- Top OWASP categories: A06 Vulnerable and outdated components. Deep vectors surfaced: `yarn npm audit` at the main.
- Recommended next run: `om-auto-sec-report-pr 1019` — Triage the open audit items listed in the finding (production-reachable first: `ws`, `websocket-driver`, `uuid` through `newrelic`) and decide per item: resolution, accept, or wait for upstream.

### minor: `yarn npm audit` at the main tip still reports high and critical advisories (live)

- OWASP: A06 Vulnerable and outdated components; status: live at main tip

Run read-only against the lockfile at `f8aa814f`. Open and high or critical: `tar` 7.5.22 (many node-tar advisories; only reachable through `node-gyp` 13.1.0, build time), `ws` 8.21.3 and 8.22.0 (below 8.23.0, memory exhaustion; via `engine.io`/`socket.io` of `react-email`, `@newrelic/security-agent`, `happy-dom`, `jsdom`, `storybook`), `websocket-driver` 0.7.5 (critical and high; via `faye-websocket` from `@firebase/database`), `engine.io` 6.6.11, `cross-spawn` 7.0.6 (critical, Windows only; via the MCP SDK and the Open Mercato CLI). Moderate: `glob`, `minimatch`, `uuid` 9.0.1 (via `newrelic`). Most chains look like build, dev-preview or test tooling; production reachability of `ws`, `websocket-driver` and `uuid` is inconclusive. Next step: map each to a production or dev-only path and add resolutions or accept with a recorded reason (CONTRIBUTING.md resolution table).

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories of the old/new version | checked | node-forge no longer appears in `yarn npm audit` at the main tip |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Triage the open audit items listed in the finding (production-reachable first: `ws`, `websocket-driver`, `uuid` through `newrelic`) and decide per item: resolution, accept, or wait for upstream.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #1014 — docs: README status (pilot), Polish one-liner and link to vereino.org
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- README text, one run log; points to the project site and says "pilot" status.
- The README is public (the repository is public); no secrets, hostnames or internal addresses added.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 1014` — No action needed.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Information disclosure | checked | only public marketing facts (region, month); no credentials, no infrastructure detail |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] No action needed.
2. Keep the run-log rule that public docs never carry hostnames or addresses of staging/production.
3. Re-check the README when the VPS goes live (do not publish the origin IP).

## PR #1018 — docs(specs): copy view and deadline reminders for PZPN's SZSP (#1017)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- New spec: a "Do SZSP" copy view for certified football schools, "planned" and "copied" marks, reminders before SZSP deadlines; no new public route, no external call.
- REQ-SZ11 and the non-goals: Vereino never logs in to SZSP, stores PZPN credentials, scrapes or fills forms (D-050 section 5). That removes the main credential-handling risk.
- Out of scope: PESEL, medical data, parents' statements.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 1018` — When phase 1 code lands (PR #1024), confirm the "Do SZSP" routes narrow by group for coaches (404 for other clubs, 403 or 404 for other groups) and are in the isolation inventory.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Credential / external integration (design) | checked | no credential storage and no automation into SZSP by design; the spec forbids a "send to SZSP" action |
| Scope and tenant isolation (design) | checked | new club-scoped tables and routes; per-method features and coordinator/coach scoping (a coach sees only own group) must be verified at implementation |
| Personal data (design) | checked | the view lists children's names and attendance for coaches; the same data coaches already see, scoped to own team |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] When phase 1 code lands (PR #1024), confirm the "Do SZSP" routes narrow by group for coaches (404 for other clubs, 403 or 404 for other groups) and are in the isolation inventory.
2. Check the new `activities_szsp_event_types` table is in `activities/lib/club-tables.ts` (export and delete lists).
3. Review the reminder e-mails for personal data (names of children) in the body.

## PR #1015 — docs(decisions): D-050 copy into PZPN's SZSP and its deadlines
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Decision record and brief row only. D-050 section 5: no import, API or automation into SZSP; Vereino stays a copy helper.
- No new data flow leaves the system.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 1015` — Keep REQ-SZ11 as a test: assert no route or setting stores a PZPN credential.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Credential / external integration (design) | checked | decision explicitly rules out credentials and bots (certificate risk) |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] Keep REQ-SZ11 as a test: assert no route or setting stores a PZPN credential.
2. Revisit only if PZPN opens an API (then a new decision and a security review).
3. Link D-050 from the integration guide so nobody adds a scraper.

## PR #1007 — fix(communication): head a moved-session notice as a schedule change, not a cancellation (#1006)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1011` — the move flow that produces these notices.

No findings. A pure rule (`packages/app/src/modules/communication/lib/thread-rules.ts`) picks a heading key and `ThreadMessages.tsx` renders it through i18n; no new data, route or rendering sink.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS in rendered heading | covered | catalog text via i18n, no raw HTML |
| All other vectors | not applicable | UI label selection only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1011` — the producing command.
- Audit `communication` thread message rendering for any raw-HTML path on system messages.
- No further run needed for this PR alone.

## PR #1002 — feat(pilot_register): reminders, deciding status and the club administrator's view (#995)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none above nit; the club-status route reads only the session's own club.
- Recommended next run: `om-auto-sec-report-pr pr:1013` — the next change to the operator area (sign-in landing and the operator account).

### [Nit] A01 Broken Access Control — `packages/app/src/modules/pilot_register/cli.ts:87`

- **What:** the shell command `pilot_register daily --tenant --org` validates both values as UUIDs but does not check that the organization belongs to the tenant before running the daily steps.
- **Why:** shell only, but a mismatched pair would count active players in the wrong tenant (zero) and store that count on the register row of the named organization.
- **Fix:** resolve the organization in the directory and refuse when its tenant differs, as `operatorScopeOf` does for the operator ids.
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/pilot_register/services/reminders.ts:119`

- **What:** the operator's copy of the reminder (to `VEREINO_OPERATOR_EMAIL`, with the club's latest count and tier) is enqueued as a foundation dispatch in the club's tenant and organization, not the operator scope.
- **Why:** the dispatch row is club-scoped storage of an operator-internal message; the data is the club's own and the address is wiped at the final state, so nothing leaks to another club, but the club's export and deletion now carry it.
- **Fix:** none required now; if operator copies grow, enqueue them in the operator scope instead.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Club-status route reads another club | covered | scope from `trustedScopeOf(ctx)` only; `readClubStatus` narrows by `clubOrganizationId` and checks `clubTenantId` (`services/register.ts:289-298`); answers `{ pilot: null }` for no row |
| Club-status data exposure | covered | returns status, dates, operator contact and banner only; no note, count, tier or operator e-mail (`lib/club-status.ts`) |
| Feature gate on the club route and widgets | covered | `club_core.manage`; client wraps the read in `nullWhenForbidden` with `OWN_FORBIDDEN_HEADERS` (`components/club-pilot-client.ts`) |
| Daily job scope | covered | `clubJobWorker` hands a trusted club scope; each step is a system command with `jobCommandContext`; `registerMayAct` stops staging |
| Staging copy acting on pilots | covered | boot check refuses `VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION` on a deployed host (`scripts/vereino-boot-env.mjs:119-120`) |
| Reminder recipients | covered | `club_admin` holders resolved by the people directory in the club scope; dispatch idempotency key per club, end date and days |
| E-mail template injection | covered | templates render through React elements; club name is escaped text |
| Isolation inventory | covered | `/api/pilot_register/club-status` GET has a `read` probe |
| Shell daily command | risk surfaced | nit above |
| All other vectors (SSRF, uploads, webhooks, CSP, supply chain) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1013` — it changes the sign-in answer of every account through an API interceptor.
- Audit the foundation dispatch for system-job enqueues whose recipients are environment addresses rather than club members — the operator copy is the first such case.
- `om-auto-sec-report-pr pr:1001` — the snapshots this phase shows to the operator.

## PR #1010 — fix(ci): balance integration shards by measured time, nine shards (#1009)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none — CI test distribution only.
- Recommended next run: `om-auto-sec-report-pr pr:835` — the runner design these shards run on.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Test coverage silently dropped by the shard plan | covered | `planShards` assigns every discovered spec file to a shard; unknown files get the mean weight (`packages/app/scripts/vereino-shard-plan.mjs`) |
| Untrusted input in `run:` | covered | only the static matrix value and `strategy.job-total` are interpolated |
| Workflow permissions / triggers | covered | unchanged (`contents: read`, `pull_request` and `push`) |
| all other vectors | not applicable | no app, data, secret or deploy change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:835` — the self-hosted runner design the shards run on.
- `om-auto-sec-report-pr pr:971` — the time and memory caps of the same test runs.
- Audit `shard-durations.json` refresh procedure — a stale table only skews balance, never skips files; re-check if that ever changes.

## PR #1011 — feat(activities): a coach moves a single training of a series (D-049)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none; the widening is an owner decision and read and write agree.
- Recommended next run: `om-auto-sec-report-pr pr:1011 --deep-scan` — other commands that still differ between `mayEdit` reads and the command checks.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/commands/occurrences.ts:206`

- **What:** a coach of the group may now move or re-staff any single session of a series (D-049); the old `coach_edit_series_session` refusal is gone and the command relies on `authorizeScoped` with `COACH_KINDS` plus the part-session check.
- **Why:** an intended widening of privilege; a substitute holding only a `self` grant is still excluded (`COACH_KINDS` has no `self`, `lib/session-edit.ts` `SESSION_EDIT_KINDS`), and the undo uses the same check.
- **Fix:** none required.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Read flag vs command check divergence | covered | `mayEditSession` → `maySessionBeEdited` with the same kinds as `COACH_KINDS` (`commands/shared.ts:29`) |
| Club event part sessions | covered | `assertMayEditPart` keeps DD-T06 |
| Undo authorization | covered | `authorizeSessionEditReplay` uses the same kinds + part check |
| Typed venue on series session | covered | `venue_requires_one_off` unchanged |
| All other vectors | not applicable | no new route, storage or input |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1011 --deep-scan` — sweep `may*` read flags against their commands.
- Audit the move notification (REQ-A09) for recipients outside the group after a coach moves a series session.
- `om-auto-sec-report-pr pr:1007` — the notice wording change.

## PR #1008 — fix(people): qualify a staff-recorded image consent and let the guardian replace it (#1005)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:896` — the authorization rules this fix builds on.

No findings. `ownerImageGrantBase` (`packages/app/src/modules/people/lib/image-consent.ts`) only rewrites the base when the actor is the owner and is granting; a staff-recorded grant still never counts for publishing (`imageGrantCounts`), and `imageChangeProblem` still refuses non-owner grants.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Staff-recorded grant counting for publishing | covered | `lib/image-consent.ts` `imageGrantCounts` / `adultImagePublishable` require owner or carry-over |
| Non-owner using the new base rewrite | covered | `ownerImageGrantBase` returns input unchanged unless `actor === owner` and `changes.image === true` |
| UI-only qualification state | covered | `imageGrantNotCounting` is display only; server decision unchanged |
| All other vectors | not applicable | doc strings of two routes and UI components; no new route, schema or scope logic |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:896` — the base consent rules.
- Audit legacy data: how many stored `image` grants were recorded by staff before #871, to confirm none were migrated as owner grants.
- `om-auto-sec-report-pr pr:897` — publishing path.

## PR #1001 — feat(pilot_register): monthly snapshot and size tiers, phase 2 (#994)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A03 (checked, clean). Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1002` — it builds the daily job and the club-facing view on top of this phase.

### [Info] A03 Injection — `packages/app/src/modules/groups/services/active-participant-count.ts:22`

- **What:** the new cross-module count is a raw SQL statement over `groups_memberships` and `groups_groups`.
- **Why:** it is fully parameterized, filters both tables by `tenant_id` and `organization_id` of the club scope passed by the job, and returns one integer only, so it is covered; it is noted because raw SQL bypasses the ORM's scope helpers and any later edit must keep both scope keys in the join.
- **Fix:** none required; keep the unit-tested scope keys when the query changes.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tier routes reachable outside the operator tenant | covered | `api/tiers/route.ts` uses `operatorContext`; tier commands call `operatorSession` (`commands/tiers.ts:103,125,151,184`) |
| Mass assignment on tier writes | covered | zod schemas allow only `label`, `minActivePlayers`, `id`, `updatedAt` (`data/validators.ts:75-98`) |
| Optimistic lock and undo | covered | `updatedAt` compared, rows locked; undo re-checks the operator session |
| Club data leaving the club | covered | only the integer from `groupsActiveParticipantCount` crosses into the operator scope (DD-PR06) |
| Snapshot job scope | covered | `record_snapshot` takes the club from the job context, writes in the operator scope, `registerMayAct` stops non-production |
| New tenant tables in `lib/club-tables.ts` | covered | `pilot_register_snapshots`, `pilot_register_tiers` added in the same PR |
| Isolation inventory | covered | the four tier methods are `exempt` with TEST-PR08 proving 403 for a club administrator |
| Raw SQL injection | covered | parameterized (finding above, info) |
| Migration scope | covered | unique indexes on tiers include `tenant_id`, `organization_id` |
| All other vectors (SSRF, uploads, auth tokens, CSP, supply chain) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1002` — the daily job and the club status route consume these snapshots.
- Audit other `em.execute` cross-module counters exposed through DI for both scope keys in every join — raw SQL is where a dropped key would go unnoticed.
- `om-auto-sec-report-pr pr:996` — the base of the operator scope this phase relies on.

## PR #996 — feat(pilot_register): pilot register phase 1 — register, start capture, operator list (#993)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 2 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none above nit; the operator-scope exception (DD-PR01, Q-PR02) is implemented as the AGENTS.md rule describes.
- Recommended next run: `om-auto-sec-report-pr pr:1002` — it adds the only club-facing route of the module and the reminder dispatches that cross from the operator register into club scope.

### [Nit] A01 Broken Access Control — `packages/app/src/modules/pilot_register/api/shared.ts:34`

- **What:** `operatorContext` compares only the session's tenant with `VEREINO_OPERATOR_TENANT_ID`, not its organization with `VEREINO_OPERATOR_ORGANIZATION_ID`.
- **Why:** harmless today because `init-operator-scope` creates exactly one organization in the operator tenant, but a second organization added there later would reach the register without a separate decision.
- **Fix:** also require `ctx.auth.orgId` (or the selected organization) to equal the operator organization, as `isOperatorSession` in `lib/operator-landing.ts` already does.
- **Apply elsewhere:**
  - `packages/app/src/modules/pilot_register/commands/pilots.ts:167` — same pattern, same risk — `operatorSession` repeats the tenant-only check for operator commands and their undo.

### [Nit] A01 Broken Access Control — `packages/app/src/modules/pilot_register/services/register.ts:149`

- **What:** `findClubPilot`, used by the system commands, matches the register row by `clubOrganizationId` only and does not compare `clubTenantId` with the job context's tenant.
- **Why:** organization ids are random UUIDs that are unique across tenants, so no cross-club write follows; `readClubStatus` (line 298) already adds the tenant check, and this one should match it.
- **Fix:** add `clubTenantId: club.tenantId` to the filter of the club-keyed lookup.
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/pilot_register/lib/club-tables.ts:5`

- **What:** the three register tables are listed in the club catalogue, but their rows live in the operator tenant, so `delete-club` keeps a deleted club's name, slug, dates and monthly counts in the register (marked `ended` by the `club_core.club.deleted` subscriber).
- **Why:** this is the documented retention of the operator's business record (spec *Retention*); it is club data, not personal data, and the operator note is encrypted (`encryption.ts`).
- **Fix:** none required; keep the retention period of ended rows written down in the spec.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Operator routes reachable by club or superadmin sessions | covered | `api/shared.ts:28-41`: 401 without a session, 503 without a verified operator scope, 403 for any other tenant; features granted only to the `operator` role (`acl.ts`, no `defaultRoleFeatures`) |
| Scope from request input | covered | operator scope from `VEREINO_OPERATOR_*` verified against the directory (`services/register.ts:73-89`); system commands take the club from `trustedScopeOf(ctx, { job: true })` only; validators carry no scope |
| System commands callable from HTTP | covered | no route executes `create_for_club`, `capture_start`, `club_deleted`; they run from subscribers and the shell with `jobCommandContext` |
| Undo / replay across scopes | covered | `authorizeReplay` and `undo` re-run `operatorSession` and lock the row in the operator scope (`commands/pilots.ts:516-555`) |
| Start capture by a non-administrator | covered | `capture_start` checks the `club_admin` grant through the scope contract, not a role name (`commands/pilots.ts:275-302`) |
| Shell cross-club listing (exception 2) | covered | `clubsWithJobState` returns ids and scope only (`data/queries.ts`), `backfill` drops the operator tenant and writes each club in its own scope |
| Isolation inventory | covered | every operator route is `exempt` with a reason and TEST-PR02 proving 403 for club admins and a superadmin |
| New tenant tables in `lib/club-tables.ts` | covered | `pilot_register_pilots` (and later tables) registered with `registerClubDataContributor` in `di.ts` |
| Encryption of personal data | covered | operator note encrypted with the operator tenant's key; operator user e-mail through platform maps |
| Injection | covered | no raw SQL with input; `q` filter applied in memory; list paging capped at 100 |
| Audit of operator changes | covered | every operator command logs in the operator scope with the reason (`pilotLog`) |
| Operator tenant mistaken for a club | covered | no club settings, no club job state, no club role (`services/operator-scope-init.ts`) |
| All other vectors (SSRF, uploads, webhooks, CSP, supply chain) | not applicable | the unit adds no outbound call, file, webhook, header or dependency |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1002` — the club-status route and the reminder dispatches are the only paths where register data reaches club sessions.
- Audit `pilot_register` operator checks for the organization half of the operator scope — one change closes both nits above.
- `om-auto-sec-report-pr pr:1013` — the sign-in interceptor and the operator account creation path on production.

## PR #1004 — docs(decisions): D-049 a coach moves a single session of a series
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Decision plus edit of the implemented parity spec: a coach moves one session of a series (time/place) and the guardians are notified.
- Authorization: coach of that group only (decision text), existing activities features.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 1004` — When implemented, add a cross-group probe: a coach of group A moving a session of group B must get 404/403.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Authorization (design) | checked | the move must stay within the coach's own groups and the club scope; bypass would let any coach reschedule others' sessions - an implementation check |
| Notification (design) | checked | guardians notified of the move; no new personal data |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] When implemented, add a cross-group probe: a coach of group A moving a session of group B must get 404/403.
2. Confirm the move command re-uses the existing occurrence update guard and writes an audit entry.
3. Check undo restores the exact old time and does not double-notify.

## PR #1000 — feat(club_core): pilot club seed, phase 2 — training calendar (#968)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A09 (info). Deep vectors surfaced: none; every new contributor reads and writes in the scope the slug lookup found.
- Recommended next run: `om-auto-sec-report-pr pr:991` — the guards that gate every seed phase live there.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/services/pilot-seed-contributor.ts:242`

- **What:** the calendar step mixes job commands (`activities.occurrences.generate`, `training.outlines.sync_sessions`) with direct ORM writes of series, sessions and attendance, so only part of the seeded data appears in the club's action log.
- **Why:** expected for a staging-only fictional seed; the ledger table `club_core_pilot_seed_items` is the record of what was written.
- **Fix:** none required; mention in `docs/ops/clubs.md` that seeded rows are traced through the ledger, not the audit log.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Writes outside the found scope | covered | activities and training contributors spread `ctx.scope` into every `findOne` and create; job commands get `jobCommandContext(ctx.container, ctx.scope)` |
| Cross-club reads by natural key | covered | adopt lookups (`slotSession`, occurrences) include tenant and organization |
| Job command transaction visibility | covered | the lesson added here documents that the job command sees only committed rows; the ledger adopts by natural key on re-run |
| Environment guard | covered | unchanged from PR #991 (see its fragment) |
| New tables | not applicable | no table added |
| Isolation inventory | not applicable | no route added |
| All other vectors (SSRF, uploads, auth, CSP, supply chain) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:991` — the environment guard and the slug lookup are the controls every phase depends on.
- `om-auto-sec-report-pr pr:1012` — the money and messages phase.
- Audit `activities.occurrences.generate` when called with a job context and an arbitrary `today` — the seed passes the anchor date as input.

## PR #998 — fix(people): neutral invitation link texts and pending account label (#997)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:888` — the behaviour these texts describe lives there.

Catalog-only change (`people/i18n/en.json`, `pl.json`) plus a run log: the invitation-link sheet, the guardian's page and the account state now speak of "this person" instead of "this parent", and "Invited" became "Awaiting activation". The security warning ("anyone with the link can activate the account; a new link replaces this one") is kept in both languages. The neutral wording confirms that personal links are also taken for non-guardian accounts (e.g. staff) by the club administrator, which is in scope of the PR #888 review.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Security warning preserved in both locales | covered | `people.invitationLink.warning` kept in `en` and `pl` |
| Information disclosure on the public page | covered | `page.validBody` names only the club |
| All other vectors | not applicable | texts only; no code, route, schema or configuration changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:888` — the issuing and start flow whose texts changed here.
- Check that the sheet's warning also appears in the coach's phone sheet (`/club/invitations`), not only in the panel.
- `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md` — the spec still speaks of guardians only.

## PR #991 — feat(club_core): pilot club seed command, phase 1 (#968)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 1 minor, 2 nit, 0 info; 0 withheld.
- Top OWASP categories: A04, A09. Deep vectors surfaced: fail-open default of the environment guard when no deployed-host variable is set.
- Recommended next run: `om-auto-sec-report-pr pr:1013` — it gave the direct user write added here its first production caller.

### [Minor] A04 Insecure Design — `packages/app/src/modules/club_core/lib/pilot-seed/environment.ts:14`

- **What:** `seed-pilot` refuses any value of `VEREINO_ENVIRONMENT` or `RAILWAY_ENVIRONMENT_NAME` other than `staging`, but allows the run when neither variable is set.
- **Why:** deployed hosts always set one (the VPS Compose file requires `VEREINO_ENVIRONMENT`), so the guard holds there; a shell on a machine without them that points `DATABASE_URL` at a production database passes it, and only the fresh-club preflight then stands between the seed and a real, newly created club.
- **Fix:** require an explicit positive marker (`VEREINO_ENVIRONMENT=staging`, or a development marker the integration runner sets) instead of treating "unset" as allowed, as the spec's allow-list intent (Q-PL01) suggests.
- **Apply elsewhere:**
  - None found

### [Nit] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/foundation/services/accounts.ts:107`

- **What:** `createInvitedUser` writes the user and its role links directly with the ORM, bypassing `auth.users.create`, so no platform action-log entry records the account.
- **Why:** for the seed's fictional test accounts on staging this is acceptable; the helper is exported through `createAccount` and later gained a production caller (see the PR #1013 fragment).
- **Fix:** add an action-log or structured audit entry inside `createInvitedUser`, so every caller is covered.
- **Apply elsewhere:**
  - `packages/app/src/modules/pilot_register/services/operator-scope-init.ts:162` — same pattern, same risk — the production operator account (reported as minor in PR #1013).

### [Nit] A04 Insecure Design — `packages/app/src/modules/club_core/services/pilot-seed.ts:241`

- **What:** the `finally` block deletes the lease row unconditionally, even when a run outlived its 30-minute lease and a second run has since taken it.
- **Why:** two seed runs could then overlap on one club; the ledger's per-key unique index and adopt-by-natural-key make the effect duplicates refused rather than corrupt data.
- **Fix:** delete the lease only when its stored expiry is the one this run wrote.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Seed outside staging | risk surfaced | minor above; refuses before the profile is read or the app boots when a variable says anything but `staging` (`cli.ts` seed-pilot) |
| Club lookup by slug (shell exception Q-PL03) | covered | `lookupClubForOffboarding`, read-only; deleted clubs refused; every further read and write uses the found `tenantId` + `organizationId` |
| Writes outside the found scope | covered | every contributor spreads `ctx.scope` into reads and creates; commands it calls get `jobCommandContext(container, scope)` |
| Seeding a real club | covered | first run refused `club_not_fresh` when any module table already holds rows (`preflight`) |
| Concurrent runs | covered | advisory lock plus lease row; nit above on release |
| Account creation without an e-mail | covered | `sendInviteEmail: false` is reachable only from code (seed, operator init); no route or command input exposes it (`people/services/person-accounts.ts`) |
| Duplicate e-mail across the tenant | covered | `email_taken` check before the insert |
| Profile file input | covered | size capped before reading, parsed and validated by `parsePilotProfile` |
| Lookup hashes on job-context inserts | covered | `peselHash` and `externalIdHash` now set in `people/commands/persons.ts` |
| New tenant table in `lib/club-tables.ts` | covered | `club_core_pilot_seed_items` added (`club_core/lib/club-tables.ts:13`) |
| Isolation inventory | not applicable | no route added (shell only) |
| All other vectors (SSRF, uploads, webhooks, CSP, supply chain) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1013` — the direct user write now creates the production operator account.
- Audit the shell commands that run against a configured `DATABASE_URL` (`seed-pilot`, offboarding, `foundation encryption-keys`) for a positive environment marker — "unset means developer machine" recurs.
- `om-auto-sec-report-pr pr:1012` — the last seed phase writes charges and messages through shared services.

## PR #992 — docs(specs): record applied defaults in the pilot register spec (#984)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Records default answers (Q-PR01..Q-PR11 except Q-PR09) applied by the owner's rule of 2026-11-26. No code.
- Design intent: operator-only module `pilot_register`, rows in a configured operator tenant, new module is Ask-First (approved by default).
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 992` — See PR #987 and the implementation PRs (#993-#995) for the operator-scope analysis.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Scope exception (design) | checked | two AGENTS.md scope exceptions for `pilot_register` (operator scope from env only, backfill via the DD-M07 key) were approved on #984 and are recorded in the root AGENTS.md |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] See PR #987 and the implementation PRs (#993-#995) for the operator-scope analysis.
2. Re-read the AGENTS.md exception text against the final code in `pilot_register/lib/operator-scope.ts`.
3. Confirm the register tables join `lib/club-tables.ts` (lesson new-tenant-table-joins-the-club-tables-list).

## PR #990 — test(qa): keep TEST-C14 and ISSUE-628 green across club-zone midnight (#989)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none — test-only change.
- Recommended next run: `om-auto-sec-report-pr pr:948` — a new sessionless route whose isolation probe lives in the same inventory.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cross-club isolation oracle weakened | covered | `packages/app/.ai/qa/tests/_fixtures/isolation/probe.ts` only re-derives clock-dependent expectations; the club B → 404 assertion of `ISSUE-628-cross-club-isolation.spec.ts` is unchanged |
| all other vectors | not applicable | test fixtures only; no runtime code |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:948` — its probe in `inventory/club_core.json` is the newest isolation entry of this window.
- Audit `probe.ts` for any expectation that can now pass on a 200 answer — none seen, but the probe is the isolation oracle.
- `om-auto-sec-report-pr pr:1010` — the shard plan that decides where ISSUE-628 runs.

## PR #981 — fix(lifts): guardian view — undeclined names, prefilled place, ask button, no-phone notice (#976)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:926` — the server view the guardian screen renders.

No findings. The change is in the member component `SessionLifts.tsx` and two pure helpers in `lifts/lib/rules.ts` (`defaultPickupPlace`, `wardsCanAsk`); the names and places shown come from `GET /api/lifts/occurrences/{id}`, whose server view already limits a guardian to their own wards' full names and other children as "Anna K.". The prefilled place is the chosen offer's or the session's place, never another family's request place.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Other families' data on the guardian screen | covered | server view unchanged; full names only for the caller's own wards |
| XSS through rendered free text | covered | React text rendering, no raw HTML |
| All other vectors | not applicable | no route, command, schema or dependency changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:926` — the read view and consent gating.
- `om-auto-sec-report-pr pr:988` — notification links into this screen.
- Audit `SessionLifts.tsx` "copy a summary" text for names beyond the spec's Q-LF08 list.

## PR #988 — fix(lifts): link lift notifications to the session page (#980)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01 (covered). Deep vectors surfaced: none (open redirect covered).
- Recommended next run: `om-auto-sec-report-pr pr:988 --deep-scan` — other modules may adopt the new `inAppLink` hook.

### [Info] A01 Broken Access Control — `packages/app/src/modules/foundation/lib/email-templates.ts:63`

- **What:** the foundation dispatch worker now sets an in-app notification's link from the template's `inAppLink`, kept only when it is a same-app path (one leading slash, no scheme, host, whitespace or backslash, at most 500 characters), built from params re-validated by the template's schema (`occurrenceId` is a UUID).
- **Why:** confirms the owner's focus item: a lifts notice links only to the session page (which answers 404 to a caller outside the circle or while lifts are off) or to Today for the lifts-off notice; no open redirect and no data in the link.
- **Fix:** none required.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Open redirect via notification link | covered | `inAppLinkHref` refuses `//host`, `/\`, schemes, whitespace; unit-tested |
| Link to a page the recipient cannot open | covered | target page re-checks the circle and the club switch server-side |
| Personal data in links or notices | covered | the link carries the session id only |
| Malformed stored params | covered | parse failure falls back to the type's default link |
| All other vectors | not applicable | no new route, schema or dependency |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:988 --deep-scan` — check future `inAppLink` users keep params schema-validated.
- `om-auto-sec-report-pr pr:926` — the notice recipients and their audience.
- Audit the e-mail `absoluteLink` helper, which keeps an absolute link a template returns.

## PR #987 — docs(specs): pilot register for the operator (E34-S01, D-048)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- New module `pilot_register`: one row per club (start date at the club administrator's first production sign-in, length, end date, status, tier, note, history) in a configured operator tenant and organization (`VEREINO_OPERATOR_TENANT_ID` / `VEREINO_OPERATOR_ORGANIZATION_ID`).
- Operator routes require `pilot_register.*` held only by an `operator` role, and the route additionally refuses sessions whose tenant is not the operator tenant. Subscribers on `club_core.club.created|deleted` and `auth.login.success` run in one club scope and touch only that club's row.
- The club sees only its own end date and status (`GET /api/pilot_register/club-status`, read of the session's own row).
- Top OWASP categories: A01 Broken access control. Deep vectors surfaced: Club-scoped subscribers write into the operator.
- Recommended next run: `om-auto-sec-report-pr 987` — Run `om-auto-sec-report-pr` on the implementation PRs (#993-#995, #999, #1013): operator-scope helper, club-status route, `backfill`.

### info: Club-scoped subscribers write into the operator scope

- OWASP: A01 Broken access control; status: info

The `auth.login.success` and club lifecycle subscribers run in a club's scope but log in the operator scope. Intent is sound (only the row whose `club_organization_id` is that club). At implementation check that a login in club A cannot set or alter the start date of club B's row and that the register tables are in `club-tables.ts`.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Scope and tenant isolation (design) | checked | operator scope comes from env, never a request; a cross-tenant write-by-subscriber is the main design risk (a club-scoped subscriber writing in the operator scope) |
| Information exposure (design) | checked | register rows hold club name, slug, contact e-mail and active participant counts per club; only the integer count crosses from the club scope |
| Reminders (design) | checked | e-mail to `VEREINO_OPERATOR_EMAIL` with club name, slug, date, count, tier; unset address is skipped |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] Run `om-auto-sec-report-pr` on the implementation PRs (#993-#995, #999, #1013): operator-scope helper, club-status route, `backfill`.
2. Add a cross-club probe: club B administrator reads club A pilot row through `club-status` (must be 404).
3. Confirm `operator-scope.ts` fails closed when the env ids are unset or unknown.

## PR #986 — fix(lifts): refresh the Transport tab after a lifts write on the session page (#978)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:930` — the Transport read this change refreshes.

No findings. Five lines in `SessionLifts.tsx` invalidate the transport query keys after a write; the refetch goes through the same grant-checked route, and a caller without `lifts.transport.view` never runs that query (feature check first).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cache-key scope leakage | covered | client query cache only, per browser session; data re-read from the server |
| All other vectors | not applicable | client-side cache invalidation, a test and a lesson |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:930` — the server side of the Transport tab.
- `om-auto-sec-report-pr pr:975` — the attendance part of the same read.
- Audit react-query keys in the club shell for a missing user or club component across a club switch.

## PR #985 — fix(build): stop a test process whose total memory passes a limit (#977)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none — test tooling only.
- Recommended next run: `om-auto-sec-report-pr pr:971` — the companion time and memory caps.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Resource exhaustion on shared build hosts | covered | the RSS guard (`scripts/test-rss-guard.mjs`) exits the test process above `TEST_RSS_LIMIT_MB`; improves host safety |
| Code loading | covered | `packages/app/scripts/jest-esm-transformer.cjs` transforms repository files only; no dynamic paths from input |
| Information in logs | covered | prints the running test file and name only |
| all other vectors | not applicable | no runtime, route, data or secret change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:971` — the step timeout and process-group kill.
- `om-auto-sec-report-pr pr:835` — the shared runner host these limits protect.
- Audit that `TEST_RSS_LIMIT_MB=0` cannot be set from a PR to disable the guard on shared runners — trusted PRs only, low value.

## PR #975 — fix(lifts): no all-clear while children owe an attendance answer; staff empty-state copy (#974)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:930` — the transport read this fix extends.

No findings. The new `attendanceAnswers` contract of `activities` (`packages/app/src/modules/activities/services/occurrence-facts.ts:182`) reads occurrences, activities and attendance rows within the caller's tenant and organization only, and the transport route still applies the grant check before it; the new `unanswered` list shows children as "Anna K." to the same staff who already see the roster.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant scope of the new contract method | covered | every query spreads the scope |
| Transport tab scoped to the caller's sessions | covered | unchanged `coversSession` before the attendance read |
| Data minimisation in the new list | covered | short names only, no declaration details |
| All other vectors | not applicable | UI copy, tests and a pure helper |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:930` — the transport route and grant logic.
- Audit other consumers of `activities.occurrenceFacts` for scope handling.
- `om-auto-sec-report-pr pr:926` — the circle composition both reads depend on.

## PR #979 — feat(ops): restage a release commit before production, keep CI on main (#967)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 1 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: environment admits any tag matching `v*`.
- Recommended next run: `om-auto-sec-report-pr pr:949` — the host-side attestation check that is the remaining barrier.

### [Minor] A01 Broken Access Control — `docs/ops/github-settings.md:119`

- **What:** The `staging` environment now admits deployments from tag `v*` as well as `main`, it has no reviewer, and no tag ruleset limits who may create `v*` tags (`docs/ops/github-settings.md` lists rulesets for `main` only); the owner-only check in `restage-staging` (`.github/workflows/deploy.yml:250`) protects only the unmodified workflow file, while a tag's workflow is whatever that tag's commit contains.
- **Why:** Any account or token with write access can have an unreviewed commit's workflow run in the `staging` environment, which would give it the staging SSH deploy key and the reusable Tailscale auth key without review.
- **Fix:** Add a tag ruleset that restricts creation of `v*` tags to the owner and the release workflow, and narrow the environment's tag pattern to the release form (for example `v[0-9]*.[0-9]*.[0-9]*`), or give `staging` a required reviewer for tag deployments.
- **Apply elsewhere:**
  - `docs/ops/github-settings.md:125` — same pattern, different context — worth a look: `production` also admits `v*`, but its required reviewer limits the risk.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Environment deployment policy | risk surfaced | `docs/ops/github-settings.md:119` |
| Restage restricted to the owner | covered | `github.triggering_actor` compared with the repository owner; tag form checked; commit must be on `main` |
| Production deploy integrity | covered | production deploys only the digest staging ran, re-checked against GHCR's `sha-<commit>`; `--allow-older` refused on production by the host |
| Untrusted input in `run:` | covered | refs, inputs and outputs pass through `env:`; dispatch inputs are choices or a boolean |
| CI concurrency on `main` | covered | per-commit group on `main` only; no security impact |
| Action pinning | covered | pinned by SHA |
| all other vectors | not applicable | no app or data change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:949` — the attestation check on the host is what stands between a staging credential and code execution.
- `om-auto-sec-report-pr pr:958` — the original environment and secret layout.
- Audit the live GitHub settings (rulesets incl. tag rules, environment policies) against `docs/ops/github-settings.md` — the page is a checklist, not the live state.

## PR #969 — docs(specs): pilot club seed command (club_core seed-pilot)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Spec (and run log, a CI-midnight lesson) for `club_core seed-pilot`: shell-only operator command that seeds fictional history into a fresh club on staging; refused in production, no override.
- Guard order: environment allow-list, profile validation, club lookup via `lookupClubForOffboarding` (the shell-only slug read), lease, fresh-club check. A further caller of that lookup, approved on #968 (Q-PL03).
- Accounts are created invited, no e-mail sent; fictional children, guardians without e-mail or phone.
- Top OWASP categories: A05 Security misconfiguration. Deep vectors surfaced: Seed guard allows a host with.
- Recommended next run: `om-auto-sec-report-pr 969` — Make the boot check or the seed guard require one of the two variables when `NODE_ENV=production` (fail closed).

### info: Seed guard allows a host with neither environment variable set

- OWASP: A05 Security misconfiguration; status: info

`environment.ts:14-20` treats "neither variable set" as a developer machine. `docs/ops/deploy.md:143` calls `VEREINO_ENVIRONMENT` optional, while the VPS compose file requires it (`deploy/vps/compose.yml:54`), so a production host started outside that compose file would pass the guard. Shell-only, operator-run, and no production data is read or overwritten (fresh club required); low impact.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Scope exception (design) | checked | shell-only; every further write is in the found club scope; recorded in root `AGENTS.md` |
| Production safeguard (design) | checked | allow-list in `club_core/lib/pilot-seed/environment.ts:14` - refuses any set variable that is not `staging`; allowed when neither `VEREINO_ENVIRONMENT` nor `RAILWAY_ENVIRONMENT_NAME` is set |
| PII | checked | fictional data from fixed lists; real contact data only if the operator passes it |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] Make the boot check or the seed guard require one of the two variables when `NODE_ENV=production` (fail closed).
2. Add a unit test for "production NODE_ENV with no variable".
3. Keep the "fresh club only" check as the second guard; do not add a force flag.

## PR #982 — docs(decisions): D-048 pilot register for the operator
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Decision record, backlog and brief rows: a free 3 or 6 month pilot, tiers by size, the register kept by the operator. No code.
- Design intent only: operator-side data about clubs (counts, dates, notes).
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 982` — See PR #987 for the module design analysis.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Data minimisation (design) | checked | the register keeps counts and dates, not member lists |
| Scope exception (design) | checked | operator scope is outside every club; approved later on #984 |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] See PR #987 for the module design analysis.
2. Record the retention of register rows and snapshots after a club is deleted (the spec ends the row on `club_core.club.deleted`).
3. Document who holds the operator role.

## PR #973 — feat(ops): count TLS gate refusals in the VPS host check (#972)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:948` — the gate whose refusals are counted.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Log content leaving the host | covered | `collect_tls_limited` in `deploy/vps/bin/vereino-deploy` keeps only lines with the signal name; the check sends an outcome ping, not log lines |
| File modes | covered | the extract is written to a temp file, `chown 1000:1000`, `chmod 0600`, renamed into a 0700 state directory |
| Docker socket exposure | covered | the check container gets no socket; root collects the logs before it starts |
| Personal data in logs | covered | the TLS gate's log line carries no host name (PR #948) |
| all other vectors | not applicable | no route or data change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:948` — the TLS gate itself.
- `om-auto-sec-report-pr pr:957` — the host check's mounts and network.
- Audit `docs/ops/monitoring.md` alert routing for where host-check failures are sent.

## PR #971 — fix(build): cap memory and wall-clock time of test runs (#970)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none — build tooling only.
- Recommended next run: `om-auto-sec-report-pr pr:835` — the shared runner host these caps protect.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Gate bypass through timeouts | covered | a timed-out step fails `yarn verify` (`scripts/verify.mjs`); `0` disables a cap only by explicit variable |
| Process control | covered | kills only the step's own process group |
| Command injection | covered | step commands come from the script's own table, not from input |
| all other vectors | not applicable | no runtime, route, data or secret change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:835` — the self-hosted runners.
- `om-auto-sec-report-pr pr:985` — the RSS guard.
- Audit `yarn guard` for whether a PR changing `VERIFY_STEP_TIMEOUT_MINUTES` or Playwright caps is flagged — low value.

## PR #958 — feat(ops): deploy workflow, host setup and VPS runbook (VPS phase 3, #955)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none above nit; the deploy path is well layered (environment secrets, Tailscale-only SSH, forced command, digest validation, attestation).
- Recommended next run: `om-auto-sec-report-pr pr:949` — the host-side verification this workflow relies on (one minor finding there).

### [Nit] A05 Security Misconfiguration — `docs/ops/vps.md:77`

- **What:** The Tailscale policy gives one tag (`tag:vereino-deployer`) to the CI auth keys of both environments and lets it reach port 22 of the staging and the production host.
- **Why:** A leaked staging auth key reaches the production host's SSH port; the per-environment deploy key and forced command still stop it, so this only removes one layer.
- **Fix:** Use one deployer tag per environment and grant each only its own host.
- **Apply elsewhere:**
  - None found

### [Info] A07 Identification and Authentication Failures — `docs/ops/github-settings.md:140`

- **What:** The hosts pull images and read attestations with a maintainer's classic personal access token scoped `read:packages`, which reads every package of that account, kept root-only in `/etc/vereino/ghcr.token`.
- **Why:** A host compromise exposes read access to all of the account's packages, not only the three Vereino images.
- **Fix:** Use a dedicated machine account with access to the Vereino packages only, and record its rotation date.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| `pull_request_target` / fork-triggered deploy | covered | `deploy.yml` runs on `workflow_run` (checks `head_repository`, `push`, `main`), release tags and `workflow_dispatch` only |
| Secrets exposure | covered | host credentials are environment secrets passed via `env:`; the SSH key and known_hosts go to a 0700 temp dir removed on exit; `persist-credentials: false` |
| Untrusted input in `run:` | covered | refs, digests and inputs pass through `env:` and are validated (`^sha256:[0-9a-f]{64}$`, release-tag regex) |
| SSH hardening | covered | `restrict,command=` forced key, root-owned home, keys only, no forwarding, `AllowGroups`; sudo only for `vereino-deploy --from-ci` |
| Firewall | covered | nftables input policy drop; 80/443 from anywhere, SSH on `tailscale0` only; not applied until the host is on the tailnet |
| Tailscale auth key handling | covered | host key used once and deleted; CI key ephemeral |
| Action pinning | covered | pinned by SHA |
| Production approval | covered | environment `production` with the owner as required reviewer; digest re-checked against GHCR |
| Environment tag policy | covered | see PR #979 (minor) |
| all other vectors | not applicable | no app route or data model change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:949` — attestation verification is the last gate before root-level execution of an image's stack.
- `om-auto-sec-report-pr pr:979` — environment tag policy.
- Audit the live Tailscale policy and GitHub environment settings against `docs/ops/vps.md` and `docs/ops/github-settings.md`.

## PR #960 — chore(deps): update dependency @ai-sdk/openai to v4.0.123
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `@ai-sdk/openai` to 4.0.123 plus a lockfile merge-resolution that also moves `ai` 7.0.142 -> 7.0.181 and `@ai-sdk/gateway` to 4.0.154 (run logs `.ai/runs/2026-11-30-pr-960-*.md`).
- Provider dedupe: one copy of each `@ai-sdk/*` provider package remains.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 960` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | none in the main-tip audit |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #953 — chore(deps): update dependency @ai-sdk/anthropic to v4.0.108
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `@ai-sdk/anthropic` 4.0.81 -> 4.0.108; the ranges `^4.0.1` and `^4.0.44` now resolve to the same 4.0.108 entry.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 953` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | none in the main-tip audit |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #966 — chore(deps): update dependency ai to v7.0.181
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `ai` 7.0.142 -> 7.0.181, `@ai-sdk/gateway` 4.0.115 -> 4.0.154, new `@ai-sdk/provider-utils` 5.0.83 and `@ai-sdk/provider` 4.0.39 entries (lockfile only, via `yarn set resolution`).
- Published 2026-11-23, merged 2026-11-30.
- Runtime LLM SDK: the AI provider path processes prompts and tool calls; a patch bump of the same major.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 966` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | `ai` is absent from the main-tip audit output; no advisory for the new versions |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #965 — chore(deps): update dependency @xyflow/react to v12.12.1
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `@xyflow/react` 12.12.0 -> 12.12.1 and `@xyflow/system` 0.0.83 -> 0.0.84; browser-only graph UI (workflow editor).
- No server-side effect.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 965` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | none in the main-tip audit |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #964 — chore(deps): update dependency @tanstack/react-virtual to v3.14.28
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `@tanstack/react-virtual` 3.14.20 -> 3.14.28, `@tanstack/virtual-core` 3.19.5 -> 3.19.13; client-side list virtualisation only.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 964` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | none in the main-tip audit |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #963 — chore(deps): update dependency @modelcontextprotocol/sdk to v1.32.2
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `@modelcontextprotocol/sdk` 1.32.1 -> 1.32.2; the two ranges (`^1.29.0`, `^1.32.0`) now share one entry.
- The SDK is the MCP server/client used by the `ai_assistant` area; it pulls `cross-spawn` 7.0.6 (see PR #1019 finding, Windows only).
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 963` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | SDK itself not in the main-tip audit; its `cross-spawn` dependency is (Windows batch-file spawn, not reachable on Linux hosts) |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #962 — fix(platform): the runner image starts without downloading Yarn (#961)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none; the change removes a runtime download (supply-chain improvement).
- Recommended next run: `om-auto-sec-report-pr pr:949` — the stack that runs this image.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Runtime download of tooling | covered | Yarn installed at build time; `COREPACK_ENABLE_NETWORK=0` makes a missing Yarn fail instead of fetching (`Dockerfile`) |
| File modes of the Corepack home | covered | `chmod -R a+rX`: readable, not writable, by the non-root `omuser` |
| Container user | covered | `runner` stage still runs as `omuser` |
| all other vectors | not applicable | no app, route or data change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:949` — compose stack and host verification of this image.
- Audit `scripts/image-smoke.sh` for egress assumptions on the self-hosted runners.
- `om-auto-sec-report-pr pr:958` — the image build and attestation job.

## PR #959 — chore(deps): update dependency @ai-sdk/google to v4.0.126
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `@ai-sdk/google` 4.0.97 -> 4.0.126; adds `@ai-sdk/provider-utils` 5.0.83 and `@ai-sdk/provider` 4.0.39 entries.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 959` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | none in the main-tip audit |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #954 — chore(deps): update dependency @ai-sdk/cohere to v4.0.86
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `@ai-sdk/cohere` 4.0.62 -> 4.0.86; adds the same `@ai-sdk/provider*` entries.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 954` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | none in the main-tip audit |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #951 — chore(deps): update dependency @ai-sdk/amazon-bedrock to v5.0.147
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `@ai-sdk/amazon-bedrock` 5.0.117 -> 5.0.147; the merge brought `@ai-sdk/anthropic` 4.0.108, `@ai-sdk/openai` 4.0.123 and the `@ai-sdk/provider*` entries.
- Bedrock pulls the AWS SDK; `@smithy/core` 3.36.0 is flagged "deprecated" in the main-tip audit (custom-logger redaction bug, upgrade to latest) - see PR #1019 finding.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 951` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | the package itself is clean; `@smithy/core` 3.36.0 is deprecated for a logger data-redaction bug (moderate, inconclusive reachability) |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #957 — feat(ops): backups of uploaded files, host check and runbooks on the VPS (#956)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A05, A08. Deep vectors surfaced: none above nit.
- Recommended next run: `om-auto-sec-report-pr pr:949` — the stack these jobs run in.

### [Nit] A05 Security Misconfiguration — `deploy/vps/compose.yml:272`

- **What:** The `host-check` job mounts the whole Docker data root read-only and sits on the `egress` network, although it only needs the disk usage of that file system.
- **Why:** The job runs as the non-root `node` user, so the data root's root-only directories stay closed today; a later change of user or image would expose every volume (database, key store, uploads) to a container with outbound network.
- **Fix:** Mount only what the disk statistic needs (an empty directory on the same file system), or keep the mount and add a check that the job never runs as root.
- **Apply elsewhere:**
  - None found

### [Info] A08 Software and Data Integrity Failures — `scripts/backup-restore.mjs:183`

- **What:** The files restore decrypts an age archive and unpacks it with BusyBox `tar` into the target directory; age gives confidentiality but not proof of who wrote the archive (the recipients file is public).
- **Why:** Someone with write access to the backup bucket could plant an archive; BusyBox `tar` strips leading `/` and `../` prefixes (not tested here), and the restore target must be empty, so the impact is limited to restored content.
- **Fix:** Record the SHA-256 of each archive in a signed or separately stored manifest at backup time and check it before unpacking.
- **Apply elsewhere:**
  - `scripts/backup-restore.mjs:295` — same pattern, different context — worth a look: the database dump is restored the same way.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Backup encryption | covered | `tar` streams straight into age (no plaintext on disk); work dir mode 0700 |
| Backup credentials | covered | `backup.env` root 0600; the backup job has its own read-only database role |
| Attachments mount | covered | read-only in the backup job |
| Container user | covered | backup image runs as `node`; files made readable with `chmod -R a+rX` before `USER` |
| Archive extraction (path traversal) | covered | BusyBox `tar` prefix stripping (not tested here), empty or missing target required |
| Heartbeat / alert payloads | covered | outcome only, no host data or secrets; URL from a root-owned file passed through the environment |
| Host check privileges | risk surfaced | `deploy/vps/compose.yml:272` (nit) |
| all other vectors | not applicable | no app route or data model change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:949` — the stack and host verification these jobs depend on.
- Audit the backup bucket's access policy (write vs. delete vs. read keys, object lock) — not visible from the repository.
- Audit `docs/ops/backups.md` key handling for the age identity (who holds it, where the restore drill reads it).

## PR #950 — chore(deps): pin dependencies
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Compose files only: container images gain `@sha256:` digests (`docker-compose.yml`, `docker-compose.fullapp.yml`, `docker-compose.fullapp.dev.yml`; Postgres, Redis, Meilisearch, LocalStack, OTel collector, OpenCode). The redis digest changed to a newer one.
- Positive for supply chain: tags can no longer be repointed. Ports in `docker-compose.yml` bind to loopback by default (`INFRA_BIND_HOST`, lines 41, 70, 84, 113, 130).
- Top OWASP categories: A05 Security misconfiguration. Deep vectors surfaced: Dev scaffold compose defaults a weak.
- Recommended next run: `om-auto-sec-report-pr 950` — Make the full-app compose refuse to start without `OM_INIT_SUPERADMIN_PASSWORD` (use `${VAR:?}`) or document it as local-only.

### info: Dev scaffold compose defaults a weak superadmin password

- OWASP: A05 Security misconfiguration; status: info

`docker-compose.fullapp.yml:151` (live, unchanged by this PR). Not used by the Vereino deploy; only a risk if someone runs the scaffold on a reachable host without overriding it.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: image pinning | checked | digests are fixed; `localstack/localstack:latest` is now frozen at one digest, so it no longer receives updates until Renovate bumps it |
| Secrets and defaults (same-pattern) | checked | `docker-compose.fullapp.yml:151` defaults `OM_INIT_SUPERADMIN_PASSWORD` to `password` with a comment to override; the platform scaffold file is not used by the VPS deploy (`deploy/vps/compose.yml`); `docker-compose.yml:110` has a dev Meilisearch key default on loopback |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] Make the full-app compose refuse to start without `OM_INIT_SUPERADMIN_PASSWORD` (use `${VAR:?}`) or document it as local-only.
2. Let Renovate keep digests fresh (it already opens digest PRs); confirm the `localstack` digest is not stale.
3. Add a verify step that fails when a compose file uses an image without a digest.

## PR #949 — feat(ops): VPS stack and vereino-deploy, proven in CI by vps-smoke (#945)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 1 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: build-provenance check not bound to the release branch.
- Recommended next run: `om-auto-sec-report-pr pr:958` — the deploy workflow and host setup that feed this deploy script.

### [Minor] A08 Software and Data Integrity Failures — `deploy/vps/bin/vereino-deploy:154`

- **What:** `attested()` verifies the app, Vault and backup images with `gh attestation verify --owner wladku --signer-workflow wladku/Vereino/.github/workflows/deploy.yml` only, which accepts an attestation that `deploy.yml` signed on any ref (a branch dispatch or a tag), not just the `main` build of the `image` job; the extracted `deploy/vps` stack of an accepted image then runs as root on the host.
- **Why:** The attestation is the host's last check that a digest is a reviewed release; as written it does not separate code that went through `main` from code a write-access account (or a leaked automation token) built from an unreviewed ref, so it adds less than the spec's DD-H09 intends.
- **Fix:** Add `--source-ref refs/heads/main` (every release image is built only by the `workflow_run` job on `main`, the restage reuses that image) and `--deny-self-hosted-runners`, or match the full certificate identity including the ref.
- **Apply elsewhere:**
  - `deploy/vps/bin/vereino-deploy:341` — same pattern, same risk — the Vault and backup digests go through the same `attested()`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Image provenance on the host | risk surfaced | `deploy/vps/bin/vereino-deploy:154` |
| Exposed ports | covered | only `caddy` publishes 80/443; `yarn vps-compose:check` enforces it (`scripts/vps-compose-check.mjs`) |
| PostgreSQL, Redis, Vault exposure | covered | on the `internal: true` network only; Redis requires a password read inside the container |
| TLS ask gate secret header | covered | added only by Caddy's loopback-bound internal site; the public site strips the header and answers 404 on the path (`deploy/vps/Caddyfile`) |
| Image pinning | covered | every image pinned by digest or a required digest variable |
| Secrets files | covered | `/etc/vereino/*.env` root 0600, never on a command line or in the compose file |
| Local mail capture / test switches in production | covered | `vereino-boot-env.mjs` refuses `OM_TEST_MODE` and `OM_INTEGRATION_TEST` when `VEREINO_ENVIRONMENT` is set, which the compose file requires for every app service |
| Command injection in `vereino-deploy` | covered | digest validated by a strict regex before any use; config values validated |
| Container user | covered | app image runs as non-root `omuser` |
| Downgrade protection | covered | an older `created` label is refused from CI |
| all other vectors | not applicable | no app route or data model change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:958` — the workflow that produces the attestations and holds the host credentials.
- `om-auto-sec-report-pr pr:979` — the restage path that relaxes the downgrade rule on staging.
- Audit Caddy on-demand TLS behaviour for repeated unknown SNI names (does each handshake reach the ask endpoint and the database) — not checked here.

## PR #948 — feat(club_core): TLS gate tls-ask and the VPS boot rules (#944)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none above nit; the gate fails closed and the secret compare is constant-time.
- Recommended next run: `om-auto-sec-report-pr pr:949` — the Caddy site that adds the secret header.

### [Nit] A04 Insecure Design — `packages/app/src/modules/club_core/api/tls-ask/route.ts:48`

- **What:** The issuance limit reads the hour and day counters, decides, and only then consumes them, in separate limiter calls.
- **Why:** Concurrent asks for different new hosts can each pass the check, so the 10-per-hour and 40-per-week limits can be overshot slightly; Let's Encrypt's own limit stays the hard stop.
- **Fix:** Consume first and refund on refusal, or use one atomic consume per window.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/lib/tls-ask.ts:81`

- **What:** A host approved once is approved again for 8 days without a new club lookup, also after the club is deleted or its slug changes.
- **Why:** Only certificate renewal for a stale name is affected; the app's host routing still decides what is served.
- **Fix:** Re-run the club lookup before answering from the approved-host cache, or document the window.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Sessionless route authentication | covered | `X-Vereino-Tls-Ask` compared with `timingSafeEqual` after a length check; unset secret answers 404 for everything |
| Header injection from clients | covered | the public Caddy site strips the header and answers 404 on the path |
| System-scope lookup (D-024/D-026, Q-H05) | covered | `isKnownHost` validates the slug and returns a boolean only; nothing else leaves the route |
| Input validation | covered | strict host-name regex, 253 chars max, no port |
| Information disclosure | covered | empty bodies, `no-store`; log lines carry no host name |
| Cross-club isolation inventory | covered | route listed in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/club_core.json` |
| Production boot rules | covered | `vereino-boot-env.mjs` refuses `OM_TEST_MODE`, `OM_INTEGRATION_TEST` and disabled rate limits when `VEREINO_ENVIRONMENT` is set |
| Database load from unknown SNI names | inconclusive (next step) | depends on whether Caddy caches refusals |
| Issuance rate limit | risk surfaced | `route.ts:48` (nit) |
| all other vectors | not applicable | no write path, no personal data |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:949` — the Caddyfile that is the other half of the gate.
- Audit Caddy on-demand TLS: whether each unknown-SNI handshake reaches the ask endpoint and the slug lookup, and whether that needs a cache or a limit.
- Audit `lookupClubByPublicSlug` for deleted-club tombstones answering "known".

## PR #947 — feat(platform): enable the translations module so query_index stops logging entity_translations errors (#911)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 1 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: newly enabled platform routes outside the cross-club isolation probes.
- Recommended next run: audit the platform `translations` routes with a cross-club probe — the module adds authenticated write routes that no Vereino isolation test exercises.

### [Minor] A01 Broken Access Control — `packages/app/src/modules.ts:53`

- **What:** Enabling `translations` adds `GET|PUT /api/translations/locales` and `GET|PUT|DELETE /api/translations/{entityType}/{entityId}`; the platform's default features give the club administrator's platform `admin` role `translations.*`, and `route-isolation:check` / `ISSUE-628` cover only Vereino modules, so no test proves a club B id answers like an unknown id on these routes.
- **Why:** The installed handlers do filter by the session's tenant and organization (`node_modules/@open-mercato/core/dist/modules/translations/api/[entityType]/[entityId]/route.js`, `api/context.js`), so this is a regression-guard gap, not a live leak; the write route also accepts any `entityType:entityId` without checking the record exists, giving club admins a free-form store (bounded: 50 locales, 10 000 chars per value).
- **Fix:** Add one cross-club probe for the translations routes (or deny `translations.*` to club roles while no Vereino form uses them).
- **Apply elsewhere:**
  - None found (no other platform module was enabled in this PR).

### [Info] Out of scope (not OWASP) — `packages/app/src/modules/club_core/lib/club-offboarding.ts:83`

- **What:** `entity_translations` (has `tenant_id`) joined `PLATFORM_CLUB_TABLES` as `data` in the same PR, so club export and deletion cover it.
- **Why:** Keeps the erasure path complete (lesson `new-tenant-table-joins-the-club-tables-list`).
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read/write path | covered | translations handlers filter `tenant_id` and `organization_id` from the session scope, never the body |
| Feature gating of new routes | covered | per-method `requireFeatures` plus an in-handler `rbacService` check |
| Cross-club isolation regression test | risk surfaced | `packages/app/src/modules.ts:53` (minor above) |
| Erasure / club delete coverage | covered | `club-offboarding.ts:83` |
| Mass assignment / input bounds | covered | zod record schema with locale, key and value limits |
| Role defaults granting non-admin roles | covered | Vereino roles are `vereino_*`; the platform `employee` defaults reach no Vereino role |
| All other vectors | not applicable | no crypto, SSRF, webhook, money or session change |

**Next steps — go deeper**

- **[recommended]** Audit `/api/translations/*` with a two-club probe — confirms the platform scope filter for club B ids and the 404 shape.
- Audit the 0.10.1 platform `admin` role default features reaching club administrators — enabling platform modules widens what that role holds.
- `om-auto-sec-report-pr pr:887` — the upgrade that made `query_index` read this table.

## PR #946 — build(app): typecheck the app against one copy of the React types (#941)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none — typecheck configuration only.
- Recommended next run: `om-auto-sec-report-pr pr:958` — the highest-impact unit of this batch besides the withheld one.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Typecheck weakened | covered | `packages/app/tsconfig.typecheck.json` maps React types to one copy; strictness flags unchanged |
| Dependencies | covered | no new dependency |
| all other vectors | not applicable | no runtime code |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:958` — deploy workflow and host setup.
- `om-auto-sec-report-pr pr:949` — VPS stack.
- `om-auto-sec-report-pr pr:948` — TLS gate route.

## PR #943 — feat(lifts): per-user rate limit on parent lifts writes (#942)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none (rate-limit key scope and bypass covered).
- Recommended next run: `om-auto-sec-report-pr pr:926` — the write paths this limit protects.

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/services/sessionless-limits.ts:87`

- **What:** the lifts write limit fails open when the limiter store is degraded, as the platform limiter does (stated in `lifts/api/shared.ts:69`).
- **Why:** during a limiter outage a single account could send more than 30 lifts writes a minute; the domain backstops (one active request per child and direction, one open offer per driver and direction) cap the damage.
- **Fix:** none required; fail-closed would block parents during an outage for little gain.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Key scope (tenant, user) | covered | key is `tenantId:userId` from the session, ids only; no IP, no personal data |
| Coverage of every write | covered | all lifts write routes go through `runCommand` or call `limitLiftsWrite` (notice) |
| Test bypass header | covered | `x-om-test-rate-limit` counts only when `OM_TEST_MODE=1` and opt-in mode are set |
| Collision across clubs | covered | tenant id in the key |
| Fail-open on store outage | risk surfaced | info above |
| All other vectors | not applicable | no new data, route or dependency |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:926` — the write commands behind the limit.
- Audit the read routes `GET /api/lifts/my` and `GET /api/lifts/occurrences/{id}` for a read budget — they write audit rows on first phone reveal.
- Audit production `RATE_LIMIT_*` settings so the limiter is not degraded by default.

## PR #937 — docs(specs): Vereino on its own VPS (E33-S01, D-047)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 1 minor, 0 nit, 0 info; 0 withheld.
- Large ops spec: Docker Compose on a cyber_Folks VPS, Caddy 2 with on-demand TLS gated by `GET /api/club_core/tls-ask`, GHCR images deployed by digest, a forced-command SSH deploy user, systemd backup timer with `age` encryption, host check timer.
- TLS gate (DD-H04, DD-H05): secret header `X-Vereino-Tls-Ask` equal to `VEREINO_TLS_ASK_SECRET` (constant-time compare, unset means always 404), served only on Caddy's internal `:8081` site, stripped from client requests and 404 on the public site; at most 10 new hosts per hour and 40 per week. Already an approved system-scope exception in `AGENTS.md`.
- Supply chain: images by digest, GitHub build-provenance attestation verified by `vereino-deploy` (`gh attestation verify` with the signer workflow), a CI-only `deploy` user with `restrict,command=` key.
- Host hardening: SSH keys only, only 80/443 open, secrets in 0600 root files per consumer, Vault unseal shares only in `vault.env`.
- Top OWASP categories: A02 Cryptographic failures / A05 Misconfiguration. Deep vectors surfaced: Vault unseal shares and Vault data.
- Recommended next run: `om-auto-sec-report-pr 937` — Run `om-auto-sec-report-pr` on the VPS implementation PRs (deploy script, `tls-ask` route, workflows) when they land; focus on `vereino-deploy` argument parsing and the Caddyfile header stripping.

### minor: Vault unseal shares and Vault data share one host

- OWASP: A02 Cryptographic failures / A05 Misconfiguration; status: live at main tip

Spec DD-H14: `vault.env` holds the unseal shares on the same VPS as the Vault data volume, and every maintainer is root-equivalent through `sudo`/Docker (BR-H table). Against a host compromise or a stolen disk image the seal adds little. Intent only; the spec records the provider disk encryption as unknown. Next step: decide whether the shares stay in a password manager and Vault is unsealed by hand after reboots, or accept and write that down.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Public routes / TLS gate (design) | checked | `tls-ask` answers only yes/no for a known club host, sessionless, never narrows to a tenant; rate limit caps certificate issuance (ACME abuse) |
| CI/CD and deploy (design) | checked | a compromised workflow can only ask the host to deploy an attested image digest; `SSH_ORIGINAL_COMMAND` is parsed by a script that accepts only known verbs (DD-H11) |
| Secrets (design) | checked | 0600 root files per consumer; Vault unseal shares live on the same host as Vault (see finding) |
| Backups (design) | checked | `age`-encrypted off-site; restore drill required; at-rest disk encryption by the provider unknown (spec risk) |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] Run `om-auto-sec-report-pr` on the VPS implementation PRs (deploy script, `tls-ask` route, workflows) when they land; focus on `vereino-deploy` argument parsing and the Caddyfile header stripping.
2. Decide the Vault unseal-share placement and record it as a decision (D-xxx).
3. Add a test that the public Caddy site answers 404 for `/api/club_core/tls-ask*` and strips `X-Vereino-Tls-Ask` (the spec says `vps-smoke` covers it; confirm).

## PR #940 — fix(dashboard): no Access denied toast for a caller without the club grant (#938)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01 (unchanged server side). Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:940 --deep-scan` — confirm every other dashboard read that may answer 403 by design uses the same helper.

### [Info] A01 Broken Access Control — `packages/ui/src/admin/forbidden-read.ts:17`

- **What:** dashboard widgets and menu badges now resolve a 403 to `null` and render a no-access state instead of letting the platform raise its "Access denied" toast.
- **Why:** client-only change; the routes still refuse the caller server-side, and only `status === 403` is swallowed — every other error still throws.
- **Fix:** none required.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Authorization moved to the client | covered | no route, guard or feature changed; the 403 still comes from the server |
| Error swallowing hides real failures | covered | `nullWhenForbidden` rethrows anything but 403 |
| All other vectors | not applicable | UI, tests, lessons and run logs only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:940 --deep-scan` — sweep the other widgets that read grant-gated routes.
- Audit the platform `x-om-forbidden-redirect` header handling — it decides when the client redirects on a refusal.
- `om-auto-sec-report-pr pr:926` — the larger lifts unit of the same window.

## PR #928 — refactor(people): clear the Open Mercato 0.10.1 advisory findings (#927)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit; the change only sorts passenger names and adjusts tests and a lint message.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope of the lifts views | covered | `lifts/services/views.ts` only sorts names already read in the caller's scope |
| Lint rule protecting CLI exit codes | covered | `eslint.vereino.mjs` keeps the `process.exitCode` restriction, only its message changed |
| All other vectors | not applicable | tests, run logs and a lesson only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:887` — the upgrade these refactors follow.
- Audit `lifts` passenger name exposure (short names to other families) — out of this diff, but the view is shared across families.
- Audit `lookupSelect` person pickers for cross-club search results after the 0.10 summary-row change — the picker UI changed upstream.

## PR #939 — docs(ops): record the Linux clean-clone re-run through superadmin sign-in (#578)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Docs: timings of a clean clone to a signed-in superadmin; `yarn dev:mail` prints the second-factor code. A lesson (cold yarn timing) and CONTRIBUTING edits.
- No credential values, addresses or hostnames in the added text (reviewed the added lines); the run used a local test mailbox.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 939` — No action needed.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Secrets in docs | checked | added lines mention the flow (password then second factor) but contain no secret values |
| Dev tooling | checked | `yarn dev:mail` is a local developer command |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] No action needed.
2. Keep local test e-mail codes out of PR descriptions.
3. Ensure the documented superadmin flow keeps the second factor enabled in staging/production.

## PR #930 — feat(lifts): coach's Transport tab and "Without a lift" counts (#923)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01 (covered). Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:975` — it changed the same transport read and added the attendance list.

### [Info] A01 Broken Access Control — `packages/app/src/modules/lifts/services/transport.ts:28`

- **What:** the Transport tab and the counts are gated by the `lifts.transport.view` feature and then by the caller's grant on the session (`coach` on its group or the session, `coordinator` on its section, `club_admin`); a session outside the grants reads as 404 or is left out of the counts.
- **Why:** confirms the owner's focus item: a coach sees only the transport of their own sessions; the coordinator, who is not in the circle, gets names only — no phone, pickup place, note or message.
- **Fix:** none required.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Coach scope on Transport tab | covered | `coversSession` uses `grantContaining` with `coach` matching `groupId`/`occurrenceId` only |
| Counts endpoint as an oracle over foreign sessions | covered | unknown, foreign and uncovered ids are silently dropped; at most 100 ids |
| Club switch off → 404 | covered | `assertLiftsOn` in both routes; widgets check `liftsEnabled` and run the feature check before reading |
| Free text / phones in staff view | covered | `factsOf` selects no pickup place, note or message; no phone lookup |
| Requests returned to the family | covered | `lib/transport.ts` `listedAsOpen` excludes audience `returned` |
| Cross-club isolation | covered | inventory adds both routes |
| Role catalogue change | covered | `lifts.transport.view` added to `coach`, `coordinator`, `club_admin` only (`packages/core/src/roles.ts`) |
| Injection / SSRF / crypto / supply chain | not applicable | read-only routes over the ORM, no new dependency |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:975` — the follow-up widened the same read with attendance answers.
- Audit how `coach` grants are derived for assistants and substitute coaches — the Transport tab trusts them fully.
- `om-auto-sec-report-pr pr:926` — the circle and write paths this tab summarizes.

## PR #936 — docs(decisions): D-047 own VPS at cyber_Folks instead of Railway
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Decision supersedes D-039 (Railway Pro first); edits to the engineering standards and the brief. The decision text carries the rationale (cost, TLS for wildcard clubs, control).
- Moves operational secrets and backups from a managed platform to a single self-run host: the operator takes over patching, firewall, backups, TLS and key custody.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 936` — See PR #937 for the detailed design findings (Vault unseal placement, deploy key).

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Operational risk (design) | checked | single host, no HA (spec non-goal); restore drilled in the spec; patching is automatic security updates without reboot |
| Supply chain (design) | checked | host pulls only digest-pinned, attested images |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] See PR #937 for the detailed design findings (Vault unseal placement, deploy key).
2. Write a short runbook for a lost-host scenario (restore on a fresh VPS) and drill it before production.
3. Review SSH access (Q-H02) before the first production deploy.

## PR #929 — refactor(people,payments): clear the 0.10.1 upgrade advisory findings (#927)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit; see `om-auto-sec-report-pr pr:887` for the upgrade itself.

### [Info] Out of scope (not OWASP) — `packages/app/src/modules/payments/lib/checkout-rules.ts:87`

- **What:** The checkout now also sends the gateway the exact decimal amount (`amountExact`) built from integer grosz, refusing fractions and negatives.
- **Why:** Removes a float rounding path from the money sent to the payment provider.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Money never in binary floating point | covered | `checkout-rules.ts:87` (exact string; the float stays only because the platform still requires it) |
| CLI exit-code fail-closed behavior | covered | commands still throw on usage errors and refusals |
| Search presenter data exposure | covered | `people/search.ts` drops only the badge; the anonymized name rule is unchanged |
| All other vectors | not applicable | comments, i18n keys and a type change only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:887` — the platform upgrade whose advisories this PR cleared.
- Audit the payments checkout for the gateway's use of `amountExact` versus `amount` — confirms the provider charges the exact value.
- Audit `payments` refund paths for the same float conversion (`toGatewayAmount`) — the refund side still uses the float helper.

## PR #926 — feat(lifts): parent lifts phase 1 — offers, requests, acceptance, consent, club switch (#922)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A09, A08 (both low). Deep vectors surfaced: none above nit; access control, tenant scope, consent gating, phone disclosure and TOCTOU on seats all checked and covered.
- Recommended next run: `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md` — the remaining privacy exposure (a home address typed as a pickup place, visible to the whole circle) is a design-level accepted risk worth an owner re-read.

### [Nit] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/lifts/services/phone-reveals.ts:18`

- **What:** the first-reveal audit entry is written check-then-act (a read of `action_logs`, then a command), so two concurrent reads of the same lift by the same viewer can each log a reveal.
- **Why:** only duplicate audit rows (never a missing one), so the REQ-LF06 trail stays complete; noise, not a gap.
- **Fix:** accept duplicates explicitly in the comment, or key the entry so a second insert is a no-op.
- **Apply elsewhere:**
  - None found

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/lifts/subscribers/session-moved.ts:34`

- **What:** the four lifts subscribers (`session-moved`, `session-cancelled`, `consent-withdrawn`, `lifts-disabled`) fall back to the event payload's tenant and organization when the subscriber context carries none.
- **Why:** the events are emitted only by server code, so no client controls the payload; this is the established repo pattern (also in `facilities` and `payments` subscribers), recorded for completeness against the "never trust payload scope" rule.
- **Fix:** none required; a repo-wide decision could prefer the context scope only and drop the payload fallback.
- **Apply elsewhere:**
  - `packages/app/src/modules/facilities/subscribers/supersede-requests.ts` — same pattern, different context — worth a look
  - `packages/app/src/modules/payments/subscribers/gateway-captured.ts` — same pattern, different context — worth a look

### [Info] A04 Insecure Design — `packages/app/src/modules/lifts/services/views.ts:347`

- **What:** an open circle request shows its pickup place and message to every consenting circle member and the session staff.
- **Why:** a guardian may type a home address despite the sheet's warning; the spec lists this as an accepted risk (circle-only, encrypted at rest, deleted after 30 days).
- **Fix:** none in code; keep the warning and retention, revisit only if the owner wants a narrower audience.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side auth on every new route | covered | all 17 lifts routes of this PR declare `requireAuth` + `requireFeatures`; `impact` needs `club_core.manage` |
| IDOR on offers/requests (record-level actor) | covered | `commands/requests.ts` `mayAct` per action: driver of the addressed/agreed offer, requester or consenting guardian of a passenger; others read as 404 |
| Guardian acting for another family's child | covered | `lib/circle.ts` `passengersAllowed` limits passengers to the caller's wards on the roster (or self as adult participant) |
| Proposal by the family side / with another driver's offer | covered | `proposeCommand` refuses the family side and any offer not the caller's own |
| Tenant/org scope on every read and write | covered | every query spreads the trusted scope; raw SQL in `data/queries.ts` and erasure binds tenant and organization |
| Cross-club ids answer 404 | covered | isolation inventory lists all 19 lifts routes with probes |
| Club switch off → 404 | covered | `assertLiftsOn` in every member read route and in `prepareWrite` of every command; spot widgets read the switch before any call |
| Consent gating | covered | non-consenting eligible callers get an empty view; writes refuse with `lifts_consent_required` |
| Phone disclosure | covered | phones only in `myLifts` for the two sides of an agreed lift; never to a teen, never in transport, notices or audit |
| Minor (teen) writes | covered | `assertWriter` refuses minors; teen reads only their own agreed lift without phones |
| TOCTOU on seats / double booking | covered | request and offer rows locked `FOR UPDATE`; check constraint and partial unique index as backstop |
| Mass assignment | covered | all command schemas `.strict()`; route `id` overrides the body |
| Encryption at rest of free text | covered | `encryption.ts` covers pickup place, note, message |
| Notification content | covered | params carry session id, name, time and direction only |
| Erasure / export / club delete lists | covered | departure and export contributors registered; all four tables in `lib/club-tables.ts` |
| System commands reachable by members | covered | maintenance commands require a `system_job` grant |
| Audit of phone reveals | risk surfaced | nit above (duplicates only) |
| Injection / SSRF / upload / crypto / supply chain | not applicable | no raw input reaches SQL text, no outbound fetch, no files, no new dependency |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md` — re-read the accepted pickup-place risk and the teen view against the owner's privacy expectations.
- Audit `people.personDirectory.phonesOf` and the `joinLifts` consent write path — the lifts module trusts both for phone disclosure and circle membership.
- Audit repo-wide subscribers for the payload-scope fallback — one decision instead of per-module copies.

## PR #925 — test(backup): drill restores the Vault snapshot and decrypts a club's data (#924)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none beyond operator-error handling.
- Recommended next run: `om-auto-sec-report-pr pr:916` — the key store this drill exercises.

### [Info] A05 Security Misconfiguration — `scripts/backup-restore.mjs:198`

- **What:** `--vault-target` sends a decrypted Raft snapshot to `snapshot-force` on any address it is given. Only the docs say it must be a scratch Vault, never a live one.
- **Why:** an operator mistake with a root-capable token would replace a live key store with a 30-day-old one. The script itself does not allow this to happen by accident without that token.
- **Fix:** refuse a target that answers as an initialised Vault with keys, or ask for an explicit `--i-know-this-is-scratch` flag.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Token handling | covered | from the environment only (`BACKUP_RESTORE_VAULT_TOKEN`), never an argument. Only the status is reported |
| CI workflow privileges | covered | `pull_request` trigger, `contents: read`, no secrets, pinned actions (`.github/workflows/backup-drill.yml`) |
| Container file modes | covered | `chmod -R a+rX` before `USER node`, explicit modes for Vault config copies |
| Snapshot confidentiality | covered | age-encrypted. The Raft snapshot is also sealed by the barrier key |
| All other vectors | not applicable | test and ops tooling only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:916` — the key store and deletion logic this drill depends on.
- Add a live-target guard to `backup-restore.mjs --vault-target`.
- Check that one age key pair protecting both dumps and Vault snapshots is listed as a single point of compromise in `docs/compliance/key-inventory.md`.

## PR #916 — feat(foundation): per-club keys in Vault, fail-closed writes, key deletion (#740 phases 2-3)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A02, A04. Deep vectors surfaced: the write guard covers unit-of-work flushes only; crypto-shredding limited by DEK cache, snapshots and the imported first-club key (all accepted in the spec).
- Recommended next run: before the `vault` cutover, audit the raw and native writes to encrypted columns.

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/services/encryption-guard.ts:14`

- **What:** the fail-closed guard runs on unit-of-work create and update only. `nativeInsert`/`nativeUpdate`, upserts, raw SQL, custom-field values and query-index documents are not guarded. The gap is documented and filed upstream (DD-K07).
- **Why:** in `vault` mode during a KMS fault, a native write of an encrypted column would store plaintext.
- **Fix:** keep encrypted columns out of native writes (a lint or a review-checklist line), and track the upstream fix.
- **Apply elsewhere:**
  - `packages/app/src/modules/people/services/erasure.ts:185` — same pattern, different context — worth a look (writes empty values only)
  - `packages/app/src/modules/enrolment/commands/applications.ts:425` — same pattern, different context — worth a look (the column is not in the encryption map today)

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/services/encryption-guard.ts:64`

- **What:** the guard returns without checking when `tenantEncryptionService` is not registered in the container.
- **Why:** a container built without the service (a custom script or a future platform change) would skip the guard without any sign.
- **Fix:** in `vault` mode, treat a missing service as a refusal or a logged error, not a pass.
- **Apply elsewhere:**
  - None found

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/foundation/services/key-store.ts:181`

- **What:** key deletion removes every version in Vault, but the data stays readable in these cases: for up to 15 minutes through the platform's per-process DEK cache; for 30 days in the Raft snapshots of the backup (DD-K10); and with no end date for the first club, whose imported key can still be derived from the fallback secret (A-K02, DD-K08).
- **Why:** all three are accepted in the spec and documented in `docs/ops/key-store.md` and `docs/ops/clubs.md`. Erasure statements to clubs must match them.
- **Fix:** none in code. Keep the statements in the processing records aligned. Re-key the first club once the platform supports it.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Plaintext write during a KMS fault | covered (UoW) | `encryption-guard.ts:56-84`. Native writes are an info finding |
| Guard ordering against the encryption subscriber | covered | installed on first flush, after the platform subscriber (`encryption-guard.ts:94-101`) |
| Decrypted action-log aliases re-sealed wrongly | covered | `registerEncryptionAliasCleanup` (`encryption-guard.ts:115-125`) |
| Key deletion fail-closed | covered | checked before step 1: token, health and `delete` capability (`key-store.ts:156-172`). Read back after deleting (`:192`) |
| App token least privilege | covered | app policy has no delete. `VAULT_ADMIN_TOKEN` only on a shell run (`.env.example`) |
| Import overwrite | covered | check-and-set 0 plus read back. A conflict stops the run (`encryption-keys.ts:150-178`) |
| Vault path injection through the tenant id | covered | `isTenantId` UUID check before building paths (`lib/key-store.ts:41-46`) |
| Tenant listing shell-only | covered | `listKeyStoreTenants` is only called from `services/encryption-keys.ts`, only reached from `foundation/cli.ts` |
| SQL injection in `encryptedColumnValues` | covered | table and columns from ORM metadata, quoted. The tenant is bound (`data/queries.ts:641-650`) |
| Secrets in logs or errors | covered | errors carry the path and status only. Fingerprints, never keys |
| TLS to Vault | not applicable | internal network address set by the operator |
| All other vectors | not applicable | no request surface added |

**Next steps — go deeper**

- **[recommended]** Before the `vault` cutover, audit every `nativeInsert`/`nativeUpdate`/upsert/raw write against the encryption maps of all modules, because the guard does not see them.
- `om-auto-sec-report-pr pr:925` — the backup drill that restores these keys.
- Audit the offboarding path for a club job that starts again after deletion and creates an orphan key (named in `docs/ops/key-store.md`).

## PR #920 — docs(specs): parent lifts to sessions (E32-S01, D-046)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 1 minor, 0 nit, 0 info; 0 withheld.
- New module `lifts` (switched on per club by the club administrator, default off): guardians offer seats and request lifts for sessions; visibility is a circle of consenting guardians, adult participants and staff of the session's group.
- Consent model: new self consent `joinLifts`; without it a person neither sees lifts nor is seen. Phone numbers appear only for the two sides of an agreed lift through a `people.personDirectory.phonesOf` read; pickup place is free text and "never a home address" (stated, not validated); the Transport tab for staff shows no phones.
- Mockups under `.ai/specs/assets/` (HTML + PNG).
- Top OWASP categories: A04 Insecure design / A03 Injection. Deep vectors surfaced: Free-text pickup place and message are.
- Recommended next run: `om-auto-sec-report-pr 920` — When the `lifts` module is built, run `om-auto-sec-report-pr` on it: circle computation, phone read authorisation, consent withdrawal (`self_consent_withdrawn`) clean-up.

### minor: Free-text pickup place and message are shown to a circle of other parents (intent)

- OWASP: A04 Insecure design / A03 Injection; status: live at main tip

REQ-LF04 and the pickup place field (1-80 chars, "never a home address", not validated) put free text, which can name a child's home, in front of other families. Intent only. At implementation: render as text only, length caps server-side, include in `people.dataExport` and departure erasure contributors (spec says so), and consider a warning plus report/hide action.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Privacy / consent (design) | checked | children's names and "who is called up" are shown to other guardians; consent gating (`joinLifts`) and the circle are computed per request (no stored circle) |
| Scope and tenant isolation (design) | checked | 404 outside scope, 403 without feature, per-club switch checked first |
| Free text (design) | checked | pickup place and 200 char message are user text: stored XSS or home-address disclosure are the risks; the spec states "never a home address" without validation |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] When the `lifts` module is built, run `om-auto-sec-report-pr` on it: circle computation, phone read authorisation, consent withdrawal (`self_consent_withdrawn`) clean-up.
2. Add isolation inventory entries for every `lifts` route (club B ids answer 404).
3. Check `lifts` tables are in `lib/club-tables.ts` and in departure/export contributors.

## PR #917 — docs(decisions): D-046 parent lifts to sessions, switched on by the club administrator
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Decision record, backlog and brief rows; the club administrator switches the feature on, per-guardian consent required. No code.
- Design intent as in PR #920 (privacy of children, consent).
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 917` — See PR #920 for the module design analysis.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Privacy / consent (design) | checked | opt-in per club and per guardian; the decision records the data-minimisation concern raised in brief row A09 |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] See PR #920 for the module design analysis.
2. Keep the lawyer item (Q-J09) in the single consultation before production use.
3. Re-check data minimisation when "call-ups" narrow the circle.

## PR #914 — fix(setup): a clean clone signs in — local e-mail capture and yarn dev:mail (#912)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 1 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: a test switch is now on by default in the example environment file.
- Recommended next run: `om-auto-sec-report-pr pr:948` — the boot rules that keep this switch off on deployed hosts.

### [Minor] A05 Security Misconfiguration — `packages/app/.env.example:108`

- **What:** `OM_TEST_MODE=1` is now uncommented in `.env.example`, which captures every e-mail (sign-in codes included) to a file instead of sending it; the boot check refuses it only when `RAILWAY_ENVIRONMENT_NAME` or `VEREINO_ENVIRONMENT` is set (`packages/app/scripts/vereino-boot-env.mjs:113`).
- **Why:** Any other deployment that starts from the example file (another host, a self-hosted copy of the image) silently keeps second-factor codes and invitation e-mails on disk and never delivers them.
- **Fix:** Have `yarn setup` write `OM_TEST_MODE=1` into the local `.env` it creates and keep it commented in the example, or also refuse it when `NODE_ENV=production` outside the integration runner.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Test switch in production | risk surfaced | `.env.example:108` (minor); covered on Railway and the VPS by the boot check |
| Capture file location | covered | `yarn setup` points it into the git-ignored `.mercato/` directory instead of the shared temp dir |
| Secrets in logs | covered | the warmup never reads or prints the code; `yarn dev:mail` reads a local file only |
| Image contents | covered | `.dockerignore` excludes `.env*` except the example; the app does not load the example at runtime |
| all other vectors | not applicable | local tooling only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:948` — the deployed-host boot rules.
- Audit every place that reads `OM_TEST_MODE` in `packages/app/src` for behaviour beyond e-mail capture.
- Audit `docs/ops/deploy.md` variable list against `.env.example` for other dev defaults.

## PR #903 — docs(security): record that Open Mercato 0.10.1 closes the sanitize-html advisories (#741)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Run log and a lesson (rerun of a superseded CI run cancels the current one): records that the platform 0.10.1 upgrade removed the 2.17.5 `sanitize-html` copy; the earlier `resolutions` override approach was superseded.
- At the main tip `yarn.lock` holds a single `sanitize-html` 2.18.1 entry; `sanitize-html` does not appear in the audit.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 903` — No action needed.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Known advisories | checked | `sanitize-html` four medium XSS advisories (fixed in 2.18.0) no longer present at the main tip: single version 2.18.1 |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] No action needed.
2. Confirm the `resolutions` entry for `sanitize-html` is removed when the platform pin is lifted (CONTRIBUTING.md table).
3. Keep the guard-approved owner step for resolutions changes; never bypass `yarn guard`.

## PR #913 — docs(lessons): query_index reads entity_translations on every build from Open Mercato 0.10.1 (#911)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- A lesson and run log about 1,231 integration-test errors `relation "entity_translations" does not exist` after the 0.10.1 upgrade: the platform indexer reads that table unconditionally; the translations module is not enabled in this app.
- Security relevance: none directly; noise in error logs can hide real errors.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 913` — No action needed.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Operational / logging | checked | the lesson recommends no security-relevant change; a missing table costs a savepoint rollback per build |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] No action needed.
2. Track the upstream fix; consider enabling the translations module only if translations are needed.
3. Filter this known error in log alerts so real errors stay visible.

## PR #887 — chore(deps): upgrade Open Mercato from 0.9.0 to 0.10.1 (#498)
<!-- sec-unit-status: partial — 106 files; app runtime, headers, dispatcher, compose, Docker and lockfile pins reviewed; dev-only scripts (`packages/app/scripts/dev-*.mjs`, `setup.mjs`, `infra.mjs`) skimmed by name only -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Top OWASP categories: A05, A01, A06. Deep vectors surfaced: none live; the upgrade hardens CSP, the API dispatcher and compose defaults.
- Recommended next run: audit the 0.10.1 platform default role features that reach the club administrator's platform `admin` role — the one upgrade effect this review could not fully diff.

### [Nit] A05 Security Misconfiguration — `docker-compose.fullapp.yml:151`

- **What:** The full-app compose file still defaults `OM_INIT_SUPERADMIN_PASSWORD` to a placeholder; the PR adds a comment that production init rejects placeholders.
- **Why:** The file is not the Vereino deploy path (`docs/ops/deploy.md` uses Railway/VPS), and the platform now refuses a placeholder in production, so this only matters for a copied setup.
- **Fix:** Drop the default so an unset variable fails visibly.
- **Apply elsewhere:**
  - None found

### [Info] A05 Security Misconfiguration — `packages/app/src/proxy.ts:37`

- **What:** Pages now get the platform CSP with a per-request nonce (no `'unsafe-inline'` script, `script-src-attr 'none'`, no `https:` wildcard in `connect-src`); the dev-only loopback framing is decided by the Next.js build phase and inlined as `''` for production builds, so a runtime variable cannot relax it.
- **Why:** Raises XSS resistance; `ENG-TEST-11` asserts the directives.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/app/api/[...slug]/route.ts`

- **What:** The app's dispatcher copy now checks features before the tenant-candidate check, bounds the body peek (64 KiB) and fails closed on an unreadable body only for routes that set `honorsBodyTenantId`; it also runs a route's optional `beforeAuth` hook before authentication.
- **Why:** Vereino routes never read `tenantId` from the body (AGENTS.md scope rule) and no Vereino route exports `beforeAuth` (grep over `src/modules`), so the narrower check changes nothing for them.
- **Fix:** Keep the "no body `tenantId`" rule; any future `beforeAuth` export needs its own review since it runs unauthenticated.
- **Apply elsewhere:**
  - None found

### [Info] A06 Vulnerable and Outdated Components — `package.json:79`

- **What:** The root `resolutions` for `happy-dom` and `re2js` were dropped; the lockfile still resolves `happy-dom` 21.0.4 and the platform now pins `re2js` 2.8.7, the version that fixed the advisory the old pin addressed.
- **Why:** No regression to a known-vulnerable version; compose images are now pinned by digest and infra ports bind to loopback by default.
- **Fix:** None needed; keep `CONTRIBUTING.md`'s resolutions table in sync.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| CSP without `unsafe-inline`/`unsafe-eval` | covered | `src/proxy.ts:37`, `next.config.ts` (`contentSecurityPolicyFor`) |
| Clickjacking / frame-ancestors | covered | dev-server phase only drops `X-Frame-Options`; production keeps `SAMEORIGIN` |
| Cross-site API mutation guard | covered | `crossSiteApiVerdict` still runs first for every `/api` request |
| Tenant candidate checks in the dispatcher | covered | reordered after features, bounded body peek |
| Pre-auth route hooks (`beforeAuth`) | covered | no Vereino route exports one |
| Default secrets in compose | covered | tenant encryption fallback key default removed, preflight refuses weak or published keys; superadmin password placeholder remains (nit) |
| Infra port exposure | covered | Postgres, Redis, Meilisearch, LocalStack, OpenCode bind `127.0.0.1` by default |
| Supply chain (image digests, lockfile pins) | covered | images pinned by `sha256`; dropped resolutions verified against the lockfile |
| Route metadata / auth defaults changed upstream | inconclusive (next step) | only the app's dispatcher copy was diffed, not the platform auth internals |
| Platform `admin` role default features 0.9 → 0.10.1 | inconclusive (next step) | club administrators hold the platform `admin` role (`club_core/services/club-onboarding.ts:33`) |
| Dev-only scripts (`dev-*.mjs`, MCP launcher) | inconclusive (next step) | not shipped in the production image path; skimmed only |
| All other vectors | not applicable | no Vereino entity, money or webhook change |

**Next steps — go deeper**

- **[recommended]** Audit the platform `defaultRoleFeatures` delta between 0.9.0 and 0.10.1 for every enabled module — `sync-role-acls` grants it to the club administrator's platform `admin` role on deploy.
- Audit `@open-mercato/core` 0.10.1 auth and route-metadata defaults (`requireAuth` absent, API keys, session refresh) — the dispatcher diff alone does not show upstream behavior changes.
- `om-auto-sec-report-pr pr:887 --deep-scan` — cover the dev launcher and MCP scripts (`dev-mcp.mjs`, `dev-session-guard.mjs`) that handle API keys locally.
- `om-auto-sec-report-pr pr:947` — the platform module this upgrade made necessary.

## PR #910 — docs(ops): Railway service settings now that Railway ignores railway.toml
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none — documentation and comments only.
- Recommended next run: `om-auto-sec-report-pr pr:948` — the boot rules that apply on Railway and the VPS.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Production configuration drift (config no longer as code) | covered | `docs/ops/deploy.md` now lists the service settings to set by hand; the boot check still refuses test switches on Railway at runtime |
| Secrets in docs | covered | no values, names only |
| all other vectors | not applicable | no code |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:948` — runtime enforcement of the production variables.
- Audit the live Railway service settings against `docs/ops/deploy.md` — now that they are not in the repository, drift is invisible to review.
- `om-auto-sec-report-pr pr:957` — backups on the VPS that replace Railway's.

## PR #901 — fix(activities): an undo of a picture's marks that drops a person needs a new confirmation (#899)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:897` — the picture commands this fix hardens.

No findings. The fix closes a consent-bypass path: an undo that drops a currently marked person no longer restores the earlier confirmation (`packages/app/src/modules/activities/lib/public-pictures.ts` `undoKeepsConfirmation`, used at `commands/club-event-pictures.ts:296`), so an unconfirmed picture stays non-public until a manager confirms again.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Undo restoring a stale confirmation | covered | `commands/club-event-pictures.ts:294-299` re-checks club persons and confirmation |
| Undo authorization | covered | replay authorized like the write (event managers) |
| All other vectors | not applicable | pure rule + one command line; no new route or storage |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:897` — remaining picture commands.
- Audit every undo handler in `activities/commands/club-event-*.ts` against lesson `undo-rechecks-execute-invariants`.
- `om-auto-sec-report-pr pr:900` — the related upload undo.

## PR #900 — fix(activities): undoing a picture upload deletes it and releases its bytes (#898)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none new (the report-only release failure is recorded under PR #897).
- Recommended next run: `om-auto-sec-report-pr pr:897 --deep-scan` — release failure handling.

No findings. The undo of a picture `add` deletes the row and marks in the replay transaction and releases the bytes only when it commits (`packages/app/src/modules/activities/commands/club-event-files.ts:391-401`); a redo or second undo answers 409 through `assertPictureNotErased`. Authorization of the replay is unchanged (`authorizeFileReplay`, event managers).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Bytes released on rollback | covered | `onTransactionLifetimeComplete` only on `committed` |
| Redo resurrecting a picture | covered | `assertPictureNotErased` 409 |
| Replay authorization | covered | `authorizeFileReplay` → `authorizeScoped` mode `replay` |
| Release failure | risk surfaced | see PR #897 minor (`services/club-event-pictures.ts:299`) |
| All other vectors | not applicable | no new route or input |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:897 --deep-scan` — the shared release path.
- Audit `activities` poster/logo undo paths for bytes that are kept on soft delete by design (R25 vs posters).
- `om-auto-sec-report-pr pr:901` — sibling undo fix.

## PR #909 — fix(qa): wait for the media-query re-render before the reflow check (#908)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none — test-only change.
- Recommended next run: `om-auto-sec-report-pr pr:990` — the other test-only change, which touches the isolation oracle.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Accessibility / test oracle weakened | covered | `packages/app/.ai/qa/tests/_fixtures/axe.ts` adds a wait; assertions unchanged |
| all other vectors | not applicable | test fixtures only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:990` — isolation probe changes in the same window.
- `om-auto-sec-report-pr pr:1010` — shard plan for these tests.
- None further for this unit.

## PR #907 — feat(club_core): maskable icon, theme colour and navigation preload for the installed app (#906)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none beyond the sessionless lookup already noted on #882.
- Recommended next run: audit rate limiting of sessionless club-host reads — the theme colour now adds a slug lookup to every page render on a club address.

### [Info] A01 Broken Access Control — `packages/app/public/sw.js:39`

- **What:** Navigation preload answers a navigation with the browser's preloaded network response, used once and never stored.
- **Why:** Confirms the preload does not introduce a cache of authenticated pages shared between users on one device.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/services/request-club.ts:141`

- **What:** `requestThemeColor` runs the approved public slug lookup in the root layout for every page on a club address, failing closed to Vereino's colour, and reveals only the colour of a club that publishes its page.
- **Why:** No data leak; it adds one indexed lookup per anonymous page render (same class as the minor on #882).
- **Fix:** Share a short-lived per-slug cache with `requestClub` when the rate-limit audit runs.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Navigation preload caching authenticated responses | covered | `public/sw.js:39` — preload response used once, never put in a cache |
| Theme colour of unpublished club | covered | `clubFrame` answers only for a published club; any failure gives Vereino's colour |
| Icon variant parameter parsing | covered | `webAppIconRequest` accepts only fixed sizes and `maskable-<size>`; anything else is 404 |
| Rate limiting of sessionless reads | inconclusive (next step) | see the minor on #882 |
| All other vectors | not applicable | no write path, auth or money change |

**Next steps — go deeper**

- **[recommended]** Audit rate limiting of the sessionless club-host reads (manifest, icon, theme colour) — they share one unbounded lookup.
- `om-auto-sec-report-pr pr:882` — the base of the installable app.
- Audit the service worker's update path (`/sw.js` with `Cache-Control: no-cache`, `skipWaiting`) — a compromised deploy would reach every installed device at once.

## PR #905 — feat(enrolment): trial session for an applicant (#801, phase 4)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A01 (nit), A04 (info). Deep vectors surfaced: payload-scope fallback in a persistent subscriber.
- Recommended next run: audit of the `ctx.tenantId ?? payload.tenantId` subscriber pattern across `enrolment` (see next steps).

The new staff surfaces are well scoped: `GET /api/enrolment/trials` and `PUT /api/enrolment/trials/{applicationId}` resolve the session in the session's tenant and organization, check the coach/assigned-coach/administrator grant with `assertInScope` and answer 404 otherwise (`enrolment/services/trials.ts:56-65`); participant names, ages and the guardian's phone are decrypted only inside `auditedRead`, which commits the read log (`enrolment_trial_read_logs`, listed in `lib/club-tables.ts`) first. Proposing a trial checks the decider's section (`authorizeDecision`), that the group is a live target of the application's own section and that the session belongs to that group and lies ahead (`commands/trials.ts:88-106`), with optimistic locking. The public status page adds only the proposed session's time and place for the token holder's own application.

### [Nit] A01 Broken Access Control — `packages/app/src/modules/enrolment/subscribers/trial-session-cancelled.ts:26`

- **What:** the persistent subscriber falls back to the tenant and organization in the event payload when the delivery context carries none (`ctx.tenantId ?? parsed.data.tenantId`).
- **Why:** the payload comes from the app's own `activities.occurrence.cancelled` emitter, so it is not attacker-controlled today, but AGENTS.md says never to trust payload scope; a future emitter without context would silently decide the job's club.
- **Fix:** fail closed (log and return) when the delivery context has no scope, or assert payload and context agree.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/subscribers/place-freed-on-membership-deleted.ts:26` — same pattern, different context — worth a look — added by #891.
  - `packages/app/src/modules/enrolment/subscribers/place-freed-on-membership-updated.ts:26` — same pattern, different context — worth a look — added by #891.
  - `packages/app/src/modules/enrolment/subscribers/rollover-closed-groups.ts:28` — same pattern, different context — worth a look — added by #891.

### [Info] A04 Insecure Design — `packages/app/src/modules/enrolment/commands/trials.ts:126`

- **What:** the applicant e-mail's dispatch key includes the proposal time (`trial_proposed:<occurrence>:<ms>`), so propose → withdraw → propose sends a fresh mail every time.
- **Why:** a decider (authenticated, audited) could flood one applicant's inbox; the per-transition key is a deliberate choice recorded in the lesson `dispatch-idempotency-key-per-transition`.
- **Fix:** accept, or add a per-application daily cap on applicant mails.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Record-level authorization on trial reads and marks | covered | `assertInScope` with coach/assigned coach/admin; 404 otherwise |
| Cross-club isolation | covered | scope from the session; inventory probes for all four new routes |
| Personal data minimisation and read audit | covered | `auditedRead` before decryption; card shows name, age, phone only |
| Mass assignment | covered | zod schemas (`occurrenceId`, `groupId`, `updatedAt`; `outcome`) |
| Concurrency / TOCTOU | covered | `updatedAt` lock; one trial at a time (Q-J07) re-checked in the transaction |
| Background job scope | risk surfaced | payload-scope fallback (nit above) |
| Public status page exposure | covered | only the applicant's own session time and place, behind the status token |
| Club data deletion | covered | `enrolment_trial_read_logs` in `lib/club-tables.ts` |
| Notification abuse | inconclusive (next step) | per-transition mail key; no cap (info above) |
| All other vectors (SSRF, uploads, money, webhooks) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** Audit every persistent subscriber in `packages/app/src/modules/*/subscribers` for the `ctx.tenantId ?? payload.tenantId` fallback — decide once whether missing delivery scope must fail closed.
- `om-auto-sec-report-pr pr:830` — the public status-token routes this PR extends (token lifetime, cut on accept, rate limits).
- Audit applicant mail volume controls in `foundation/services/dispatch.ts` (per-recipient caps).

## PR #904 — fix(ops): the mail DNS check and runbook follow Resend's CNAME records
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none — an operator CLI that reads DNS.
- Recommended next run: `om-auto-sec-report-pr pr:914` — the local e-mail capture of the same window.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Mail authentication (SPF/DKIM/DMARC) guidance | covered | `scripts/check-mail-dns.mjs` still checks DMARC and the return-path CNAME; the runbook keeps the DMARC policy step |
| Injection | covered | DNS resolver API only, no shell |
| all other vectors | not applicable | no app, route or secret change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:914` — e-mail capture on by default in the example env file (minor there).
- Audit the live DMARC policy level (`p=`) of the sending subdomain — not visible from the repository.
- `om-auto-sec-report-pr pr:948` — the boot rules for mail-related switches.

## PR #897 — feat(activities): photos and graphics on club events, public only with consent (E30-S03, #872)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 1 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: bytes left in storage when a post-commit release fails; a shared-cache window on the public event JSON.
- Recommended next run: `om-auto-sec-report-pr pr:897 --deep-scan` — sweep every `attachmentService.releaseScoped` caller for the same report-only failure path and for any route that could hand a picture's attachment id to the platform image route.

### [Minor] A04 Insecure Design — `packages/app/src/modules/activities/services/club-event-pictures.ts:299`

- **What:** `releasePictureFiles` runs after the commit of a delete, an undone upload or an erasure; a failing `releaseScoped` is only reported to telemetry (line 320) and never retried.
- **Why:** the picture row and marks are gone, so no route serves the bytes, but the photo of an erased person can stay in the attachments storage indefinitely, against retention R25 ("bytes released after the commit").
- **Fix:** record unreleased attachment ids (the erasure audit entry already lists picture tombstones) and add a retrying release or an operator reconciliation command.
- **Apply elsewhere:**
  - None found (no other caller of the picture release in `activities`)

### [Nit] A01 Broken Access Control — `packages/app/src/modules/activities/commands/club-event-files.ts:189`

- **What:** `assertPictureNotErased` counts the picture by `id` and `tenantId` only, without `organizationId`.
- **Why:** harmless (UUIDs, read-only count, the replay is authorized right after by `authorizeScoped`), but it departs from the tenant + organization rule every other read follows.
- **Fix:** add the trusted organization id to the filter.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/api/public-shared.ts:19`

- **What:** the public event JSON (`club_core/api/public/[clubSlug]/events/[eventSlug]/route.ts:44`) is served `public, s-maxage=60` and now lists the public pictures with their descriptions.
- **Why:** after a consent withdrawal a shared cache may still list a picture's id and alt text for up to 60 s; the bytes themselves are `private, no-store` and BR-I01 is re-checked per byte read, so the image is not served.
- **Fix:** acceptable as designed; if alt texts may name people, serve the event JSON `private, no-store` or drop the cache window when pictures are present.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/api/club-events/[id]/people-options/route.ts:45`

- **What:** an event manager (including a section coordinator) can search all live persons of the club by name for marking, ids and names only, max 50.
- **Why:** documented in REQ-I03; it widens a coordinator's name lookup beyond their sections, which is a product decision, not a defect.
- **Fix:** none required; keep it in the spec's access table.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Public picture without current consent | covered | `services/public-events.ts:293-296` re-runs `publicPicturesOf` on every byte read; `lib/public-pictures.ts` fails closed for unknown/other-club ids; photo with zero marks never public |
| Minor vs adult consent rule, staff grant not counting | covered | `people/lib/image-consent.ts` BR-I02/I03/I04; guardian veto; `people/services/person-directory.ts:502` reads in the slug-found scope |
| Other club's picture via public slug | covered | `club_core/services/public-site.ts:839` scope from slug lookup; file must belong to that event (`public-events.ts:291`); `readScoped` with exact owner, assignment, private partition |
| Attachment id reaching platform image route | covered | DD-I12; staff views return the manager-checked content URL only (`services/club-events.ts:352`, `api/club-events/[id]/files/route.ts:36`); club roles carry no `attachments.view` |
| Staff content route IDOR / cross-club | covered | `api/club-events/[id]/files/[fileId]/content/route.ts`: manager check, 404 otherwise; isolation inventory entries present |
| Undo/redo of marks, delete, upload | covered | delete final, `assertPictureNotErased` 409, marks undo re-checks club persons (`commands/club-event-pictures.ts:294`) |
| Upload: magic bytes, size, metadata | covered | `api/club-event-uploads.ts:50-62` byte check, 10 MiB cap, EXIF/XMP/GPS stripped (`packages/core/src/image-metadata.ts`), unparsable refused |
| Cache of picture bytes | covered | `private, no-store` + `nosniff` (`public-shared.ts:98`) |
| Erasure / club delete | covered | departure contribution deletes pictures marking the person; `activities_club_event_file_people` in `lib/club-tables.ts` |
| Bytes left after failed release | risk surfaced | minor above |
| Rate limit on public file | covered | `PUBLIC_RATE_LIMIT` 120/min per IP |
| Injection / SSRF / crypto | not applicable | no raw SQL with input, no outbound fetch, no token handling |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:897 --deep-scan` — sweep all `releaseScoped` callers and every response shape that might carry an attachment id.
- Audit the SSR public event page under `/p/[clubSlug]` for any Next.js data cache that would outlive a consent withdrawal — the JSON route was checked, the page render was not.
- `om-auto-sec-report-pr pr:896` — the consent writes that BR-I01 depends on.

## PR #902 — fix(deps): refresh hono, @hono/node-server, fast-uri and nodemailer to patched releases (#741)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- `nodemailer` 10.1.1 -> 10.6.1 (pinned by a root resolution), `hono` 4.13.13 -> 4.13.20, `@hono/node-server` 2.1.5 -> 2.1.11, `fast-uri` 3.1.8 -> 3.1.9, plus mailer transitives `@zone-eu/mailsplit` 5.4.21 -> 5.4.31, `libbase64` 1.3.3 -> 1.4.1, `encoding-japanese` 2.4.0 -> 2.5.0 (lockfile only).
- Closes the Dependabot items of #741; none of these four appear in the main-tip audit.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 902` — Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Supply chain: new versions, install scripts | checked | no `install`/`preinstall`/`postinstall` script on the new versions (npm registry metadata); release-age gate `npmMinimalAgeGate: 5d` (`.yarnrc.yml:12`) respected: every new version was published at least 5 days before the merge |
| Lockfile integrity | checked | diff touches only `yarn.lock` resolution entries with checksums; no registry or `resolved` URL change, no new git or tarball source |
| Known advisories | checked | hono, @hono/node-server, fast-uri and nodemailer clean at the main tip; a second `encoding-japanese` 2.3.0 copy remains (no advisory) |
| all other vectors | not applicable | no application code, route, schema or configuration changed |

**Next steps — go deeper**

1. [recommended] Keep the Renovate automerge for lockfile-only patch bumps; no action needed for this bump.
2. Re-run `yarn npm audit --all --recursive` on a schedule and on every lockfile change; fail `yarn verify` on high/critical production-reachable advisories.
3. Add a CI check that new lockfile versions are not younger than the age gate (belt and braces for Renovate automerge).

## PR #891 — feat(enrolment): accept an application, freed places and season changes (#800, phase 3)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 1 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A04, A01. Deep vectors surfaced: identity binding when reusing a possible duplicate, elevated job context for a delegated decider.
- Recommended next run: `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md` — re-review DD-J11 (reuse of duplicates) as an abuse case.

The accept runs under the application's row lock after `authorizeDecision` (BR-J5); the nested `people` writes run in a server-only job context of the application's club (`sessionOrJob` accepts `system_job` only when the context has no session and the system-actor flag, `people/commands/shared.ts:64-77`), so no route gains the club administrator's write outside this flow; reused persons must be among the stored duplicate candidates and are re-read in scope (`enrolment/commands/accept.ts:197-204`). The applicant CLI is shell-only, takes the club on the command line and finds rows by the keyed e-mail hash; address erasure touches only person-less deliveries in that club.

### [Minor] A04 Insecure Design — `packages/app/src/modules/enrolment/commands/accept.ts:306`

- **What:** when the decider reuses a possible duplicate (matched by name and birth date for the child, or by e-mail or phone for the guardian) and keeps "send invitation", the account is created for the existing person at the address the applicant typed (`app.guardianEmail`), and a reused child gets the applicant's guardian person as a new guardian; the existing person's own stored e-mail is never compared.
- **Why:** an applicant who knows a club child's name and birth date (or a guardian's phone number) can, with one plausible "this is the same person" click by a coordinator, receive an account or guardianship bound to an existing person and see that person's data (and an account carries the person's existing role grants).
- **Fix:** for a reused invitee, invite at the person's stored address (or refuse the invitation when it differs), and show the match reason prominently with a warning when a reuse adds a new guardian to an existing child.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/commands/accept.ts:261` — same pattern, same risk — a reused child receives a guardianship to a new guardian person carrying the applicant's address.

### [Nit] A01 Broken Access Control — `packages/app/src/modules/enrolment/subscribers/place-freed-on-membership-deleted.ts:26`

- **What:** the new persistent subscribers fall back to the event payload's tenant and organization when the delivery context has none.
- **Why:** the emitters are internal, so not exploitable today, but it contradicts "never trust payload scope" and would silently pick a club if an emitter lost its context.
- **Fix:** fail closed when the delivery context carries no scope.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/subscribers/rollover-closed-groups.ts:28` — same pattern, different context — worth a look.
  - `packages/app/src/modules/enrolment/subscribers/place-freed-on-membership-updated.ts:26` — same pattern, different context — worth a look.

### [Info] A04 Insecure Design — `packages/app/src/modules/enrolment/api/applications/[id]/route.ts`

- **What:** `GET /api/enrolment/applications/{id}` now rewrites the stored duplicate candidates for a decider (a write on a read).
- **Why:** idempotent and scoped, so harmless; noted because a GET with side effects is easy to trigger cross-site (no data leaves, only a recompute).
- **Fix:** accept, or move the refresh into the accept sheet's own POST.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Section-level authorization of the decider (BR-J5) | covered | `authorizeDecision` before every write |
| Privilege boundary of the job context | covered | `system_job` only without a session and with the system-actor flag; no route builds one |
| Identity binding on reuse of duplicates | risk surfaced | minor above |
| Cross-club isolation | covered | inventory probe for `/accept`; scope from the row's trusted tenant and organization |
| TOCTOU on places (over-allocation) | covered | group row lock and count on the start day; `overLimit` required for a full group |
| Mass assignment | covered | `acceptSchema`; reused ids limited to stored candidates |
| Background job scope | risk surfaced | payload-scope fallback (nit above) |
| Data subject requests / erasure | covered | applicant CLI shell-only; keyed hash lookup; deliveries without a person only |
| Logging of personal data | covered | failed invitation logs only the error code |
| Status links after acceptance | covered | `cutStatusLinks` in the same transaction |
| All other vectors (SSRF, uploads, webhooks) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md` — treat DD-J11 reuse plus invitation as an abuse case and decide the binding rule.
- Audit `people.persons.create_account` callers for the e-mail source (session input versus the person's stored address).
- Audit every persistent subscriber for the payload-scope fallback (shared with #905).

## PR #893 — fix(ci): drop the runner's Microsoft apt source before playwright --with-deps (#889)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:835` — the self-hosted runner path of the same step.

No findings.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| `sudo` on shared runners | covered | runs only when `--with-deps` is used, i.e. on GitHub-hosted runners; self-hosted runners have no sudo |
| Untrusted input in `run:` | covered | `WITH_DEPS` comes from the runner environment, not from the event |
| Package source integrity | covered | removing one apt source does not lower signature checks of the remaining ones |
| all other vectors | not applicable | CI only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:835` — self-hosted runner design.
- `om-auto-sec-report-pr pr:1010` — the latest change to the same workflow.
- None further for this unit.

## PR #885 — docs(specs): amend foundation primitives phase A2 and mark it implemented (#857)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none for this unit; the consent toggle it hands over is built on #871.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Spec: new routes, scope exceptions or retention | not applicable | the amendment drops an extension spot (`vereino:club:header`) and moves the `ConsentToggle` delivery to #871; no route, scope or data change |
| Consent gating of public photos | not applicable | design moved to #871 / the event photos spec, not changed here |
| All other vectors | not applicable | docs and link fixes only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-26-vereino-event-photos-and-image-consent.md` — owns the image-consent gating this amendment points to.
- Audit the `ConsentToggle` delivery on #871 for fail-closed default (no consent until set).
- Audit public photo rendering for consent checks on every sessionless read — the owner's focus area for this window.

## PR #884 — feat(payments): one invariants heartbeat ping per sweep run with the count of failing clubs (#852)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A08, A09. Deep vectors surfaced: queue payload carries the club scopes of a round.
- Recommended next run: none urgent; audit the internal queue trust boundary if Redis is ever shared beyond the app.

### [Nit] A08 Software and Data Integrity Failures — `packages/app/src/modules/foundation/workers/club-job-round.ts:26`

- **What:** The round worker trusts the list of club scopes in its queue payload and reads each club's job-state row with that scope (`clubJobRunState`, `packages/app/src/modules/foundation/data/queries.ts:481`).
- **Why:** The read returns only lease and finish timestamps and an error code, the payload is validated (`parseClubJobRound`, at most 5 000 clubs, a deadline), and only a party with queue write access could forge it; the outcome is a count in a log line and one ping.
- **Fix:** None required; if the queue store is ever shared, sign or re-derive round scopes from `foundation_club_jobs`.
- **Apply elsewhere:**
  - None found

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/payments/services/invariants.ts`

- **What:** The heartbeat URL is read from `VEREINO_OPS_PAYMENTS_INVARIANTS_HEARTBEAT_URL` and never logged (a failed ping logs only the variable name); the sweep log carries counts, not club names.
- **Why:** Keeps the ping URL (a bearer-like secret for the monitor) out of logs.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Heartbeat URL secrecy | covered | URL from env only, not logged, not in `docs/ops/monitoring.md` values |
| SSRF via ping URL | not applicable | operator-set environment value, no user input |
| New cross-club read | covered | `clubJobRunState` filters `tenant_id`, `organization_id`, `job_key` with bound parameters; no system-scope read added |
| Background job scope | risk surfaced (nit) | `workers/club-job-round.ts:26` |
| Unbounded retry / re-enqueue loop | covered | `judgeClubJobRound` ends the round at the deadline |
| All other vectors | not applicable | no route, auth or money mutation |

**Next steps — go deeper**

- **[recommended]** Audit the Redis/BullMQ trust boundary on the VPS (who can write queue payloads) — several foundation workers take club scopes from payloads.
- `om-auto-sec-report-pr pr:881` — the deleted-club behavior of queued jobs.
- Audit `docs/ops/monitoring.md` and the VPS env templates for heartbeat URLs committed in clear — the URLs act as bearer secrets.

## PR #883 — feat(training): back-office outline pages and the outline list's part filter (#847)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none urgent; the new pages reuse the existing, isolation-probed outline routes.

### [Info] A01 Broken Access Control — `packages/app/src/modules/training/backend/training/outlines/page.meta.ts:5`

- **What:** Both back-office pages require `training.manage`; the data comes from the existing `/api/training/outlines` routes, whose new `part` filter is a zod enum, runs a parameterized query narrowed to the session's tenant and organization (`training/data/queries.ts`, `outlineIdsWithPart`), and is intersected with the route's record scope.
- **Why:** No new data path; the page gate is UI only and authorization stays on the routes and commands.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Page ACL | covered | `requireFeatures: ['training.manage']` on both pages |
| Scope of the part filter | covered | trusted scope from `CrudCtx`; empty list without it (fail closed) |
| Injection in the part filter | covered | enum-validated, bound parameter in `jsonb` path |
| Cross-club isolation inventory | covered | no new route or method; existing outline probes apply |
| Pagination / bulk exfiltration | covered | the id list only narrows the CRUD list, which keeps its page size |
| All other vectors | not applicable | no write, crypto, public or money change |

**Next steps — go deeper**

- **[recommended]** Audit `training` outline visibility rules for coaches versus administrators (record scope `scopeWhere`) — the new back-office list exposes every outline the scope allows.
- `om-auto-sec-report-pr pr:860` — the matching UI test of the same feature.
- `om-auto-sec-report-pr spec:.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md` — the library and medical-expiry surfaces of the same spec.

## PR #844 — fix(foundation): refuse oversized Facebook deletion bodies before reading them (#833)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 1 nit, 0 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: no freshness check on the signed request.
- Recommended next run: audit of every sessionless body-reading route for the same pre-read size limit.

### [Nit] A08 Software and Data Integrity Failures — `packages/app/src/modules/foundation/lib/facebook.ts:42`

- **What:** `signedRequestUserId` checks the signature and the algorithm but not `issued_at`. A valid signed request can be replayed later.
- **Why:** the only effect is deleting the Facebook link of that same app-scoped user again, which the person asked for. The impact is very low.
- **Fix:** optionally refuse a signed request older than a short window.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Unbounded anonymous body | covered | 413 before reading when `content-length` is missing or above 16 KiB (`deletion/route.ts:46-48`, `lib/facebook.ts:61-64`). Node's HTTP framing enforces the declared length |
| Signature verification | covered | HMAC-SHA256 with the app secret, constant-time compare, algorithm checked (`lib/facebook.ts:28-47`) |
| System-scope lookup | covered | D-027 (`provider`, `subject`) read, narrowed to the link's scope (`services/identity.ts`) |
| Account enumeration | covered | the same answer and code for unknown subjects |
| Rate limit | covered | 10 per minute per IP (`deletion/route.ts:27`) |
| Replay | risk surfaced | nit above |
| All other vectors | not applicable | no other surface touched |

**Next steps — go deeper**

- **[recommended]** Audit the other sessionless routes that read a body (public sign-up, invitation start, rental links) for a size limit before reading.
- Add an `issued_at` window to the signed-request check.
- `om-auto-sec-report-pr pr:840` — the Graph version pin of the same provider.

## PR #896 — feat(people): guardian's image consent with history (E30-S02, #871)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none; withdrawal, veto, staff-only-withdraw and undo rules are enforced server-side.
- Recommended next run: `om-auto-sec-report-pr pr:897` — the public read that consumes `imagePublishable`.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/image-history.ts:73`

- **What:** a guardian reading a ward's image history sees the other guardian's name as the author of their decisions.
- **Why:** both are guardians of the same child under BR-I05/DD-I07, staff appear by role only; a design choice, not a leak.
- **Fix:** none required.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Who may grant / withdraw image consent | covered | `lib/image-consent.ts` `imageChangeProblem`: owner only grants; other guardian 403; staff withdraw only with a note |
| Undo re-granting a withdrawn consent | covered | `lib/people-rules.ts:411` `restoreConsentsKeepingWithdrawals`, used by `commands/guardianships.ts:356` and `commands/own-consents.ts:247` |
| Ended guardianship acting | covered | `commands/guardianships.ts:234` `guardianship_ended` |
| Member history IDOR | covered | `services/image-history.ts:155-171`: caller from session, self or active ward only, else 404 |
| Staff history | covered | `api/persons/[id]/consents/image-history/route.ts`: `people.manage` + `club_admin` grant via `assertInScope` |
| Cross-club isolation | covered | new routes in `isolation/inventory/people.json`; scope from `trustedScopeOf` |
| Club delete / erasure of `people_consent_events` | covered | `lib/club-tables.ts:12`; `services/erasure.ts:202` |
| Personal data at rest | covered | staff withdrawal note encrypted (`people/encryption.ts` `consentEventNote`); other columns ids, flags, wording hash |
| Injection / SSRF / crypto | not applicable | no raw SQL with input, no outbound calls |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:897` — verify the consumer of the consent rule.
- Audit the data-subject export (`people/services/data-export.ts`) for the consent history it now includes — it must list only the requester's and their wards' events.
- `om-auto-sec-report-pr pr:1008` — the later change to how a staff-recorded grant is replaced.

## PR #890 — feat(enrolment): group sign-up QR code for coaches (#869)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01 (info only). Deep vectors surfaced: none.
- Recommended next run: none needed for this unit; see the next steps for the shared public form.

The group QR code is not a credential: the URL carries only the public club and section slugs and the group's id (`enrolment/lib/paths.ts:55`), and the member route answers `open` only when the public form would offer that group right now (`enrolment/services/sign-up-code.ts:33-36`). The route requires `groups.view` (club administrator, coordinator, coach), reads the group in the session's tenant and organization and answers 404 for a group of another club (isolation inventory `enrolment.json`). On the public form the `?group=` value is only compared with the offered group ids (`linkedGroup`), so it selects nothing that is not already public.

### [Info] A01 Broken Access Control — `packages/app/src/modules/enrolment/api/groups/[id]/sign-up-code/route.ts:59`

- **What:** any holder of `groups.view` in the club gets the `closed` answer with the name of any group of the club, not only of the groups they coach.
- **Why:** group names are not sensitive and the same feature already lists groups; noted only because the comment says the read mirrors the group page.
- **Fix:** none needed; keep the answer free of anything beyond the name and public slugs.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Token / secret in the QR URL | covered | none; public slugs and group id only, nothing stored |
| Cross-club isolation | covered | scope from the session; club B id answers 404 |
| Public form `?group=` parameter | covered | allow-list against offered groups; no injection sink |
| Open redirect / host | covered | origin from the club's own slug or `APP_URL` |
| Rate limits | not applicable | no new public write; the existing public apply route keeps its limits |
| Cache | covered | `no-store` on the member route |
| QR rendering (`@vereino/ui` model) | covered | pure model from a server-built URL |
| All other vectors (SSRF, uploads, money, webhooks) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:830` (it added the public apply and confirmation routes) — the QR code drives traffic to the public sign-up form; its rate limits, confirmation tokens and anti-spam deserve their own pass.
- Audit printed posters (`qr-poster-model.ts`) for anything beyond club, section and group names.
- `om-auto-sec-report-pr pr:890 --deep-scan` — only if group ids start to be treated as secrets anywhere.

## PR #861 — docs(specs): spec close-out V — tick built criteria with evidence, link every gap (#842)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none for this unit; the workflow and merge-train script edits are comment-only path fixes.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| CI / merge-train workflow changes | covered | `.github/workflows/ci.yml`, `merge-train.yml` and `scripts/merge-train*.mjs` change one comment line each (moved spec path) |
| Spec intent: new routes, scope exceptions, retention | not applicable | criteria ticked with evidence and gaps linked; no new design |
| All other vectors | not applicable | docs only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md` — the close-out touched its acceptance criteria and it defines a sessionless public route.
- `om-auto-sec-report-pr spec:.ai/specs/2026-10-27-vereino-social-sign-in.md` — criteria ticked here cover the D-027 system-scope lookup.
- Audit `.github/workflows/merge-train.yml` token permissions (`MERGE_TRAIN_TOKEN`) — the train holds write access to `main`.

## PR #882 — feat(club_core): installable web app with the club's name and logo (#873)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 1 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A04, A05. Deep vectors surfaced: sessionless per-request database lookup without a rate limit.
- Recommended next run: audit the sessionless club-host reads (manifest, icon, theme colour, public pages) for a shared rate limit — every one of them turns an anonymous request into a slug lookup.

### [Minor] A04 Insecure Design — `packages/app/src/app/app-icon/[size]/route.tsx:97`

- **What:** `GET /app-icon/{size}` and `/manifest.webmanifest` are sessionless and run the public slug lookup (`requestWebApp`, `packages/app/src/modules/club_core/services/web-app.ts:64`) on every request, with no rate limit; a cache miss for a published club also reads the private logo and renders a PNG.
- **Why:** An anonymous client can drive database reads (and, for each club/size/version combination once, an image render) at will; the drawn-icon cache is bounded (200 entries) and keyed per club, so the cost is bounded per club but not per request.
- **Fix:** Put these routes under the same rate-limit bucket as the other sessionless public reads, or cache the identity lookup per slug for a short time.
- **Apply elsewhere:**
  - `packages/app/src/modules/club_core/services/request-club.ts:141` — same pattern, different context — worth a look (theme colour lookup in the root layout, added by #907).

### [Nit] A05 Security Misconfiguration — `packages/app/src/app/offline/route.ts:35`

- **What:** The service worker stores `/offline` once at install, including the per-request CSP nonce of that response (added with #887), and replays it for every offline navigation.
- **Why:** A reused nonce weakens nonce-based CSP only where attacker content is injected; the offline page is static and escapes every input, so the practical risk is nil.
- **Fix:** Optionally serve the offline page with a hash-based CSP instead of a nonce.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/public/sw.js:36`

- **What:** The service worker handles only `GET` navigations, never stores a navigation response, ignores API and asset requests, and caches only the offline page fetched without credentials.
- **Why:** No authenticated page can be replayed to another user of the same device.
- **Fix:** None needed; keep the "one cached response" rule when the worker grows.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Service worker caching authenticated responses across users | covered | `public/sw.js:36` — navigations network-only; only `/offline` cached, fetched with `credentials: 'omit'` |
| Manifest / icon leaking club data while unpublished | covered | `clubFrame` / `clubLogo` answer only for a published club (`club_core/services/public-site.ts:858`, `:1028`); otherwise Vereino's identity |
| Host header trust | covered | `Host` selects only which published club is shown, through the approved D-024/D-026 lookup; no outbound URL is built from it |
| Private logo read scope | covered | `attachmentService.readScoped` with exact owner, assignment and private partition in the found club's scope (`services/web-app.ts:45`) |
| Cache-key scope leakage | covered | icon cache key is club slug + size + purpose + version, never the raw Host spelling |
| Rate limiting of sessionless routes | risk surfaced | `app-icon/[size]/route.tsx:97` (minor above) |
| Inline script and CSP | covered | early install-offer script carries the nonce at main tip (`src/app/layout.tsx:60`) |
| Offline HTML injection | covered | `offlinePageHtml` escapes lang, title and texts |
| Push / notification permission | not applicable | no `push` handler, no permission prompt |
| All other vectors | not applicable | no write path, crypto, webhook or money change |

**Next steps — go deeper**

- **[recommended]** Audit rate limiting of every sessionless club-host read (manifest, app icon, theme colour, public club pages) — none of the new routes is limited.
- `om-auto-sec-report-pr pr:907` — extends the same routes with maskable icons and the theme colour lookup.
- Audit service-worker scope and update path (`/sw.js`, `Cache-Control: no-cache`) — a future handler added there runs on every navigation of every route family.

## PR #860 — test(training): scan the outline editor and session card with axe in light and dark mode (#846)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none for this unit; an accessibility test and spec tick only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Test fixtures leaking credentials | covered | the test uses the existing auth fixtures; no secret added |
| All other vectors | not applicable | test-only change, no runtime code |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:883` — the runtime change of the same feature.
- Audit the outline editor's image upload and rich-text fields for stored XSS — the axe scan covers contrast, not content handling.
- `om-auto-sec-report-pr spec:.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md` — the feature's public library surface.

## PR #840 — feat(foundation): pin Facebook Graph API v26.0 (#832)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:844` — the Facebook deletion callback.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Outbound URLs | covered | fixed HTTPS Graph endpoints with the pinned version (`lib/identity.ts:40-43`). No user-influenced host |
| `appsecret_proof` on Graph calls | covered | unchanged (`lib/facebook.ts:11-21`) |
| Version expiry | covered | expiry noted in a comment. Meta falls back to the oldest supported version without warning, so a calendar reminder is still useful |
| All other vectors | not applicable | constant change only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:844` — the Facebook deletion callback of the same provider.
- Add a tracked reminder before 2028-07 to move the Graph version.
- Audit the Facebook callback for checks that the e-mail is verified before linking.

## PR #892 — fix(people): members change their password in the phone app (#876)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A07. Deep vectors surfaced: none beyond an info note on the renewed session.
- Recommended next run: `om-auto-sec-report-pr pr:892 --deep-scan` — only if other routes start wrapping platform auth handlers.

The change keeps the platform's `PUT /api/auth/profile` as the only writer: the current password is still required and verified by the platform (`currentPassword` required whenever `password` is set; the app route additionally refuses a current password with surrounding spaces, `src/app/api/auth/profile/route.ts:33`), the platform's user update still deletes every session of the user, and the app then issues one fresh session for this device only (`foundation/services/own-password.ts:17-29`), looked up in the session's own tenant and organization and failing closed (no renewal) when either is missing or the user is gone. The panel redirect middleware sends only to a fixed member path.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/services/own-password.ts:28`

- **What:** the renewed session goes through the shared session issuer, which updates `lastLoginAt` and emits `auth.login.success` as if the user had signed in.
- **Why:** login analytics and the pilot register's login subscriber count a password change as a sign-in; no security decision depends on it today.
- **Fix:** accept it, or pass a flag so a renewal does not emit the sign-in event.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Current password required | covered | platform profile route; app adds an exact-match check |
| Other sessions ended on change | covered | platform `auth.users.update` deletes all sessions; only this device is renewed |
| Session rotation after password change | covered | new session id and JWT issued, old one deleted |
| API-key callers | covered | no user found for an API-key subject, so no session is issued |
| Scope of the renewal | covered | tenant and organization from the verified JWT; user looked up in that scope |
| Staff idle timeout preserved | covered | `limitStaffSessionAtSignIn` runs on the renewed session |
| Open redirect (panel → member page) | covered | fixed path `MEMBER_PASSWORD_HREF` |
| CSRF on the profile PUT | covered | unchanged platform route and cookie policy |
| All other vectors (injection, SSRF, uploads, money) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** Audit whether personal API tokens of a user survive their own password change (platform behaviour) — the PR assumes "every other session stays ended" but tokens are a separate credential.
- `om-auto-sec-report-pr pr:892 --deep-scan` — sweep other app routes that wrap platform auth handlers (`src/app/api/auth/*`) for the same read-before-change pattern.
- Audit the session issuer's side effects (`foundation/services/session-issuer.ts`) for callers that are not sign-ins.

## PR #886 — docs(sdlc): amend merge-throughput targets per owner decision (#858)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- SDLC and the merge-throughput spec: five builds in parallel for the automation, fix-run latency target 30 minutes (picker cadence). No new automation on mirrored labels.
- No change to required checks, labels that approve, or the `guard-approved` protection.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 886` — No action needed.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| CI / process controls (design) | checked | required checks listed (`gate`, `integration`, `browser-smoke`) unchanged; the train remains the only merger; a higher parallelism does not weaken checks |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] No action needed.
2. Keep the rule that the automation never adds or removes `guard-approved`.
3. Re-check runner memory/time budgets when raising `maxParallel` again.

## PR #895 — feat(foundation): staff who connected Google sign in only with Google (E25-S02b, #841)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A07, A04. Deep vectors surfaced: password-correct signal from the Google-only refusal; enforcement depends on the provider being configured.
- Recommended next run: `om-auto-sec-report-pr pr:831` — this phase only adds a branch to the phase-1 gate.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/services/second-factor/gate.ts:144`

- **What:** `second_factor_use_google` is sent only after the platform accepted the password, so it shows that the password was right. The phase-1 challenge answer shows the same thing.
- **Why:** this is built into a second factor that runs after the password. The per-account sign-in limit (10 per 15 min, not reset by these answers) still bounds password guessing.
- **Fix:** none needed. Keep the answer from saying more than "use Google".
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/services/second-factor/gate.ts:68`

- **What:** the Google-only rule applies only while Google sign-in is configured (`googleEnabled()` reads the client id and secret from the environment). Without it, a linked staff user falls back to the e-mail code. This is the designed Q-2F01 behaviour.
- **Why:** removing the Google variables quietly weakens staff sign-in from Google to the e-mail code. That is an operator action, logged nowhere.
- **Fix:** log a boot warning when Google is disabled while Google links of required users exist, or list it in `docs/ops/deploy.md`.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/foundation/commands/identity.ts:180`

- **What:** a required user may remove their own Google link, and the club administrator's reset removes another person's link (`commands/second-factor.ts:97-98`). After either, the account signs in with a password plus the e-mail code.
- **Why:** this is designed and audited (the reset carries a note and ends sessions). It means anyone with a full session can drop that account's own Google factor.
- **Fix:** none needed. A later spec could ask for a fresh Google sign-in before removing one's own Google link.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Google-only on the password path | covered | `gate.ts:135-148`, session ended before the refusal |
| Google-only on other providers | covered | `api/identity/round-trip.ts:62-69` (from phase 1) |
| Google link lookup failure | covered | 503 and the session ended (`gate.ts:139-143`) |
| Link lookup scope | covered | `ownLinkCount` bound to the token's tenant and organization |
| Unlinking someone else's Google factor | covered | 409 `second_factor_reset_required` unless done by the reset (`commands/identity.ts:180-186`) |
| Admin identity view leaking scope | covered | `api/identity/route.ts` reads the person in the trusted scope. The `canReset` flag needs the reset feature |
| All other vectors | not applicable | no new routes, data or outbound calls |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:831` — the gate this phase extends, including the minor finding on code guesses across challenges.
- Audit whether Google sign-in for a required user checks that the Google account's e-mail is verified and still matches. The link is the only factor on that path.
- Add a boot warning when Google is disabled while required users have Google links (operator visibility).

## PR #888 — feat(people): personal invitation links and QR codes for guardians (#868)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 1 .ai/tmp/om-auto-sec-report-pr/withheld/pr-888-2026-12-02.md -->

- 4 findings: 0 blocker, 1 major, 1 minor, 0 nit, 2 info; 1 withheld.
- Top OWASP categories: A01, A07. Deep vectors surfaced: delegated activation scope, revocation that does not cascade to minted reset tokens.
- Recommended next run: `om-auto-sec-report-pr pr:888` after the withheld finding (#1048) is fixed.

The sessionless surface itself is sound: tokens are 256-bit (`generateAuthToken`), stored only as an HMAC hash, found by one index-backed lookup and compared in constant time (`foundation/services/token-link.ts:120-130`), every further read is narrowed to the link's tenant and organization (Q-IL05), the GET page spends nothing, `start` is rate-limited per IP and per token and answers one 410 code for every invalid cause, and an activated account (`accountState` not `invited`) can never be re-activated through a link.

### [Major] A01 Broken Access Control — withheld

Tracked in #1048. Details withheld for private disclosure: this weakness is live on the base branch. No location is published until it is fixed.

### [Minor] A07 Identification and Authentication Failures — `packages/app/src/modules/people/services/invitation-links.ts:65`

- **What:** replacing a link (a newer link) or a departure revokes only `people_invitation_links` rows; a platform password-setup token already minted from the old link (`foundation/services/accounts.ts:448`, valid 48 hours) stays usable.
- **Why:** a link that leaked and was opened before the staff member replaced it still lets its holder set the password for up to 48 hours, so "a new link replaces this one" is weaker than the sheet promises.
- **Fix:** when a link is revoked (new link, departure), also mark the user's unused `PasswordReset` rows as used, as `passwordSetupLink` already does for earlier resets.
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/people/frontend/club/i/[token]/page.tsx:83`

- **What:** the page does not check that the request's host is the link's club address; a link of club A opened on club B's address shows club A's name.
- **Why:** low impact (the start URL is always built on the link's own club address), but a host mismatch is a cheap phishing signal worth refusing.
- **Fix:** answer the invalid state when the request host is a different club's address.
- **Apply elsewhere:**
  - None found

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/people/frontend/club/i/[token]/page.tsx:80`

- **What:** the raw token travels in the URL path, so reverse-proxy access logs record it (the platform's `/reset/{token}` has the same property).
- **Why:** anyone with access-log access during the 7-day validity could activate the account.
- **Fix:** keep proxy access logs from recording the path of `/club/i/*` and `/api/people/invitations/*`, or redact it.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Token entropy and storage | covered | 32 random bytes; HMAC hash only; raw token never logged or audited |
| Single system-scope lookup, then narrowing (Q-IL05) | covered | `foundation/services/token-link.ts:120`; scope from the found row only |
| Constant-time compare | covered | `hashesMatch` with `timingSafeEqual` |
| Expiry / revocation / reuse | risk surfaced | 7-day multi-use by design; revocation does not reach minted resets (minor above) |
| Enumeration and timing | covered | one 410 code for every cause; GET page unthrottled but 256-bit space |
| Rate limits | covered | `start`: per IP (10/min) and per token; issuing shares the re-send limits |
| Account takeover of an existing (activated) user | covered | only `invited` accounts (no password, never signed in) |
| Withheld finding (#1048) | risk surfaced | withheld |
| Cross-club isolation of staff routes | covered | inventory `people.json` probes; reach computed from session grants |
| Open redirect from `start` | covered | URL built server-side from the club origin |
| Cache | covered | `Cache-Control: no-store` on issue and start |
| Club data deletion (`club-tables.ts`) | covered | `people_invitation_links` listed; dead links purged after 30 days |
| Link previews (GET spends nothing) | covered | `inspect` is read-only |
| All other vectors (SSRF, injection, uploads, webhooks, money) | not applicable | no such surface changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:888` after the withheld fix (#1048) lands.
- Audit every flow that mints a platform `PasswordReset` (`foundation/services/accounts.ts`) for revocation on person departure, account block and link replacement — the minor above may recur.
- `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md` — re-review the spec's *Security* abuse cases against what was built.

## PR #881 — docs(club_core): deleted club's queued jobs end on their own; TEST-M07 asserts cache entries (#850)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 finding: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: erasure completeness for queued job payloads (inconclusive).
- Recommended next run: audit which one-off queue payloads carry personal data — the spec now leaves a deleted club's pending jobs on the shared Redis until they run.

### [Info] A04 Insecure Design — `.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md` (*Deletion targets*, item 4)

- **What:** By owner decision (2026-11-26, #850) `delete-club` no longer deletes a club's pending one-off BullMQ jobs; they are expected to find no rows and end, while cache entries are cleared (now asserted by `TEST-M07`) and repeatable schedules are unregistered.
- **Why:** Erasure is complete only if every job type fails closed on missing rows and its payload holds ids, not personal data; this was not verified per job type.
- **Fix:** Record the "payload holds ids only" rule for queued jobs and check each worker against it.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cache-key scope on delete | covered | `TEST-M07` seeds a cache entry per club; club A's is cleared, club B's stays |
| Queued job payloads after club deletion | inconclusive (next step) | depends on each worker's payload shape |
| Restore after delete with stale jobs | inconclusive (next step) | a pending job could act on restored rows; not analyzed |
| All other vectors | not applicable | spec text and a test only |

**Next steps — go deeper**

- **[recommended]** Audit every Vereino worker's queue payload for personal data and its behavior when the club's rows are gone — the erasure guarantee now rests on it.
- Audit `restore-club` against pending one-off jobs of the same tenant — a stale job could run after restore.
- `om-auto-sec-report-pr spec:.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md` — the deletion targets as a whole.

## PR #814 — feat(foundation): Enterprise overlay build, conditional loading and demo module (#713)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 1 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A05, A08. Deep vectors surfaced: repository token passed as a build argument; overlay pinned by tag.
- Recommended next run: before the first real overlay build, review how the private repository token reaches the build and how the overlay ref is pinned.

### [Minor] A05 Security Misconfiguration — `Dockerfile:15`

- **What:** the private repository token `ENTERPRISE_TOKEN` comes in as a build `ARG` and is expanded inside a `RUN` command line (`Dockerfile:21`). It is not a BuildKit secret mount.
- **Why:** the `enterprise-source` stage is not copied into the runner, but values of ARGs used by `RUN` are recorded in that stage's image history and build cache. Depending on the builder, they can also appear in provenance attestations, so the token can outlive the build on the build host or registry cache.
- **Fix:** pass the token with `RUN --mount=type=secret` (Railway supports build secrets) and keep it out of `ARG`.
- **Apply elsewhere:**
  - None found

### [Info] A08 Software and Data Integrity Failures — `Dockerfile:20`

- **What:** the overlay clones the private repository at `--branch "$ENTERPRISE_REF"`, which is a tag. The resulting commit is not checked.
- **Why:** someone who can push to the private repository could move the tag and change what a rebuild ships.
- **Fix:** pin a commit SHA alongside the tag and check it after cloning, or use protected tags.
- **Apply elsewhere:**
  - None found

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/foundation/lib/licence-verify.ts:51`

- **What:** test licence kids (the committed test key pair, whose private half is public) are trusted when `VEREINO_CI=true` and the CI trust file is present. The boot env check does not refuse `VEREINO_CI` in production.
- **Why:** the second condition still holds. The trust file is written only by `--ci`, excluded by `.dockerignore` and never written by the Dockerfile. Only an operator who adds both on a server could grant free licences, and a licence is a commercial gate, not a data boundary.
- **Fix:** add `VEREINO_CI` to the production refusals in `scripts/vereino-boot-env.mjs` as defence in depth.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Demo or enterprise routes in a public production build | covered | registered only under `NEXT_PUBLIC_VEREINO_ENTERPRISE`, default false (`src/modules.ts:124-126`). Boot refuses a mismatch between switch, package and registry (`instrumentation.ts:34-41`, `lib/enterprise-build.ts`) |
| Fixture package leaking into images | covered | `.dockerignore` excludes `packages/enterprise`, `packages/node_modules`, the CI trust file |
| Overlay supply chain | covered | `enterprise-overlay.mjs` fails on any third-party change to `yarn.lock`. The package is private with peer-only dependencies |
| Overlay ref integrity | risk surfaced | info finding above |
| Build secret handling | risk surfaced | minor finding above |
| Licence signature | covered | Ed25519 through `crypto.verify`, keys chosen by `kid` from compiled keys, instance binding (`licence-verify.ts:37-68, 144-178`) |
| Demo route scope | covered | tenant from the session only, ACL feature plus licence gate, 404 when off (fixture `api/state/route.ts`) |
| CI workflow | covered | no secrets, `pull_request` only, pinned actions |
| All other vectors | not applicable | no data or request surface beyond the demo |

**Next steps — go deeper**

- **[recommended]** Before the first real overlay build, review how the private repository token reaches the build (secret mount) and how the overlay ref is pinned (commit SHA).
- `om-auto-sec-report-pr branch:<private overlay tag>` in the private repository — the real `@vereino/enterprise` modules are not visible here.
- Add `VEREINO_CI` to the production boot refusals.

## PR #880 — docs(specs): amend AC-M08/AC-M09 of many clubs to the cell model (#851)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Spec edit: capacity acceptance criteria rewritten for the cell model (per-cell deploy, ACL sync times at 124 tenants). No security behaviour changes.
- Tenant isolation is not altered; the many-clubs spec's isolation criteria stay.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 880` — No action needed.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Tenant isolation (design) | checked | criteria concern capacity and deploy time only |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] No action needed.
2. Keep the cross-club isolation suite in CI for every cell.
3. Re-measure ACL sync time at the next tenant milestone.

## PR #878 — docs(qa): Polish review sheet addendum for strings added since the sheet (AC-N11, #603)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- A Polish string review sheet (new keys, no code). Security: UI wording only; some keys concern consent and deletion wording ("Usuń datę").
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 878` — No action needed.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Content (design) | checked | strings of consent and medical date prompts are subject to the lawyer review noted in other specs; no code change |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] No action needed.
2. Make sure consent texts reviewed here match those hashed into `people_consent_events` (the wording hash).
3. Keep reviewing new keys per release.

## PR #877 — docs(specs): event photos and graphics with the guardian's image consent (E30-S01)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Spec (since implemented, now under `implemented/`) for pictures on public club events with an image-consent gate: a picture is public only when staff published it, the event is public and every marked person has an image consent in force at the moment of the read (BR-I01, computed on every read, DD-I01).
- Consent proof: append-only `people_consent_events` (wording hash), guardian-only grants (DD-I06), a withdrawal by any guardian is a veto (DD-I05), staff can only record a withdrawal.
- Pictures stored privately with metadata (EXIF/GPS) removed by a pure function, served `private, no-store`; guests get 404 for a picture that fails the gate; deleted on erasure, club delete and person erasure.
- Public reads use the approved public-slug lookup (D-024) and narrow to the found tenant.
- Top OWASP categories: A01 Broken access control / privacy. Deep vectors surfaced: Residual copy risk after withdrawal is.
- Recommended next run: `om-auto-sec-report-pr 877` — Verify at the main tip: unmarked and unconfirmed pictures return 404 for guests, and the public file route applies the same gate as the JSON (REQ-I05).

### info: Residual copy risk after withdrawal is accepted in the spec

- OWASP: A01 Broken access control / privacy; status: info

"Taking back copies that third parties saved while a photo was public" is out of scope and the wording says so; the 60 s CDN window after withdrawal is accepted. The lawyer reviews the consent wording (OA-I1, OA-I2). Verified only as design intent; the implementation is covered by other batches.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Consent gating (design) | checked | computed per read, no stored public flag, 404 not 403 for ungated pictures; unconfirmed photos (staff must confirm that nobody else is recognisable) cannot publish |
| Metadata leakage (design) | checked | GPS and EXIF stripped at upload (DD-I08); bytes not re-encoded |
| Erasure (design) | checked | person erasure deletes pictures that mark them and consent events; undo/redo returns `club_event_picture_erased` (DD-I13) |
| Caching (design) | checked | event JSON `s-maxage=60` while bytes are `private, no-store`: a withdrawal shows within a minute, a third party that saved a photo keeps it (stated) |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] Verify at the main tip: unmarked and unconfirmed pictures return 404 for guests, and the public file route applies the same gate as the JSON (REQ-I05).
2. Check marks/consent-event tables are in `club-tables.ts` and the erasure contributor deletes soft-deleted pictures.
3. Add a test that no response header or filename leaks the marked person's name.

## PR #864 — docs(brief): refresh after the first club presentation (D-044, D-045)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Brief refresh with backlog rows and two decisions. D-044: reach guardians through invitation links, QR codes and a simple club page; open join rejected (administrator-created accounts stay). D-045: Vereino becomes an installable web app (manifest per club origin, a minimal service worker for an offline page, "no offline data"), push and native app stay out.
- Security-relevant: personal invitation links (see PR #875) and the service worker.
- At the main tip `packages/app/public/sw.js:36-43` handles only `navigate` GET requests and serves only the offline page from cache; no authenticated response is cached (line 15 fetches the offline page with `credentials: omit`).
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 864` — Add a test that `sw.js` never calls `cache.put` for non-offline responses (guard against a later "offline data" change).

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Service worker (design + code check) | checked | `sw.js` caches only the offline page; no data caching, which keeps tokens and member data out of the cache |
| Open join (design) | checked | rejected by D-044; the invitation-link story keeps administrator-created accounts |
| Brief claims about synthetic personas | checked | hypotheses, not evidence; no personal data |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] Add a test that `sw.js` never calls `cache.put` for non-offline responses (guard against a later "offline data" change).
2. Make sure the manifest per club origin leaks no data for unpublished clubs (404 for an unknown host).
3. Review the invitation-link story when it ships (PR #875 analysis).

## PR #863 — test(foundation): cover the state-store-down 503 and the admin sign-in methods (#848)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none (test-only). Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:895` — the sign-in methods these tests exercise.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Fail-closed OAuth state store | covered | TEST-S06 proves 503 with no redirect and no session when the cache cannot write |
| Admin unlink conflict and last method | covered | TEST-S07 asserts the 409 on a stale version and keeps the last method |
| Fixture leakage into production | covered | only the test fixture `club-domain.ts` changed |
| All other vectors | not applicable | no product code changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:895` — the Google-only rule on the same identity surfaces.
- Add a test that a required staff user is refused on the Facebook path when the state store is healthy.
- Audit the identity hand-off route on club hosts for scope after a cache fault.

## PR #862 — test(foundation): TEST-PW01 covers user creation and every profile refusal; ASVS V6.1.2, V6.2.12 (#845)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none (tests and comment paths only). Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:831` — the sign-in surface next to the password check.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Password policy on every write path | covered | TEST-PW01 now covers creating a user and every profile refusal. The lesson records that the profile route's own schema refuses first, with the platform's 400 shape |
| Source changes | not applicable | three comment lines (spec path) in `lib/common-passwords.ts`, `lib/password-check.ts`, `services/password-check.ts` |
| All other vectors | not applicable | test-only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:831` — the second factor on the same sign-in surface.
- Check that the reset-confirm route's password check also covers invitation acceptance (same handler).
- Audit `PUT /api/auth/profile` for consistent refusal codes once a spec allows unifying them.

## PR #854 — docs(qa): manual QA scenarios for everything merged since 22 November (#843)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none for this unit; the public QA scenarios contain only local or example hosts and no credentials.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets, hostnames or personal data in a public document | covered | grep over the added markdown and HTML: only `localhost`, `127.0.0.1`, `*.localhost`, `example` hosts and GitHub links; passwords appear only as policy examples to be rejected |
| Disclosure of security test detail | covered | scenarios describe expected behavior (sign-in, second factor, rate limits), not bypasses |
| All other vectors | not applicable | docs only |

**Next steps — go deeper**

- **[recommended]** Audit future QA scenario reports for preview URLs and test-account credentials before they are published — the repository is public.
- Add a secret-leak grep to the QA scenario skill's publish step — the same check this review ran by hand.
- `om-auto-sec-report-pr pr:887` — the riskiest change of the next window's scenarios.

## PR #837 — feat(activities): declarations in Vereino on the phone for section coordinators (#819)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:837 --deep-scan` — re-check `services/declaration-share.ts` section filtering, which this PR reuses unchanged.

No findings. The PR adds a member page (`packages/app/src/modules/activities/components/club/ClubDeclarationSharePage.tsx`, `frontend/club/reports/declaration-share/`) and a nav entry; it reads the unchanged `GET /api/activities/reports/declaration-share`, which requires `activities.reports.view` and limits a coordinator to their sections (`services/declaration-share.ts:75`), counts only, no names. The 403 is handled with `OWN_FORBIDDEN_STATE`, so no platform toast.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Coordinator sees other sections | covered | server-side section scope in the unchanged service |
| Page gating | covered | page requires auth; data gated by API features + grants |
| 403 surfacing | covered | `apiCall(..., OWN_FORBIDDEN_STATE)` |
| All other vectors | not applicable | UI and i18n only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:837 --deep-scan` — the reused report service.
- Audit `packages/ui/src/member/member-nav.ts` visibility rules — nav items are hints, the routes must gate.
- `om-auto-sec-report-pr pr:1024` — the other `/club/reports` page added in the window.

## PR #879 — docs(lessons): record the app lint heap limit and verify #874 on main
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Lesson and run log: keep the lint heap at or above typecheck's. No lint rule or scope was changed (the run states so).
- A weakened check would be a guard finding; none here.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr 879` — No action needed.

No findings.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Quality gate integrity | checked | no rule severity or lint scope change |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] No action needed.
2. Keep `yarn guard` blocking on lint-scope weakening.
3. Revisit the heap when type-aware modules grow.

## PR #875 — docs(specs): personal invitation link and QR code for guardians (#868)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 1 minor, 0 nit, 0 info; 0 withheld.
- Spec for `/club/i/[token]` and `POST /api/people/invitations/{token}/start` (sessionless): `people_invitation_links` table (token hash only, 256-bit tokens, 7 day expiry, newest link revokes earlier ones, revoked on departure/anonymisation).
- Staff (admin, coach, coordinator with `people.invitations.share`) take a link for an invited account only; audit entry without the token; shared rate limit with e-mail re-sends (IL-D02); a coach cannot take over an activated account (409).
- The sessionless page uses the one approved read-only system-scope lookup of the token hash (Q-IL05, approved 2026-11-26 on #868), narrowed at once to the found tenant; an invalid link shows one generic message and the club name only when known.
- Phase 3 (blocked on Q-IL03): "Continue with Google" bound to the link would change DD-S02 (linking only from a session or by the administrator).
- Top OWASP categories: A02 Cryptographic failures (token exposure) / A05 Security misconfiguration. Deep vectors surfaced: Invitation link page has no Referrer-Policy.
- Recommended next run: `om-auto-sec-report-pr 875` — Add `Referrer-Policy: no-referrer` (and no-store) for `/club/i/:token*` in `next.config.ts`, with a test like the declaration-link one.

### minor: Invitation link page has no Referrer-Policy no-referrer (live)

- OWASP: A02 Cryptographic failures (token exposure) / A05 Security misconfiguration; status: live at main tip

The spec does not require it and `packages/app/next.config.ts` does not set it for `/club/i/:token`: the sibling token pages do (`/club/d/:token*` at lines 204-206, its API at 210-212, and the `/p/...` token pages at lines 218-242), while `/club/i/[token]` falls under the global `strict-origin-when-cross-origin` (line 178). Cross-origin requests then carry only the origin, so the leak is limited to same-origin requests and to future links or images on the page; the token stays valid for 7 days. Next step: add a `/club/i/:token*` header entry with `no-referrer` (and `Cache-Control: no-store` on the page) in `next.config.ts` and a test next to the declaration-link one.

**Deep vectors — what was checked**

| Vector | Result | Notes |
|---|---|---|
| Token handling (design) | checked | hash stored, raw only in the issue response and in the guardian's URL; never logged or audited |
| Enumeration / brute force (design) | checked | 256-bit token, rate-limited `start`, one error code for every invalid cause (410 `invitation_link_invalid`) |
| Account takeover by link holder (design) | checked | anyone with the link can activate that invited account; same exposure as the e-mailed reset link; mitigated by 7 day TTL, newest-only, audit |
| Referrer / history leakage | finding | no `no-referrer` entry for `/club/i/:token*` in `next.config.ts` (sibling token pages have one); the page has no third-party resources today |
| Chat link previews (design) | checked | GET spends nothing; `start` is POST |
| all other vectors | not applicable | docs-only change; no code, route, schema or CI change ships (a spec states intent only) |

**Next steps — go deeper**

1. [recommended] Add `Referrer-Policy: no-referrer` (and no-store) for `/club/i/:token*` in `next.config.ts`, with a test like the declaration-link one.
2. Phase 3 (Google link): require a security review before changing DD-S02.
3. Add a probe that a link of club A opened on a club B host shows the generic invalid page.

## PR #831 — feat(foundation): staff second factor — e-mail code, Google-only sign-in and reset (#736, phase 1)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 1 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A07, A09. Deep vectors surfaced: no account-wide cap on code guesses across challenges; API-key path outside the second factor.
- Recommended next run: audit of every way to get a session outside `POST /api/auth/login` (API keys, autologin, platform routes) against the second-factor requirement, so ASVS V6.3.4 (#743) can be closed.

### [Minor] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/lib/second-factor.ts:13`

- **What:** wrong codes are counted per challenge only (5 per challenge, `MAX_ATTEMPTS`). The hourly cap counts challenges (5 per user per hour, `CHALLENGE_HOURLY_LIMIT`, line 18). Nothing counts failures per account over a longer time and nothing locks the account, so someone who knows the password can keep making about 25 guesses an hour against the 6-digit code with no end date.
- **Why:** each guess has a small chance, but an attack kept up for months has a real chance of passing the second factor. The e-mail sent with every challenge is the only signal to the account holder.
- **Fix:** add a per-account failure counter over a longer window (for example a daily or rolling cap on failed codes, with a notice to the user or the club administrator when it is reached). Optionally lock out code sign-in until a reset.
- **Apply elsewhere:**
  - None found

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules.ts:18`

- **What:** the platform `api_keys` module is enabled, and API keys are resolved by the shared auth helper with no second factor. ASVS V6.3.4 still lists the API-key path as "not reviewed" (#743).
- **Why:** an API key created by a staff user is a lasting credential that skips the e-mail code and the Google-only rule.
- **Fix:** close #743. Decide whether staff who hold `foundation.second_factor.required` may create API keys, and limit their scope or lifetime.
- **Apply elsewhere:**
  - None found

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/foundation/services/second-factor/gate.ts:97`

- **What:** the gate runs the platform login handler first, and that handler sends `auth.login.success` before the second factor runs. A sign-in that is still waiting for its code (or that is later refused) shows up in the event stream as a successful login. `pilot_register:sign-in` listens to that event.
- **Why:** forensics or alerts built on `auth.login.success` would count a sign-in with only a password as a full login.
- **Fix:** add a note to the event contract, or read `foundation.second_factor.verified` and `challenged` alongside it in any security report.
- **Apply elsewhere:**
  - `packages/app/src/modules/pilot_register/subscribers/sign-in.ts:10` — same pattern, different context — worth a look (an operator metric, not a security decision)

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/services/second-factor/gate.ts:105`

- **What:** when the platform's 200 answer has no token the gate can verify (no `sub`/`sid`), the gate passes the answer through unchanged. That fails open. It cannot happen today: the platform always signs the token and no Vereino `auth/login` interceptor replaces it.
- **Why:** a later platform or interceptor change to the login answer could quietly skip the gate.
- **Fix:** for a 200 without a readable token, end the session and refuse with `second_factor_unavailable`.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Provisional token reaching other routes | covered | the platform `resolveAuthFromRequestDetailed` refuses `mfa_pending` tokens except on registered paths. Only verify and resend are registered (`lib/second-factor.ts:28`). The Next overrides (`/api/auth/profile`, reset/confirm) use the same helper |
| Refresh token leaking with the provisional answer | covered | the gate replaces the answer body and clears `session_token` (`gate.ts:195-212`) |
| Code brute force per challenge | covered | 5 attempts, then the marker and session are deleted under an advisory lock (`complete.ts:120-127`) |
| Code brute force across challenges | risk surfaced | minor finding above |
| Code expiry and reuse | covered | marker TTL 10 min, `markerMatches` checks user, session and scope. The marker is deleted before the full session is issued (`complete.ts:133-137`) |
| Timing-safe code compare | covered | HMAC plus `timingSafeEqual` (`lib/second-factor.ts:62-66`) |
| Password reset as bypass | covered | reset confirm issues no session. The next sign-in goes through the gate |
| Social sign-in as bypass | covered | non-Google providers are refused for required users (`api/identity/round-trip.ts:62-69`) |
| Autologin as bypass | covered | env-only, forbidden in production by `docs/ops/deploy.md`. The missing boot refusal is already reported (whole-codebase report 2026-11-26) |
| API keys as bypass | risk surfaced | info finding above |
| Session rotation after verify | covered | the provisional session is ended and a fresh one issued (`complete.ts:134-137`) |
| Role gain without a challenge | covered | role sync ends the sessions of a user who gains the requirement (`services/roles.ts:98`). The operator `end-sessions` CLI handles the rollout |
| Reset authorization and scope | covered | `club_admin` only, not for oneself, tenant and organization from the session. A user without the requirement gets 404 (`commands/second-factor.ts:63-96`) |
| Fail-closed on store, lock or mail fault | covered | every fault ends the session and answers 503 (`gate.ts:118-183`, `challenge.ts`) |
| Logging of codes or addresses | covered | fingerprints and ids only (`challenge.ts:205-209`) |
| All other vectors (SSRF, injection, uploads, money) | not applicable | no such surface touched |

**Next steps — go deeper**

- **[recommended]** Audit of every way to get a session outside `POST /api/auth/login` (API keys, platform autologin, any platform route that calls `createSession`) against `foundation.second_factor.required`. Purpose: close ASVS V6.3.4 (#743) with evidence.
- `om-auto-sec-report-pr pr:895` — phase 2 (Google-only) builds on this gate.
- Audit `sessionless-limits` `withAccountEmailLimit`, which passes the request through without an account limit when no e-mail is read from the form. Check whether the platform login can accept a body shape the helper cannot read.

## PR #835 — feat(ci): run trusted heavy jobs on self-hosted runners behind CI_SELF_HOSTED (#834)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 1 .ai/tmp/om-auto-sec-report-pr/withheld/pr-835-2026-12-02.md -->

- 1 finding: 0 blocker, 1 major, 0 minor, 0 nit, 0 info; 1 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: one CI integrity weakness (withheld).
- Recommended next run: `om-auto-sec-report-pr pr:835 --deep-scan` — re-run once the withheld finding (#1049) is fixed.

### [Major] A08 Software and Data Integrity Failures — withheld

Tracked in #1049. Details withheld for private disclosure: this weakness is live on the base branch. No location is published until it is fixed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Withheld finding (#1049) | risk surfaced | withheld |
| Runner registration token exposure | covered | JIT configuration per slot; the token file is root-only, mode 0600, checked before `start` |
| Runner user privileges | covered | no sudo, no `docker` group, rootless Docker with its own subordinate ID range, `ProtectHome=tmpfs`, `PrivateTmp`, `ProtectSystem=full` |
| Downloaded binaries (runner, Node) | covered | runner tarball and Node verified by SHA-256 |
| Other homes on the host readable through rootless Docker | covered | `install` and `status` audit homes open to others and warn |
| Secrets passed to self-hosted jobs | covered | the self-hosted jobs use only `github.token` with read scopes; deploy secrets never reach these runners |
| Untrusted input interpolated into `run:` | covered | event values pass through `env:` |
| Action pinning | covered | actions pinned by commit SHA |
| all other vectors | not applicable | no app, route, data or crypto change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:835 --deep-scan` — re-run after the withheld fix (#1049).
- Audit `scripts/ci-runner-wait.mjs` and the alerts job that runs it — it reads Actions with a maintainer's `gh` login on the same host.
- Audit `merge-train.yml` and the merge-train token scope — the train merges on the strength of the required checks.

## Limits

- Findings are aggregated from per-unit heuristic analysis by eight parallel analysts; confirm before acting. Major findings and a sample of minor findings were re-checked against `main@f8aa814f` by the coordinator.
- Apply-elsewhere and next-step pointers are suggestions, not verified vulnerabilities.
- A large window can hide per-unit context; re-run `om-auto-sec-report-pr` on any unit that looks surprising.
- Infrastructure findings were read from repository files; live GitHub settings, hosts and Vault were not inspected.

## Appendix — queue

Every unit of the window with the invocation that ran, grouped by merge date (UTC). Each ran as `om-auto-sec-report-pr pr:<n> --base main --slug pr-<n> --out-fragment <run dir>/fragments/pr-<n>.md`.

### 2026-12-02

- `om-auto-sec-report-pr pr:1028` — [#1028](https://github.com/wladku/Vereino/pull/1028) docs(specs): record owner decisions of 2026-12-02 (Q-SZ01, Q-PR09, lawyer batch) — complete
- `om-auto-sec-report-pr pr:1024` — [#1024](https://github.com/wladku/Vereino/pull/1024) feat(activities): SZSP copy view phase 1 — certification setting, Do SZSP list, planned mark, planning reminders (#1020) — complete
- `om-auto-sec-report-pr pr:1013` — [#1013](https://github.com/wladku/Vereino/pull/1013) fix(pilot_register): operator landing, mark-paid tier error, localized operator invite (#999) — complete
- `om-auto-sec-report-pr pr:1012` — [#1012](https://github.com/wladku/Vereino/pull/1012) feat(club_core): pilot club seed, phase 3 — fees and messages (#968) — complete
- `om-auto-sec-report-pr pr:1019` — [#1019](https://github.com/wladku/Vereino/pull/1019) chore(deps): update dependency node-forge to v1.4.4 [security] — complete
- `om-auto-sec-report-pr pr:1014` — [#1014](https://github.com/wladku/Vereino/pull/1014) docs: README status (pilot), Polish one-liner and link to vereino.org — complete
- `om-auto-sec-report-pr pr:1018` — [#1018](https://github.com/wladku/Vereino/pull/1018) docs(specs): copy view and deadline reminders for PZPN's SZSP (#1017) — complete
- `om-auto-sec-report-pr pr:1015` — [#1015](https://github.com/wladku/Vereino/pull/1015) docs(decisions): D-050 copy into PZPN's SZSP and its deadlines — complete
- `om-auto-sec-report-pr pr:1007` — [#1007](https://github.com/wladku/Vereino/pull/1007) fix(communication): head a moved-session notice as a schedule change, not a cancellation (#1006) — complete
- `om-auto-sec-report-pr pr:1002` — [#1002](https://github.com/wladku/Vereino/pull/1002) feat(pilot_register): reminders, deciding status and the club administrator's view (#995) — complete
- `om-auto-sec-report-pr pr:1010` — [#1010](https://github.com/wladku/Vereino/pull/1010) fix(ci): balance integration shards by measured time, nine shards (#1009) — complete

### 2026-12-01

- `om-auto-sec-report-pr pr:1011` — [#1011](https://github.com/wladku/Vereino/pull/1011) feat(activities): a coach moves a single training of a series (D-049) — complete
- `om-auto-sec-report-pr pr:1008` — [#1008](https://github.com/wladku/Vereino/pull/1008) fix(people): qualify a staff-recorded image consent and let the guardian replace it (#1005) — complete
- `om-auto-sec-report-pr pr:1001` — [#1001](https://github.com/wladku/Vereino/pull/1001) feat(pilot_register): monthly snapshot and size tiers, phase 2 (#994) — complete
- `om-auto-sec-report-pr pr:996` — [#996](https://github.com/wladku/Vereino/pull/996) feat(pilot_register): pilot register phase 1 — register, start capture, operator list (#993) — complete
- `om-auto-sec-report-pr pr:1004` — [#1004](https://github.com/wladku/Vereino/pull/1004) docs(decisions): D-049 a coach moves a single session of a series — complete
- `om-auto-sec-report-pr pr:1000` — [#1000](https://github.com/wladku/Vereino/pull/1000) feat(club_core): pilot club seed, phase 2 — training calendar (#968) — complete
- `om-auto-sec-report-pr pr:998` — [#998](https://github.com/wladku/Vereino/pull/998) fix(people): neutral invitation link texts and pending account label (#997) — complete
- `om-auto-sec-report-pr pr:991` — [#991](https://github.com/wladku/Vereino/pull/991) feat(club_core): pilot club seed command, phase 1 (#968) — complete
- `om-auto-sec-report-pr pr:992` — [#992](https://github.com/wladku/Vereino/pull/992) docs(specs): record applied defaults in the pilot register spec (#984) — complete
- `om-auto-sec-report-pr pr:990` — [#990](https://github.com/wladku/Vereino/pull/990) test(qa): keep TEST-C14 and ISSUE-628 green across club-zone midnight (#989) — complete
- `om-auto-sec-report-pr pr:981` — [#981](https://github.com/wladku/Vereino/pull/981) fix(lifts): guardian view — undeclined names, prefilled place, ask button, no-phone notice (#976) — complete
- `om-auto-sec-report-pr pr:988` — [#988](https://github.com/wladku/Vereino/pull/988) fix(lifts): link lift notifications to the session page (#980) — complete
- `om-auto-sec-report-pr pr:987` — [#987](https://github.com/wladku/Vereino/pull/987) docs(specs): pilot register for the operator (E34-S01, D-048) — complete
- `om-auto-sec-report-pr pr:986` — [#986](https://github.com/wladku/Vereino/pull/986) fix(lifts): refresh the Transport tab after a lifts write on the session page (#978) — complete
- `om-auto-sec-report-pr pr:985` — [#985](https://github.com/wladku/Vereino/pull/985) fix(build): stop a test process whose total memory passes a limit (#977) — complete
- `om-auto-sec-report-pr pr:975` — [#975](https://github.com/wladku/Vereino/pull/975) fix(lifts): no all-clear while children owe an attendance answer; staff empty-state copy (#974) — complete
- `om-auto-sec-report-pr pr:979` — [#979](https://github.com/wladku/Vereino/pull/979) feat(ops): restage a release commit before production, keep CI on main (#967) — complete
- `om-auto-sec-report-pr pr:969` — [#969](https://github.com/wladku/Vereino/pull/969) docs(specs): pilot club seed command (club_core seed-pilot) — complete
- `om-auto-sec-report-pr pr:982` — [#982](https://github.com/wladku/Vereino/pull/982) docs(decisions): D-048 pilot register for the operator — complete

### 2026-11-30

- `om-auto-sec-report-pr pr:973` — [#973](https://github.com/wladku/Vereino/pull/973) feat(ops): count TLS gate refusals in the VPS host check (#972) — complete
- `om-auto-sec-report-pr pr:971` — [#971](https://github.com/wladku/Vereino/pull/971) fix(build): cap memory and wall-clock time of test runs (#970) — complete
- `om-auto-sec-report-pr pr:958` — [#958](https://github.com/wladku/Vereino/pull/958) feat(ops): deploy workflow, host setup and VPS runbook (VPS phase 3, #955) — complete
- `om-auto-sec-report-pr pr:960` — [#960](https://github.com/wladku/Vereino/pull/960) chore(deps): update dependency @ai-sdk/openai to v4.0.123 — complete
- `om-auto-sec-report-pr pr:953` — [#953](https://github.com/wladku/Vereino/pull/953) chore(deps): update dependency @ai-sdk/anthropic to v4.0.108 — complete
- `om-auto-sec-report-pr pr:966` — [#966](https://github.com/wladku/Vereino/pull/966) chore(deps): update dependency ai to v7.0.181 — complete
- `om-auto-sec-report-pr pr:965` — [#965](https://github.com/wladku/Vereino/pull/965) chore(deps): update dependency @xyflow/react to v12.12.1 — complete
- `om-auto-sec-report-pr pr:964` — [#964](https://github.com/wladku/Vereino/pull/964) chore(deps): update dependency @tanstack/react-virtual to v3.14.28 — complete
- `om-auto-sec-report-pr pr:963` — [#963](https://github.com/wladku/Vereino/pull/963) chore(deps): update dependency @modelcontextprotocol/sdk to v1.32.2 — complete
- `om-auto-sec-report-pr pr:962` — [#962](https://github.com/wladku/Vereino/pull/962) fix(platform): the runner image starts without downloading Yarn (#961) — complete
- `om-auto-sec-report-pr pr:959` — [#959](https://github.com/wladku/Vereino/pull/959) chore(deps): update dependency @ai-sdk/google to v4.0.126 — complete
- `om-auto-sec-report-pr pr:954` — [#954](https://github.com/wladku/Vereino/pull/954) chore(deps): update dependency @ai-sdk/cohere to v4.0.86 — complete
- `om-auto-sec-report-pr pr:951` — [#951](https://github.com/wladku/Vereino/pull/951) chore(deps): update dependency @ai-sdk/amazon-bedrock to v5.0.147 — complete
- `om-auto-sec-report-pr pr:957` — [#957](https://github.com/wladku/Vereino/pull/957) feat(ops): backups of uploaded files, host check and runbooks on the VPS (#956) — complete
- `om-auto-sec-report-pr pr:950` — [#950](https://github.com/wladku/Vereino/pull/950) chore(deps): pin dependencies — complete

### 2026-11-29

- `om-auto-sec-report-pr pr:949` — [#949](https://github.com/wladku/Vereino/pull/949) feat(ops): VPS stack and vereino-deploy, proven in CI by vps-smoke (#945) — complete
- `om-auto-sec-report-pr pr:948` — [#948](https://github.com/wladku/Vereino/pull/948) feat(club_core): TLS gate tls-ask and the VPS boot rules (#944) — complete
- `om-auto-sec-report-pr pr:947` — [#947](https://github.com/wladku/Vereino/pull/947) feat(platform): enable the translations module so query_index stops logging entity_translations errors (#911) — complete
- `om-auto-sec-report-pr pr:946` — [#946](https://github.com/wladku/Vereino/pull/946) build(app): typecheck the app against one copy of the React types (#941) — complete
- `om-auto-sec-report-pr pr:943` — [#943](https://github.com/wladku/Vereino/pull/943) feat(lifts): per-user rate limit on parent lifts writes (#942) — complete
- `om-auto-sec-report-pr pr:937` — [#937](https://github.com/wladku/Vereino/pull/937) docs(specs): Vereino on its own VPS (E33-S01, D-047) — complete
- `om-auto-sec-report-pr pr:940` — [#940](https://github.com/wladku/Vereino/pull/940) fix(dashboard): no Access denied toast for a caller without the club grant (#938) — complete
- `om-auto-sec-report-pr pr:928` — [#928](https://github.com/wladku/Vereino/pull/928) refactor(people): clear the Open Mercato 0.10.1 advisory findings (#927) — complete
- `om-auto-sec-report-pr pr:939` — [#939](https://github.com/wladku/Vereino/pull/939) docs(ops): record the Linux clean-clone re-run through superadmin sign-in (#578) — complete
- `om-auto-sec-report-pr pr:930` — [#930](https://github.com/wladku/Vereino/pull/930) feat(lifts): coach's Transport tab and "Without a lift" counts (#923) — complete
- `om-auto-sec-report-pr pr:936` — [#936](https://github.com/wladku/Vereino/pull/936) docs(decisions): D-047 own VPS at cyber_Folks instead of Railway — complete
- `om-auto-sec-report-pr pr:929` — [#929](https://github.com/wladku/Vereino/pull/929) refactor(people,payments): clear the 0.10.1 upgrade advisory findings (#927) — complete
- `om-auto-sec-report-pr pr:926` — [#926](https://github.com/wladku/Vereino/pull/926) feat(lifts): parent lifts phase 1 — offers, requests, acceptance, consent, club switch (#922) — complete
- `om-auto-sec-report-pr pr:925` — [#925](https://github.com/wladku/Vereino/pull/925) test(backup): drill restores the Vault snapshot and decrypts a club's data (#924) — complete

### 2026-11-28

- `om-auto-sec-report-pr pr:916` — [#916](https://github.com/wladku/Vereino/pull/916) feat(foundation): per-club keys in Vault, fail-closed writes, key deletion (#740 phases 2-3) — complete
- `om-auto-sec-report-pr pr:920` — [#920](https://github.com/wladku/Vereino/pull/920) docs(specs): parent lifts to sessions (E32-S01, D-046) — complete
- `om-auto-sec-report-pr pr:917` — [#917](https://github.com/wladku/Vereino/pull/917) docs(decisions): D-046 parent lifts to sessions, switched on by the club administrator — complete
- `om-auto-sec-report-pr pr:914` — [#914](https://github.com/wladku/Vereino/pull/914) fix(setup): a clean clone signs in — local e-mail capture and yarn dev:mail (#912) — complete
- `om-auto-sec-report-pr pr:903` — [#903](https://github.com/wladku/Vereino/pull/903) docs(security): record that Open Mercato 0.10.1 closes the sanitize-html advisories (#741) — complete
- `om-auto-sec-report-pr pr:913` — [#913](https://github.com/wladku/Vereino/pull/913) docs(lessons): query_index reads entity_translations on every build from Open Mercato 0.10.1 (#911) — complete
- `om-auto-sec-report-pr pr:887` — [#887](https://github.com/wladku/Vereino/pull/887) chore(deps): upgrade Open Mercato from 0.9.0 to 0.10.1 (#498) — partial — 106 files; app runtime, headers, dispatcher, compose, Docker and lockfile pins reviewed; dev-only scripts (`packages/app/scripts/dev-*.mjs`, `setup.mjs`, `infra.mjs`) skimmed by name only
- `om-auto-sec-report-pr pr:910` — [#910](https://github.com/wladku/Vereino/pull/910) docs(ops): Railway service settings now that Railway ignores railway.toml — complete
- `om-auto-sec-report-pr pr:901` — [#901](https://github.com/wladku/Vereino/pull/901) fix(activities): an undo of a picture's marks that drops a person needs a new confirmation (#899) — complete
- `om-auto-sec-report-pr pr:900` — [#900](https://github.com/wladku/Vereino/pull/900) fix(activities): undoing a picture upload deletes it and releases its bytes (#898) — complete
- `om-auto-sec-report-pr pr:909` — [#909](https://github.com/wladku/Vereino/pull/909) fix(qa): wait for the media-query re-render before the reflow check (#908) — complete
- `om-auto-sec-report-pr pr:907` — [#907](https://github.com/wladku/Vereino/pull/907) feat(club_core): maskable icon, theme colour and navigation preload for the installed app (#906) — complete
- `om-auto-sec-report-pr pr:905` — [#905](https://github.com/wladku/Vereino/pull/905) feat(enrolment): trial session for an applicant (#801, phase 4) — complete
- `om-auto-sec-report-pr pr:904` — [#904](https://github.com/wladku/Vereino/pull/904) fix(ops): the mail DNS check and runbook follow Resend's CNAME records — complete

### 2026-11-27

- `om-auto-sec-report-pr pr:897` — [#897](https://github.com/wladku/Vereino/pull/897) feat(activities): photos and graphics on club events, public only with consent (E30-S03, #872) — complete
- `om-auto-sec-report-pr pr:902` — [#902](https://github.com/wladku/Vereino/pull/902) fix(deps): refresh hono, @hono/node-server, fast-uri and nodemailer to patched releases (#741) — complete
- `om-auto-sec-report-pr pr:891` — [#891](https://github.com/wladku/Vereino/pull/891) feat(enrolment): accept an application, freed places and season changes (#800, phase 3) — complete
- `om-auto-sec-report-pr pr:893` — [#893](https://github.com/wladku/Vereino/pull/893) fix(ci): drop the runner's Microsoft apt source before playwright --with-deps (#889) — complete
- `om-auto-sec-report-pr pr:885` — [#885](https://github.com/wladku/Vereino/pull/885) docs(specs): amend foundation primitives phase A2 and mark it implemented (#857) — complete
- `om-auto-sec-report-pr pr:884` — [#884](https://github.com/wladku/Vereino/pull/884) feat(payments): one invariants heartbeat ping per sweep run with the count of failing clubs (#852) — complete
- `om-auto-sec-report-pr pr:883` — [#883](https://github.com/wladku/Vereino/pull/883) feat(training): back-office outline pages and the outline list's part filter (#847) — complete
- `om-auto-sec-report-pr pr:844` — [#844](https://github.com/wladku/Vereino/pull/844) fix(foundation): refuse oversized Facebook deletion bodies before reading them (#833) — complete
- `om-auto-sec-report-pr pr:896` — [#896](https://github.com/wladku/Vereino/pull/896) feat(people): guardian's image consent with history (E30-S02, #871) — complete
- `om-auto-sec-report-pr pr:890` — [#890](https://github.com/wladku/Vereino/pull/890) feat(enrolment): group sign-up QR code for coaches (#869) — complete
- `om-auto-sec-report-pr pr:861` — [#861](https://github.com/wladku/Vereino/pull/861) docs(specs): spec close-out V — tick built criteria with evidence, link every gap (#842) — complete
- `om-auto-sec-report-pr pr:882` — [#882](https://github.com/wladku/Vereino/pull/882) feat(club_core): installable web app with the club's name and logo (#873) — complete
- `om-auto-sec-report-pr pr:860` — [#860](https://github.com/wladku/Vereino/pull/860) test(training): scan the outline editor and session card with axe in light and dark mode (#846) — complete
- `om-auto-sec-report-pr pr:840` — [#840](https://github.com/wladku/Vereino/pull/840) feat(foundation): pin Facebook Graph API v26.0 (#832) — complete
- `om-auto-sec-report-pr pr:892` — [#892](https://github.com/wladku/Vereino/pull/892) fix(people): members change their password in the phone app (#876) — complete
- `om-auto-sec-report-pr pr:886` — [#886](https://github.com/wladku/Vereino/pull/886) docs(sdlc): amend merge-throughput targets per owner decision (#858) — complete
- `om-auto-sec-report-pr pr:895` — [#895](https://github.com/wladku/Vereino/pull/895) feat(foundation): staff who connected Google sign in only with Google (E25-S02b, #841) — complete
- `om-auto-sec-report-pr pr:888` — [#888](https://github.com/wladku/Vereino/pull/888) feat(people): personal invitation links and QR codes for guardians (#868) — complete
- `om-auto-sec-report-pr pr:881` — [#881](https://github.com/wladku/Vereino/pull/881) docs(club_core): deleted club's queued jobs end on their own; TEST-M07 asserts cache entries (#850) — complete
- `om-auto-sec-report-pr pr:814` — [#814](https://github.com/wladku/Vereino/pull/814) feat(foundation): Enterprise overlay build, conditional loading and demo module (#713) — complete
- `om-auto-sec-report-pr pr:880` — [#880](https://github.com/wladku/Vereino/pull/880) docs(specs): amend AC-M08/AC-M09 of many clubs to the cell model (#851) — complete
- `om-auto-sec-report-pr pr:878` — [#878](https://github.com/wladku/Vereino/pull/878) docs(qa): Polish review sheet addendum for strings added since the sheet (AC-N11, #603) — complete
- `om-auto-sec-report-pr pr:877` — [#877](https://github.com/wladku/Vereino/pull/877) docs(specs): event photos and graphics with the guardian's image consent (E30-S01) — complete
- `om-auto-sec-report-pr pr:864` — [#864](https://github.com/wladku/Vereino/pull/864) docs(brief): refresh after the first club presentation (D-044, D-045) — complete
- `om-auto-sec-report-pr pr:863` — [#863](https://github.com/wladku/Vereino/pull/863) test(foundation): cover the state-store-down 503 and the admin sign-in methods (#848) — complete
- `om-auto-sec-report-pr pr:862` — [#862](https://github.com/wladku/Vereino/pull/862) test(foundation): TEST-PW01 covers user creation and every profile refusal; ASVS V6.1.2, V6.2.12 (#845) — complete
- `om-auto-sec-report-pr pr:854` — [#854](https://github.com/wladku/Vereino/pull/854) docs(qa): manual QA scenarios for everything merged since 22 November (#843) — complete
- `om-auto-sec-report-pr pr:837` — [#837](https://github.com/wladku/Vereino/pull/837) feat(activities): declarations in Vereino on the phone for section coordinators (#819) — complete
- `om-auto-sec-report-pr pr:879` — [#879](https://github.com/wladku/Vereino/pull/879) docs(lessons): record the app lint heap limit and verify #874 on main — complete
- `om-auto-sec-report-pr pr:875` — [#875](https://github.com/wladku/Vereino/pull/875) docs(specs): personal invitation link and QR code for guardians (#868) — complete
- `om-auto-sec-report-pr pr:831` — [#831](https://github.com/wladku/Vereino/pull/831) feat(foundation): staff second factor — e-mail code, Google-only sign-in and reset (#736, phase 1) — complete
- `om-auto-sec-report-pr pr:835` — [#835](https://github.com/wladku/Vereino/pull/835) feat(ci): run trusted heavy jobs on self-hosted runners behind CI_SELF_HOSTED (#834) — complete

### Excluded

- #952, #933, #932, #931, #921 — run logs only (`.ai/runs/`).
