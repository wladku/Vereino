# Security report — merges since 6 December 2026 (#1944)

Window: **2026-12-06 → 2026-12-25** (base: `main`, analysis ref `7eee7848f`) · Units analyzed: 383 PRs (308 with code, configuration, CI or tests; 75 docs-only) · Carried over from the previous report: 13 (#1188–#1206, analysed in `docs/compliance/sec-report-since-2026-11-29.md` up to `fe029a07`) · Excluded: 1 (the previous report itself, #1226) · Merged into other bases: 0 · Residue past `--max-units`: 0 (cap raised to cover the whole window, as #1944 asks)
Partial or failed units: none.

The repository is public, so this report follows the `withhold-live` disclosure policy. A finding exploitable on `main` appears only as a placeholder (severity and OWASP category), and its detail went to the owner in the private run summary only, as #1944 asks. Severity names follow the skill: blocker = critical, major = high, minor = medium. Analysis was static (code on `main` plus each PR's diff); nothing was run against a live system. The private Enterprise package was not visible, so findings that depend on it are marked inconclusive.

## Executive summary

- **Total findings: 0 blocker, 0 major (high), 13 minor (medium), 32 nit, 496 info; 3 withheld** (W-5, W-6, W-7; all minor).
- **Top OWASP categories (minor and above):** A09 Security Logging and Monitoring Failures (4, personal data in the audit log, all under #1664), A04 Insecure Design (3), A01 Broken Access Control (2), A07 Identification and Authentication Failures (2), A02 (1), A08 (1).
- **Owner's focus areas:**
  - **New routes and scopes:** every new route of the window takes tenant and organization from the session, declares features per method, re-checks the club grant (`club_admin`, `treasurer`, coach of the group, section coordinator, guardian of the ward) on the server and answers a cross-club id with 404. No finding lets one club read or change another club's data.
  - **Invitations and personal links:** links are 256-bit, stored as hashes, rate-limited per address and per token, answer one uniform refusal, and the pages send `no-store` and `no-referrer`. The fix of W-4 (#1259, PR #1292) closes the reported case. Two withheld minor findings sit on this path (W-6, W-7).
  - **Public pages and framing:** the public document text, section pages and the new frameable and public-host route seams (#1905, #1925) narrow through the approved D-024 slug lookup and fail closed; no module registers a frameable route yet.
  - **Calendar feed (#1829):** hashed token, constant-time compare, host-first club narrowing, uniform 404, escaped ICS text, `no-store`/`no-referrer`, deletion on departure and club deletion. Gap: the feed address survives a password change and "sign out everywhere" (#1954).
  - **Imports (fixture import, person import, paste):** scope from the session, grant re-checked on the server, file size, row and cell caps before parsing; formula injection neutralised in CSV exports. The undo deletes only rows the import created, in the caller's club.
  - **Module seams:** new DI seams (`clubCore.frameableRoute.*`, `clubCore.publicHostRoute.*`, the generic sessions/attendance read, `groups.directory`, `enrolment.publicFinder.read`) rely on the caller to authorize; none has an unsafe caller on `main` today. Several subscribers still fall back to the event payload's scope (nit, all modules).
- **Earlier findings confirmed fixed in this window:** W-3 (#1222, PR #1293), W-4 (#1259, PR #1292 — reported case), #1233–#1242, #1260/#1287, #1265, #1282.
- **Riskiest remaining area:** erasure completeness. Personal free text still survives an anonymisation in the audit log (#1664) and in contract notes (#1955), and two data exports miss rows that erasure deletes (nits in #1658 and #1704).

## Filed issues

Each confirmed medium-or-higher finding that may be public has its own issue (labelled `security`), or joins an open issue that already covers it. The three withheld findings carry no public issue: their detail went to the owner in the private run summary.

| Issue | Severity | OWASP | Finding | Found in | `cezar` |
|---|---|---|---|---|---|
| — | Minor | A02 | withheld — W-5 | #1248 | — |
| — | Minor | A04 | withheld — W-6 | #1292 | — |
| — | Minor | A07 | withheld — W-7 | #1906 | — |
| #1954 | Minor | A07 | a personal calendar feed survives a password change and sign out everywhere | #1829 | no (spec decision) |
| #1955 | Minor | A04 | anonymising a person leaves the free text on their contracts | #1889 | yes |
| #1956 | Minor | A08 | release-please gets the broad `MERGE_TRAIN_TOKEN` | #1751 | no (secrets and settings) |
| #1957 | Minor | A01 | the tenant prefix deny compares paths case-sensitively (defence in depth, Enterprise) | #1745 | yes |
| #1958 | Minor | A01 | club administrators get the platform `customers` and `feature_toggles` grants through the `admin` role (Enterprise) | #1739 | no (private package) |
| #1664 | Minor | A09 | `facilities.rental_series.cancel_from` stores the cancellation reason as redo input (non-undoable, no `replayable: false`) — new to #1664, [comment](https://github.com/wladku/Vereino/issues/1664#issuecomment-8060975159) | #1295 | (open issue) |
| #1664 | Minor | A09 | `facilities.rentals.update` keeps billing and contact data as redo input | #1294 | (open issue) |
| #1664 | Minor | A09 | leave settlement confirm/waive keep the free-text reason | #1519 | (open issue) |
| #1664 | Minor | A09 | absence notes stored as redo input from 2026-12-11 to 2026-12-16 (old rows) | #1424 | (open issue) |
| #1664 | Minor | A04 | snapshots and pre-fix redo inputs of person commands outlive anonymisation | #1667 | (open issue) |

Nits are not filed; each one stays in its fragment below with a fix direction.

## Consolidated next steps — go deeper

Deduplicated from the per-unit lists below and ordered by expected impact (the full per-unit lists stay in each fragment). Exactly one is **[recommended]**.

- **[recommended]** Fix the three withheld findings (W-5, W-6, W-7) from the owner's private hand-off, then re-run `om-auto-sec-report-pr` on each fixing PR — two of them sit on the account activation path that every new family goes through.
- Settle one revocation rule for every long-lived personal link (calendar feeds, push subscriptions, rental and order links) against password change, reset, sign out everywhere and blocking (#1954).
- Sweep erasure and access requests together: list every free-text column about a person across modules, check that a departure erase reaches each one, and that each module's data-export contributor returns what its erase deletes (#1955, #1664; nits in #1658, #1704, #1521).
- Audit how the rate limiter resolves the client address behind the production proxy — every per-address limit on the sessionless routes depends on it (nit in #1735).
- Review the private Enterprise package together with the app's feature deny and overlay modules (#1957, #1958; inconclusive parts of #1612, #1739, #1745, #1825).
- Split `MERGE_TRAIN_TOKEN` by consumer and check the GitHub environment rules (`staging`, `production`, `enterprise-staging`, `google-play*`) against `docs/ops/github-settings.md` (#1956).
- Decide which sessionless token-link writes a read-only (lapsed) club still accepts (declaration answers, invitation activation, rental cancellation) — info in #1613 and #1255.
- Audit the subscribers that fall back to the event payload's tenant and organization, and decide one repository rule (nits in #1431, #1519, #1943).
- Review the first PR that registers a frameable route (`clubCore.frameableRoute.*`) or a public host route (`clubCore.publicHostRoute.*`).

## Risk heatmap

| OWASP category | Blocker | Major | Minor | Nit | Notes |
|---|---|---|---|---|---|
| A01 Broken Access Control | 0 | 0 | 2 | 7 | both minor are defence in depth on Enterprise builds; cross-club isolation held everywhere |
| A02 Cryptographic Failures | 0 | 0 | 1 | 0 | withheld (W-5) |
| A03 Injection | 0 | 0 | 0 | 1 | ICS, CSV and public notes escaped; one link filter missing on a field the API already restricts |
| A04 Insecure Design | 0 | 0 | 3 | 12 | erasure gaps; one withheld (W-6) |
| A05 Security Misconfiguration | 0 | 0 | 0 | 3 | docs and settings notes |
| A06 Vulnerable and Outdated Components | 0 | 0 | 0 | 1 | exact resolutions block future patches |
| A07 Identification and Authentication Failures | 0 | 0 | 2 | 3 | calendar feed revocation; one withheld (W-7) |
| A08 Software and Data Integrity Failures | 0 | 0 | 1 | 0 | release-please token scope |
| A09 Security Logging and Monitoring Failures | 0 | 0 | 4 | 2 | personal data in the audit log (#1664) |
| A10 Server-Side Request Forgery | 0 | 0 | 0 | 0 | no new outbound fetch of user-supplied URLs |

Withheld findings count in their row; the notes never describe them.

## Deep vectors — coverage matrix

Abbreviated to the vectors that surfaced a risk or stayed inconclusive; every unit's full table is in its fragment below.

| Vector | Units | Outcome |
|---|---|---|
| Withheld vectors | #1248, #1292, #1906 | risk surfaced · withheld |
| Long-lived link revocation | #1829 | risk surfaced |
| Erasure completeness | #1889, #1667, #1521 | risk surfaced |
| Personal data in audit redo input | #1294, #1295, #1424, #1519 | risk surfaced |
| Access-request completeness | #1658, #1704 | risk surfaced (nit) |
| Third-party action token scope | #1751 | risk surfaced |
| Case-sensitive path deny | #1745 | risk surfaced |
| Platform default grants to the `admin` role | #1739 | risk surfaced (inconclusive without the Enterprise package) |
| Shared fallback rate-limit key | #1735 | risk surfaced (nit) |
| Payload-scope fallback in subscribers | #1431, #1519, #1943 | risk surfaced (nit) |
| Caller-authorized DI seams | #1659, #1863, #1905, #1925 | inconclusive (no caller yet) |
| Enterprise-only behaviour | #1612, #1739, #1745, #1825 | inconclusive (private package) |

## Per-unit findings

Every fragment as written by its unit, newest merge first. A few fragments were reworded before publishing so that they point at no withheld weakness.


## PR #1935 — feat(people): the coordinator's bulk sheet names the club office's families as the reason (#1934)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1921` — the count this wording explains.

UI wording only (`people/components/club/CoordinatorBulkInvite.tsx` and catalogues); no route, read or permission changed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New server surface | not applicable | component text only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1921` — the held-back count the text names.
- `om-auto-sec-report-pr pr:1865` — the coordinator send.
- None further for this change.

## PR #1943 — feat(activities): families get a notice when their child is called up (#1928)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none.
- Recommended next run: audit of the repo-wide subscriber pattern that falls back to payload scope — one rule for all persistent subscribers.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/subscribers/squad-notices.ts:31`

- **What:** the subscriber takes the scope from the event context and falls back to the payload's `tenantId`/`organizationId` when the context has none; the event is emitted only by `activities.squads.set` after commit with the trusted scope, and every read in `services/squad-notices.ts` (session, guardians, user ids, notifications) is narrowed to that scope.
- **Why:** not exploitable (no external emitter), but it departs from "never trust payload scope"; the same fallback exists in many subscribers (e.g. `facilities/subscribers/*`, `payments/subscribers/*`).
- **Fix:** if hardened, refuse a payload whose scope differs from the context's and drop the fallback in one repo-wide change.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/squad-notices.ts:47`

- **What:** recipients are the child's own account and the guardians active on the session's date, resolved in the session's scope; the added ids were validated as roster participants by the command and the removed ids come from stored squad rows; a session that started or is not planned sends nothing; one notice per (kind, session, person, send) under an advisory lock and the notification group key.
- **Why:** no notice reaches another family or club, and a redelivered event tells nobody twice.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/lib/squads.ts`

- **What:** notice and push texts carry only the child's first name and the session's day and time (no surname, no place), in-app plus push category `attendance`, no e-mail (Q-SQ03); the push allow-list entries are validated by `web_push` before use and unit-tested for allowed parameters.
- **Why:** lock-screen pushes expose minimal personal data.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Recipients limited to the child's guardians/own account | covered | active guardians on the session date, scoped |
| Cross-club fan-out | covered | every read narrowed to the event scope |
| Payload scope trust in subscriber | covered | context wins; fallback is defence-in-depth note (info) |
| Replay / duplicate delivery | covered | group key + advisory lock |
| Personal data on lock screen / push | covered | first name, date, time only |
| Notification link target | covered | relative `/club/occurrences/{id}`, page re-checks access |

**Next steps — go deeper**

- **[recommended]** Audit every persistent subscriber that falls back to payload scope (`ctx.tenantId ?? parsed.data.tenantId`) — one repo-wide rule instead of per-subscriber judgement.
- Audit `web_push` allow-list validation of entries registered as plain DI values — a module could register an entry with personal parameters if the validator is lenient.

## PR #1942 — test(foundation): the runner holds the OAuth fake's port for the whole run (#1939)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit.

### [Info] A05 Security Misconfiguration — `packages/app/scripts/vereino-oauth-fake-relay.mjs:51`

- Test tooling only: a TCP relay bound to `127.0.0.1` (never all interfaces) on an OS-picked port, forwarding to the port the OAuth fake registers in a file inside the runner's `mkdtemp` state directory (owner-only); with no registered target it closes the connection. It runs only in the `test` mode of the ephemeral runner. The app accepts the overridden provider endpoints only over `https:` or loopback `http:` (`foundation/lib/identity.ts`), so the test variables cannot point a production instance at an arbitrary host. The fake client ids and secrets are fixed test strings, not real credentials.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Listener exposed beyond loopback | covered | bound to 127.0.0.1 |
| Target file tampering on a shared runner | covered | inside a 0700 `mkdtemp` directory |
| Provider endpoint override reaching production | covered | https-or-loopback rule in `identity.ts` |
| Secrets in CI | covered | fixed fake values only |

**Next steps — go deeper**

- **[recommended]** None specific; keep the relay out of any `start` mode used for agent browser checks (it is today).
- Audit self-hosted runner isolation between concurrent jobs (#1238 covered Docker state; loopback ports are shared per host).
- No further run of this skill needed for this unit.

## PR #1941 — test(lifts): TEST-LF14 matches the hidden values, not 600 in random ids (#1940)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A01 Broken Access Control — `packages/app/.ai/qa/tests/lifts/TEST-LF14-transport-tab.spec.ts`

- **What:** The leak assertion now matches the hidden values themselves (both phones with or without separators and the pickup places) instead of a bare `600`; it stays as strict as before on what matters and stops failing on random ids — the pattern PR #1851 should have used (see its fragment).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Weakened leak assertion | covered | stronger, value-shaped pattern |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1933 — feat(activities): the coach sends a match squad; families, lifts and the calendar see it (#1927)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 5 findings: 0 blocker, 0 major, 0 minor, 0 nit, 5 info; 0 withheld.
- Top OWASP categories: A01, A04, A09. Deep vectors surfaced: none (one data-minimisation note on the sender pointer).
- Recommended next run: `om-auto-sec-report-pr pr:1943` — the call-up notices are the squad's only fan-out to families and push devices.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/api/occurrences/[id]/squad/route.ts:15`

- **What:** `GET|PUT …/occurrences/{id}/squad` require `activities.coach`; the server then applies the check-off grants (`assertInScope` in `services/squad-read.ts:25`, `authorizeScoped` with a pessimistic row lock in `commands/squads.ts:82`), the session is loaded in the session's tenant and organization (another club's id answers 404), the path `id` overrides any body `id`, and every sent person must be a participant of the session's group on its date (422 naming only the sent ids back).
- **Why:** a guardian, a coach of another group or another club cannot read or set a squad; the cross-club probes in `inventory/activities.json` cover both methods and a foreign person id.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/calendar.ts:535`

- **What:** families see other children of a squad session only through the existing consent rule (`share_presence_with_guardians_at`, first and last name), now narrowed further to the squad (`calledUpAmong`); `calledUp` is computed only for the caller's own concerned persons and is left out of the token calendar feed (`services/calendar.ts:455`).
- **Why:** the squad does not widen what a guardian sees about other children; it can only shrink it.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/commands/squads.ts:207`

- **What:** `activities.squads.set` is not undoable and its audit entry is `replayable: false` with ids and counts only; the `activities.squad.sent` payload carries ids only.
- **Why:** no personal data reaches `action_logs.command_payload` (the AGENTS.md rule is met).

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/lib/club-tables.ts:27`

- **What:** both new `tenant_id` tables (`activities_squads`, `activities_squad_members`) are in `ACTIVITIES_CLUB_TABLES`; the person data export lists the subject's own call-ups and the departure erase deletes them (`services/departure-contribution.ts:330`).
- **Why:** club export/deletion and GDPR export/erasure reach the new data.
- **Fix:** none needed; note that `activities_squads.sent_by_user_id` / `sent_by_person_id` (`data/entities.ts:1315`) of a departed sender stay as bare id pointers to the anonymised record, like the other `*_by_person_id` columns of the module — acceptable, mention it if the erasure policy ever requires clearing actor pointers.

### [Info] A01 Broken Access Control — `packages/app/src/modules/lifts/services/session.ts:81`

- **What:** the lifts circle narrows through the read-only DI seam `lifts.calledUp` (registered by `activities`, scoped reads only) and keeps families who already hold an offer, request or seat, read from the lifts tables in the same scope.
- **Why:** the seam crosses modules by DI without ORM relations and widens nothing beyond the session's roster.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side grant check (coach of group, coordinator, club admin) | covered | check-off grants in read and command |
| Cross-club id replay (session, person) | covered | scoped load → 404; foreign person → 422 with sent ids only |
| Mass assignment / body overrides path id | covered | `{ ...body, id }`, strict-enough zod body (≤500 ids, 1–60 by rule) |
| TOCTOU on concurrent first send | covered | row lock + partial unique index → 409 |
| Guardians seeing other children | covered | consent rule unchanged, narrowed to squad |
| Calendar feed leakage | covered | `calledUp` omitted from feed |
| Audit payload personal data | covered | `replayable: false`, ids/counts |
| New tables in club tables / export / erasure | covered | listed; export + erase present |
| Client 403 toast | covered | `OWN_FORBIDDEN_STATE` on the squad read |
| Cache headers | covered | `private, no-store` on both methods |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1943` — the notice subscriber decides which accounts learn about a child's call-up.
- Audit the `activities.squads` DI consumers once phase 3 (reserves, withdraw) lands — new readers of squad membership must keep the consent narrowing.
- Audit the module's departure erase for actor-pointer columns (`*_by_person_id`, `*_by_user_id`) against the erasure policy — one consistent rule rather than per-table choices.

## PR #1938 — feat(people): "Start of the club" shows a Families invited step (#1936)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1864` — the contributor and route this step extends.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/start-steps-contributor.ts:49`

- **What:** The new families step reads guardianships, persons (id, user id and life-cycle fields only — no e-mail decrypted) and account states in the club scope passed by `club_core`, and returns one boolean step state.
- **Why:** Covered; nothing personal leaves the contributor and the route stays `club_core.manage`.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read | covered | club scope in every query |
| Personal data in the answer | covered | booleans only |
| Encrypted columns | covered | no e-mail read |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1864` — the contributor and its route.
- Audit the `clubStartSteps.<module>` contributors as a set for any that return names or ids.
- `om-auto-sec-report-pr pr:1865` — the families counter whose rule this step reuses.

## PR #1921 — feat(people): the coordinator sees how many families wait for the administrator (#1902)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1865` — the coordinator reach this count is computed from.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/lib/bulk-invitations.ts:240`

- **What:** The preview now adds `heldForAdministrator`, a single number of guardians in the coordinator's own selection whom the IL-D03 rule leaves to the club administrator and who have no account yet; no names, ids or reasons, always 0 for the administrator, read only from rows already in the caller's reach.
- **Why:** Covered; an aggregate over the caller's own sections, approved in the spec, reveals no person.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope of the count | covered | only rows of the caller's reach |
| Disclosure through aggregates | covered | one count, no per-person reason |
| Feature/ACL metadata | covered | unchanged route metadata |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1865` — the reach and per-account re-check of the coordinator send.
- `om-auto-sec-report-pr pr:1292` — the shared reach rules.
- Audit the coordinator's `/club` sheet for any per-person field beyond names and children's first names.

## PR #1929 — test(people): TEST-FI06 screenshots the widget after the dashboard settles (#1926)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — test-only: waits for the dashboard to settle before a screenshot.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Weakened security assertion | covered | no refusal, isolation or leak assertion relaxed |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1906 — fix(people): a changed login e-mail of an invited account gets the club invitation link (#1897)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 1 .ai/tmp/om-auto-sec-report-pr/withheld/pr-1906-2026-12-25.md -->

- 2 findings: 0 blocker, 0 major, 1 minor, 0 nit, 1 info; 1 withheld.
- Top OWASP categories: A07, A05. Deep vectors surfaced: risk surfaced | withheld.
- Recommended next run: see the private hand-off — the follow-up belongs to the withheld finding.

The change itself narrows the e-mail: an invited account's new login address now gets the club's own invitation with a fresh personal link, the request host is checked before any link is made, and the update stays `club_admin`-only, version-checked and `replayable: false` (#1664). The removed helper had no other consumer.

### [Minor] A07 Identification and Authentication Failures — withheld

Details withheld for private disclosure: this weakness is live on the base branch. No location is published until it is fixed.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/foundation/lib/email-link-origin.ts:14`

- The request-host check (club's own origin plus the platform's exact allow-list) now runs before any personal link is issued on this path too; a refused host leaves the `invite_email_failed` warning and no link. Covered.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Withheld vector | risk surfaced | withheld |
| Host header builds the e-mail link | covered | link base from the club record |
| Origin allow-list before link creation | covered | checked first; refusal is a warning only |
| Cross-club id answers 404 | covered | `authorizeScoped` under `club_admin` |
| Personal data in audit payload | covered | `replayable: false`, flags-only context |
| Concurrency / version check | covered | `updated_at` lock on the person |

**Next steps — go deeper**

- **[recommended]** Follow the private hand-off of the withheld finding (location and fix direction in the local withheld file).
- `om-auto-sec-report-pr pr:1906 --deep-scan` — widen the sweep beyond the touched areas once the withheld finding is fixed.
- `om-auto-sec-report-pr pr:1333` — the origin check this path reuses.

## PR #1931 — feat(activities): undo of a fixture import — phase 2 (#1870)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A01. Deep vectors surfaced: lost update on undo.
- Recommended next run: `om-auto-sec-report-pr pr:1933` — match squads landed after this undo and add a state the undo does not consider.

### [Nit] A04 Insecure Design — `packages/app/src/modules/activities/commands/fixtures.ts:321`

- **What:** The undo puts every touched session back to its `before` time, place and venue after checking only that it is still `planned`; it does not compare the session with the import's `after` values or its `updatedAt`.
- **Why:** A coach's or coordinator's later hand edit of that session is silently overwritten and families get a second "moved" notice — an integrity problem for the club's own data, not a cross-club or privilege issue.
- **Fix:** Add an `edited_since` blocker when the session no longer matches the snapshot's `after` fields (or its `updatedAt` moved), as the created matches already block on attendance and score.
- **Apply elsewhere:** None found.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/api/fixtures/commit/route.ts:86`

- **What:** The undo accepts only the caller's own `done` import in the caller's tenant and organization and answers one uniform 422 for any other token; the command's `authorizeReplay` then re-checks the coordinator / club administrator grant on the team as it is now; the created-match deletion is limited to ids from the server-written snapshot, still alive, in scope and of the snapshot's group (`commands/fixtures.ts:415-418`); `GET ?groupId=` returns only the caller's own last import, `private, no-store`.
- **Why:** No path reaches another club's rows or another user's import.
- **Fix:** None required.
- **Apply elsewhere:** None found.

### [Info] Out of scope (not OWASP) — `packages/app/src/modules/activities/lib/fixture-import.ts:538`

- **What:** The undo blockers are attendance, score, completed and not planned; a created match whose squad was sent (match call-up, #1933, merged later) is not listed as a blocker.
- **Why:** Families who received a call-up may see the match vanish; data consistency only, no privilege or scope impact.
- **Fix:** Consider a `squad` blocker or confirm the deletion subscribers withdraw the call-up.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Undo token ownership and scope | covered | actor, tenant, organization and command id compared before `commandBus.undo` |
| Cross-club token oracle | covered | uniform 422 `activities_reference_invalid` |
| Re-authorization on replay | covered | `authorizeImportReplay` with current grants |
| Undo reaching rows outside the import | covered | ids from the audit snapshot only, read in scope, group checked |
| Lost update on touched sessions | risk surfaced | nit above |
| Audit `command_payload` personal data | covered | `redoInput` group id only; no redo |
| Caching of the undo token | covered | `private, no-store` on GET |
| Isolation probe for the new GET | covered | `inventory/activities.json` updated |
| New tables | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1933` — squads add notice and lift state that the undo's deletion path does not consider.
- Audit the platform `actionLogService.findByUndoToken` lookup for token entropy and expiry, since this route exposes it to every coordinator.
- Audit every other `commandBus.undo` route in Vereino modules for the same own-actor and scope check (the groups bulk move is the named precedent).

## PR #1923 — fix(club): not-found states of member pages get a heading and one look (#1910)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: Audit which member routes answer 403 vs 404 for an in-club record the caller may not see.

### [Info] A01 Broken Access Control — `packages/ui/src/member/member-not-found.tsx:18`

- **What:** `MemberNotFound` is presentational: it renders catalog texts as React text for the states the pages already had (`not_found`, `forbidden`/`not_yours`); which state shows is still decided by the server's 404/403, and a record of another club keeps answering 404 (D-034), so no new existence signal is added.
- **Why:** No change to authorization or to what an id from another club reveals.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Existence oracle (404 vs 403) | covered | unchanged server answers; cross-club stays 404 |
| XSS | covered | catalog strings as text nodes |

**Next steps — go deeper**

- **[recommended]** Audit the group, thread and outline routes that feed the `forbidden` state — confirm 403 appears only for records of the caller's own club (ISSUE-628 probes).

## PR #1920 — fix(training): show the outline view filter as a segmented control (#1911)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none (presentation-only change to one client component and its test).
- Recommended next run: `om-auto-sec-report-pr pr:1281` — the list's server-side ordering and scope, which this view filter drives.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New server surface | not applicable | client component only |
| XSS in rendered labels | covered | i18n strings rendered as React text |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1281` — server ordering and filters behind the views.

## PR #1925 — feat(club_core): per-route framing seam with an origin allow-list (#1895)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A05, A04. Deep vectors surfaced: none live (no module declares an embeddable route on `main`).
- Recommended next run: `om-auto-sec-report-pr pr:<first PR that registers a clubCore.frameableRoute.*>` — the seam is only as safe as the first resolver that answers origins from the request.

### [Info] A05 Security Misconfiguration — `packages/app/src/proxy.ts:303`

- **What:** Framing stays closed by default: every path outside `/embed` keeps `X-Frame-Options: SAMEORIGIN` from the config (`packages/app/next.config.ts:87`, negative-lookahead source) and from the proxy, the CSP keeps `frame-ancestors 'self'`, and an `/embed` request gets foreign origins only from a registered declaration whose answer passes `frameAncestorOrigins` (`packages/core/src/frame-policy.ts:66`: https only, exact origin, no wildcard/keyword/path, max 32, the whole list refused on one bad entry, 2 s timeout, any failure keeps `SAMEORIGIN`).
- **Why:** Good fail-closed design; no module registers a declaration on `main` (`packages/app/src/modules/club_core/services/frameable-routes.ts:5`), so nothing is embeddable today.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/lib/frameable-routes.ts:148`

- **What:** The declaration receives the raw `Host` header and a request container; the seam leaves it to each module to map the host to a club only through the approved D-024 lookup and to read the allowed origins in that club's scope.
- **Why:** A future resolver that trusted the `Host` header or read origins without narrowing could let one club's allow-list frame another club's embed page (clickjacking of a club page).
- **Fix:** When the first declaration lands, review it against this rule; consider adding a helper that hands the declaration an already-narrowed club scope instead of the raw header.

### [Info] A04 Insecure Design — `packages/core/src/frame-policy.ts:87`

- **What:** Any anonymous request under `/embed/...` makes the proxy call the installed resolver, which builds a request container (`packages/app/src/modules/club_core/di.ts:99`) even when no declaration covers the path.
- **Why:** A small amplification of anonymous page requests (container per request, bounded by the 2 s timeout); not a vulnerability.
- **Fix:** Short-circuit in the resolver when no declaration is registered (cache the declaration list per process).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Clickjacking (`X-Frame-Options` / `frame-ancestors`) | covered | default `SAMEORIGIN`; config + proxy both send it outside `/embed` |
| Origin allow-list strictness | covered | exact https origin, no wildcard, list refused as a whole |
| Fail closed on resolver error / timeout | covered | empty list keeps `SAMEORIGIN` |
| Encoded `/embed` path read differently by config and proxy | covered | proxy sends `SAMEORIGIN` on every page it answers |
| Static-extension paths under `/embed` skip the proxy | covered | config CSP still sends `frame-ancestors 'self'` |
| Host header trusted by a declaration | inconclusive (next step) | no declaration exists yet |
| Anonymous DoS amplification | risk surfaced | info only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:<first PR that registers a clubCore.frameableRoute.*>` — check its resolver narrows the host through the D-024 lookup and reads only that club's allow-list.
- Audit the CSP the proxy builds for `/embed` pages (`createContentSecurityPolicyRequestHeaders`) once a page is embeddable: cookies with `SameSite` and state-changing actions inside a framed page.
- `om-auto-sec-report-pr pr:1905` — the sibling host-to-path seam has the same "module decides from the raw host" shape.

## PR #1918 — feat(activities): a guardian sees each child's next session on Today after setting the password (#1901)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit — UI and pure logic over the existing member calendar read.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/lib/club-today.ts:33`

- **What:** `splitTodaySessions` now lists each concerned person's next session from the data the existing member calendar read already returns for the caller's own concerned persons; the widget renders it as React text and relative session links; no route, auth flow or reset-token handling changed (the password page and sign-in stay the platform's).
- **Why:** nothing new is read or exposed; the Today tile shows only the guardian's own children.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New data exposure on Today | covered | same calendar read, own persons only |
| XSS in place / names | covered | React text rendering, no raw HTML |
| Auth flow change after password set | not applicable | platform reset unchanged |

**Next steps — go deeper**

- **[recommended]** Audit the invitation → reset → sign-in path (`/club/i/{token}` to `/reset/{token}`) for token lifetime and referrer headers after the redirect — the issue walked it but changed nothing there.

## PR #1924 — test(foundation): account of a tenant that holds no club is invited, passes the second factor and opens the backend (#1894)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A07. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A07 Identification and Authentication Failures — `packages/app/.ai/qa/tests/foundation/ISSUE-1894-no-club-tenant-account.spec.ts`

- **What:** Proves that an account of a non-club tenant (library/operator shape) created through `foundation` accounts gets the invitation and must pass the second factor (`foundation.second_factor.required`) before the backend opens; the probe builds the tenant through platform helpers in a child process, test-only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Second factor for non-club staff | covered | asserted end to end |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1922 — feat(people): empty invitation lists on the phone say why and what to do next (#1900)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1865` — the routes these empty states sit on.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/lib/invitation-empty-reasons.ts:1`

- **What:** A pure helper picks an empty-state reason from counts the client already received; no new route, read or field.
- **Why:** UI-only; nothing changes who can read what.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New server surface | not applicable | client and pure helper only |
| Disclosure in empty states | covered | reasons derived from the caller's own counts |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1865` — the coordinator routes behind the screen.
- `om-auto-sec-report-pr pr:1921` — the held-back count shown here.
- None further for this UI change.

## PR #1915 — fix(lifts): a coordinator's session page makes no refused lifts read (#1908)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: Audit the lifts occurrence route's eligibility check — this PR only changes when the client asks.

### [Info] A01 Broken Access Control — `packages/app/src/modules/lifts/lib/session-section.ts:19`

- **What:** `sessionLiftsTarget` makes the session-lifts widget skip its read for a section coordinator who is not on the session; the server route still answers 404 for a caller not eligible under REQ-LF06, so the change is client-side only and narrows, never widens, what is requested.
- **Why:** Keeps `/club` pages free of refused reads (#483) without moving any authorization to the client.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Client-only gating replacing server checks | covered | server eligibility unchanged |
| Cross-club id | not applicable | no route changed |

**Next steps — go deeper**

- **[recommended]** Audit `packages/app/src/modules/lifts/api/occurrences` — confirm REQ-LF06 eligibility (guardian of a minor participant, participant, staff) and 404 for other clubs on every method.
- `om-auto-sec-report-pr pr:1318` — the other lifts change in the window.

## PR #1889 — feat(club_core): free-text notes on contracts (#1879)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 1 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A09, A02. Deep vectors surfaced: erasure does not reach the new free-text column.
- Recommended next run: `om-auto-sec-report-pr pr:1889 --deep-scan` — every module's free-text columns about a person against the departure `erase` contributors.

### [Minor] A04 Insecure Design — `packages/app/src/modules/club_core/services/departure-contribution.ts:132`

- **What:** The `club_core` departure contributor has no `erase` step, so a person's anonymisation leaves their contracts' encrypted `terms` and the new free-text `notes` in place; the PR's run log states this is unchanged ("no contract erasure exists").
- **Why:** Notes are free text that may name or describe the coach (or a third person); after anonymisation they stay readable to the club administrator, linked to the anonymised person's id, which defeats the erasure for this column (GDPR Art. 17) — not exploitable by another club or a guest.
- **Fix:** Add an `erase` to `people.departure.club_core` that clears `notes` (and decides on `terms`) of the person's contracts in the erasure's transaction, as other contributors do.
- **Apply elsewhere:**
  - None found in the touched area (institution `notes` are not about a person record).

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/club_core/commands/contracts.ts:214`

- **What:** Create and update store no raw input in `command_payload.__redoInput` (`contractCreateRedoProjection`, `contractUpdateRedoProjection` = id only) and redo rebuilds from `snapshotAfter`, following the `command-input-with-secrets-is-not-replayable` rule; the notes still live in the encrypted audit snapshots, which is the general open issue #1664 (anonymisation leaves personal data in the audit log).

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/club_core/encryption.ts:24`

- **What:** `notes` joins the contract encryption map next to `terms` (no hash sibling, no search index), is capped at 4000 characters, and is included in the person's data export (`packages/app/src/modules/club_core/lib/data-export.ts:48`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Personal data encrypted at rest | covered | encryption map entry |
| Raw input in audit `command_payload` | covered | id-only redo projection |
| Personal data in audit snapshots | risk surfaced | tracked as #1664 |
| Erasure reaches the new column | risk surfaced | no contract `erase` (minor) |
| Data export includes the column | covered | decrypted in the export |
| Input size limits | covered | 4000 characters |
| Mass assignment | covered | strict validators; party and kind fixed on update |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1889 --deep-scan` — list every free-text column about a person and check a departure `erase` reaches it.
- Follow #1664 for the audit snapshot part of the contract notes.
- Audit contract read routes for coach self-view: confirm notes written by the office are not shown to the coach unless intended.

## PR #1919 — feat(people): preview the invitation e-mail before the bulk send (#1899)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A03, A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1884` — the real invitation e-mail and sender this preview mirrors.

### [Info] A03 Injection — `packages/app/src/modules/foundation/lib/invitation-copy.ts:22`

- **What:** The e-mail copy moved into one pure function shared by the sent e-mail and the preview; the only variable is the club name, and the preview dialog renders the parts as React text (no raw-HTML sink in `people/components/InvitationEmailPreviewDialog.tsx`).
- **Why:** Covered; a club name with markup is shown as text and the sent e-mail keeps its existing escaping.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A01 Broken Access Control — the `foundation` account service

- **What:** `memberInvitationPreview` reads only the club's name and language and the instance's default sender address; it is answered inside the existing `GET /api/people/invitations/bulk` (feature-gated, session scope) and creates no account, link or delivery.
- **Why:** Covered; the sender address it reveals to staff is the public `From` of every club e-mail.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS / template injection | covered | text rendering, fixed catalogue keys |
| Scope of the preview read | covered | session scope, club name only |
| Side effects on GET | covered | none |
| Secrets in response | covered | no token or link in the preview |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1884` — the sent invitation e-mail, its link and header sanitizing.
- Audit `senderWithDisplayName` callers for header injection through club names — one sanitizer guards every club e-mail.
- `om-auto-sec-report-pr pr:1856` — the route that carries the preview.

## PR #1917 — feat(enrolment): public finder read contract with the section's discipline and place ids (#1891)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1917 --deep-scan` — once the first consumer of `read(ctx)` lands, check that it passes a scope from the approved slug lookup.

### [Info] A01 Broken Access Control — `packages/app/src/modules/enrolment/services/public-finder.ts:51`

- **What:** The new stable read contract `enrolment.publicFinder.read(ctx)` takes the tenant and organization from its caller's `ctx` and has no caller yet; it relies on every future consumer passing a scope that came from the D-024 slug lookup (or the caller's own session).
- **Why:** A future consumer that builds `ctx` from request input would list another club's public groups; today the data returned is limited to what the club's public pages already publish, so the impact would be low.
- **Fix:** Keep the contract comment, and review the first consumer for the scope source; optionally note the rule in `BACKWARD_COMPATIBILITY.md` next to the new row.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/services/directory.ts:342`

- **What:** Place ids are published only after `club_core` confirms each place is live, active, with a public calendar and slug, inside the scope, and only while the club publishes `places_calendar`; the activities `groupPlaceIds` read is scope-filtered and gated on the schedule block.
- **Why:** Unpublished places (e.g. a private venue) are not exposed through the finder.
- **Fix:** None needed; keep the double gate.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read | covered | sections, targets, places and series all carry the frame scope |
| Public endpoint derives scope from the slug | covered | `club_core` passes the scope of its slug lookup to the block provider |
| Data minimisation (no unpublished data) | covered | public, active groups only; places filtered by `publishedPlaceIds` |
| New sessionless route / rate limit | not applicable | no new route |
| Contract stability for other modules | inconclusive (next step) | no consumer yet |
| Injection / uploads / SSRF | not applicable | read only, no outbound fetch |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1917 --deep-scan` — re-run when the first consumer of `enrolment.publicFinder.read` is merged to confirm its scope source.
- Audit `club_core/services/public-blocks.ts` providers for any block that reads beyond the public sections passed in — the finder now aggregates three providers.
- `om-auto-sec-report-pr pr:1679` — the youngest-first ordering change touches the same finder path.

## PR #1916 — fix(activities): Today's session cards name the group and the section once (#1907)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — a display-text change (`activities/lib/session-title.ts` `sessionGroupLine`) with no data, route or access change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Data exposure / access | not applicable | text composition of already-loaded fields |
| XSS | covered | React text rendering |

**Next steps — go deeper**

- **[recommended]** None specific; covered by the batch's Today/calendar steps.

## PR #1914 — fix(activities): a cancelled session shows no Expected state, no declaration kind and no lifts (#1909)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: none needed — UI-only change.

### [Info] A04 Insecure Design — `packages/app/src/modules/lifts/widgets/injection/session-lifts/widget.client.tsx:7`

- **What:** the lifts widget now renders nothing on a cancelled session, which is a UI-only hide; the server already refuses lift writes on a session that is not planned or has started (`lifts/commands/shared.ts:167`, `sessionOpen` in `lifts/lib/rules.ts:88`).
- **Why:** hiding is not the control, and the server-side control exists, so no gap.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| UI-only gate without server check | covered | server refuses `lifts_session_closed` |
| Club spot widget making refused calls | covered | renders nothing before any read when cancelled |

**Next steps — go deeper**

- **[recommended]** None specific; lifts access was reviewed with PR #1933.

## PR #1913 — feat(club_core): optional legal form of the organiser in the club settings (#1896)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1913 --deep-scan` — only if the legal form is later rendered on public pages or documents.

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/club_core/lib/settings.ts:143`

- **What:** `organiserLegalForm` is a closed enum (`z.enum(ORGANISER_LEGAL_FORMS).nullable()`) in the strict settings patch schema, re-checked on read (`isOrganiserLegalForm`) and on undo; it is stored and shown only in the administrator's settings form, with labels from i18n keys, not the stored value.
- **Why:** No free text, no injection path, no mass assignment; the column is on the existing `club_core_club_settings` table (no new tenant table).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Mass assignment in settings PUT | covered | strict schema, enum |
| Stored XSS | not applicable | enum value, rendered through i18n keys |
| New tenant table in club-tables | not applicable | column on existing table |
| Audit payload personal data | not applicable | organisation fact, not personal data |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1913 --deep-scan` — only when a later PR renders the legal form on public pages or generated documents.
- `om-auto-sec-report-pr pr:1742` — the other settings field added in the window.

## PR #1890 — docs(help): help pages for administrators, coaches and guardians, linked from "Start of the club" (#1877)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1854` — the start-checklist route and widget this links from.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/club_core/lib/start-checklist.ts:96`

- The widget links a fixed external help index on the code host (`CLUB_HELP_BASE`), chosen only from the locale (`pl` or `en`), opened with `rel="noopener noreferrer"`; no user value reaches the URL. The help pages describe the documented flows (48-hour invitation link, password setup) and hold no secrets, hostnames or personal data. If the repository is private, club staff get a sign-in page instead of help — a usability, not a security, issue.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Open redirect / href injection | covered | constant base, locale-only switch |
| Reverse tabnabbing / referrer leak | covered | `noopener noreferrer` |
| Secrets in docs | covered | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1854` — new start-checklist API route and its club-admin gating.
- Check that the help pages' stated invitation lifetime matches the code.
- Review the help docs again when they gain screenshots (personal data in images).

## PR #1912 — docs(qa): phone UX review round 3 — coach, guardian and coordinator paths (#1903)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1912` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `qa review`
- Phone UX review of coach, guardian and coordinator paths: no secrets, hostnames or personal data in the text; findings are UX only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1905 — feat(club_core): host-to-path seam for a module's public pages (#1893)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none live (no module declares a host pattern on `main`).
- Recommended next run: `om-auto-sec-report-pr pr:<first PR that registers a clubCore.publicHostRoute.*>` — its `isValidSlug` and target pages decide what an arbitrary host can render.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/lib/public-host-routes.ts:106`

- **What:** The seam is narrow by construction: only a host that `requestHost` classifies as `unknown` (not a club, not the instance, club domain configured) is considered; the declared domain may not be the club domain; the slug must be one DNS label; the path prefix may not take a reserved first segment (`api`, `backend`, `club`, `p`, `login`, `reset`, `start`, …); only a literal `true` from `isValidSlug` opens a host, and a refusal or a throw answers 404. The mapped path goes through the normal frontend catch-all (`packages/app/src/app/(frontend)/[...slug]/page.tsx:70`), so the target page keeps its own auth metadata.
- **Why:** A club host or a session can never be re-routed by this seam; nothing is declared on `main`.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/services/request-public-host.ts:213`

- **What:** Every page request on an `unknown` host bootstraps and builds a request container to read the declarations, even when none is registered.
- **Why:** Anonymous requests with made-up hosts cost a container each; a small amplification, no data exposure.
- **Fix:** Cache the (empty) declaration list per process, as the API catch-all does for `apiRequestGuard`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Host header injection re-routing a club host | covered | only `unknown` hosts are considered |
| Reserved app paths reachable through a declared prefix | covered | `RESERVED_PATH_SEGMENTS` checked at boot |
| Path traversal in the mapped path | covered | literal segments matched by the route manifest |
| Truthy-but-not-true slug answer | covered | only `=== true` opens |
| Auth on the mapped page | covered | catch-all applies the page's own guards |
| Anonymous DoS amplification | risk surfaced | info only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:<first PR that registers a clubCore.publicHostRoute.*>` — review its slug validator (system-scope read must follow an approved lookup) and its pages.
- `om-auto-sec-report-pr pr:1925` — the sibling framing seam, same "module decides" pattern.
- Audit `requestHost` (`packages/app/src/modules/club_core/lib/club-host.ts`) for port and trailing-dot handling, since both seams rely on its `unknown` verdict.

## PR #1904 — feat(enterprise-switch): register the municipality_view module id with an overlay fixture stub (#1892)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: audit of the private Enterprise module(s) `municipality_view`: their routes, deny entries and isolation inventory.

### [Info] A01 Broken Access Control — `packages/app/src/modules.ts:169`

- Registers the Enterprise module id(s) `municipality_view` inside the `enterprise-switch` block, plus a public CI fixture stub with no entities, routes, pages or features. A public build is unchanged. The real modules ship from the private `@vereino/enterprise` package, so their routes, scope handling, `lib/club-tables.ts` entries and cross-club probes are outside this public review.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New routes reachable in public build | not applicable | build-time switch off |
| New module code | inconclusive (next step) | private package |

**Next steps — go deeper**

- **[recommended]** Audit the private module(s) `municipality_view` in the Enterprise repository (routes, scope, tenant deny, isolation inventory).
- `om-auto-sec-report-pr pr:1745`: the deny seam those modules rely on.
- Audit the overlay CI job to confirm it runs `route-isolation:check --modules-root` against the real package before an image is built.

## PR #1887 — docs(analysis): one synthetic walkthrough of the onboarding flow, E53 + E54 (#1880)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1887` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `synthetic walkthrough (personas, transcripts)`
- Personas are synthetic and tagged by source (`[INTERVIEW]`, `[ASSUMPTION]`); the text holds no real person, e-mail or phone. The E53 objection "fear of mailing a hundred families by mistake" feeds the bulk-invite design (preview, cap per hour), which is a safe direction.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1862 — feat(activities): fixture template import with preview, re-import and conflicts — phase 1 (#1853)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none (file parsing, scope and audit paths covered).
- Recommended next run: `om-auto-sec-report-pr pr:1931` — the undo of this import is the only path that deletes and moves sessions from an audit snapshot.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/services/fixture-import.ts:454`

- **What:** `previewHash` is an unkeyed SHA-256 over row stamps the client can compute itself, so it is a staleness check, not an integrity token; the commit trusts nothing from the client because every row is re-read, re-classified and re-checked for conflicts on the server under the schedule lock (`commands/fixtures.ts:162-170`).
- **Why:** No consequence today; a future change that skips the server re-classification "because the hash matched" would turn it into a tamperable control.
- **Fix:** Keep the comment-level contract that the hash is never an authorization or integrity signal.
- **Apply elsewhere:** None found.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/api/fixtures/commit/route.ts:166`

- **What:** The commit route creates missing opponents through `groups.external_teams.create` before the import command runs; the platform feature of that module's own route (`groups.manage`) is not checked here, but the command itself runs `authorizeScoped` with the dictionary write kinds (club administrator, coordinator), and the route first passes `authorizedTeam` (coordinator of the team's section or club administrator).
- **Why:** Same population can already write opponents; up to 200 names per request are created outside the import transaction and stay when the import then fails (each audited).
- **Fix:** None required; if the dictionary ever narrows its writers, the import must narrow with it.
- **Apply elsewhere:** None found.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/api/fixtures/preview/route.ts:134`

- **What:** The upload uses the bounded `attachmentService.readUploadForm`, the file size is rechecked, the format is decided by magic bytes, and the shared reader (`packages/core/src/import-sheet/file.ts:46`) caps size, rows, columns, cell length, zip entries and uncompressed bytes; the template download is a header-only CSV built from the catalog (no formula surface); no export of imported values exists.
- **Why:** Authenticated preview and commit have no per-user rate limit; each call classifies up to 200 rows and runs the conflict provider — a cost bounded by the caps and limited to staff with `activities.manage`.
- **Fix:** None required now; consider the shared per-user limiter if imports become a frequent target.
- **Apply elsewhere:** None found.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/commands/fixtures.ts:166`

- **What:** A 409 `fixture_conflict` lists the conflicting sessions (activity names and group ids of other teams) and booking blocks with their `reason`, inside the caller's own club only (shared `findConflicts` shape used by every session edit).
- **Why:** A coordinator of one section sees names and booking reasons of other sections' slots; same-club, existing pattern, not a cross-club leak.
- **Fix:** None required; keep booking `reason` free of personal data in the facilities module.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant/organization from session | covered | `trustedScopeOf(ctx)` in both routes; the command takes scope from `authorizeScoped` |
| Cross-club group id answers 404 | covered | `fixtureTeam` reads in scope; `fixture_group_not_found`; isolation probes added to `inventory/activities.json` |
| Cross-club place id | covered | `assertBookablePlace` in scope before the file is read |
| Club-grant check on server | covered | `assertInScope` with coordinator / club administrator kinds, re-run in the command |
| Per-method feature metadata | covered | `activities.manage` on GET/POST of both routes and on the page |
| Upload type, size, archive bombs | covered | magic bytes, 5 MB, 200 rows, zip entry and uncompressed caps in the shared reader |
| CSV/formula injection | not applicable | no export of imported values; template is header only |
| XSS of imported names | covered | rendered by React; calendar feed escapes text (`lib/calendar-feed.ts:150`) |
| Mass assignment | covered | `fixtureCommitSchema` is strict; rows strict and length-bounded |
| Audit `command_payload` personal data | covered | `redoInput` holds the group id only; snapshot holds ids, times and fixture keys (club/team names, no person data) |
| New `tenant_id` table in club-tables | not applicable | one column and a partial unique index on an existing table, index keyed by organization |
| TOCTOU between preview and commit | covered | re-classification and conflict check under `lockSchedule`; unique index violation maps to 409 |
| Error messages leaking data | covered | same-club conflict details only (info above) |
| Rate limits | covered | authenticated staff route; bounded cost (info above) |
| SSRF / redirects | not applicable | no outbound fetch, no redirect |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1931` — the undo deletes and moves sessions from the audit snapshot; check it can never reach rows outside the import.
- Audit the shared import reader `packages/core/src/import-sheet/` for XML entity handling and shared-string table limits in the XLSX path — every import now relies on it.
- Audit facilities booking `reason` text for personal data, since session conflict bodies expose it to every planner of the club.

## PR #1898 — feat(payments): "Start of the club" payments steps — fees and online payment, optional (#1845)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed beyond the club start checklist's own unit.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/services/start-steps-contributor.ts:17`

- **What:** the `clubStartSteps.payments` contributor counts the club's fees and reads the Stripe key summary in the scope `club_core` passes; only booleans leave it.
- **Why:** its only caller, `GET /api/club_core/start-checklist`, requires `club_core.manage` and takes the scope from the session (`trustedScopeOf`); no key material is exposed.
- **Fix:** none needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Module seam scope | covered | session scope from the `club_core` route |
| Secret exposure | covered | booleans only; the summary itself holds last four characters |
| Caching | covered | route answers `private, no-store` |

**Next steps — go deeper**

- **[recommended]** Audit all `clubStartSteps.<module>` contributors together for anything beyond booleans leaving their module.
- None further for this unit.

## PR #1886 — docs(specs): decision D-071 and spec for the coach's match call-up (#1878)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1886` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `D-071 and spec, Security section`
- Call-up spec: scope from the session, club B ids answer 404 (D-034), roster check on candidates, version check on replay, 409 on concurrency, ids only in events and audit. "Not called up" is a child fact limited to guardians, child and staff; other guardians see only called-up names under the R15 consent. Design is sound; keep the consent check on the server (response shape), as the attendance list does.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1885 — docs(upstream): draft the comment on open-mercato#13025 for the missing sendEmail message id (#1876)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1885` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `upstream draft`
- Draft comment on a platform issue (missing provider message id for `sendEmail`). Text holds no secret, tenant data or address; it only describes the gap.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1882 — feat(activities): "My units" links each session to its session page (#1874)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit — UI-only link, no route or contract change.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/components/coach-units-client.tsx:153`

- **What:** Each listed session becomes a `next/link` to `/club/occurrences/{id}` built from the report's own occurrence id with `encodeURIComponent`; the link grants nothing, and the session page applies its own server-side checks, so a coach sees on that page only what its route already allows.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Open redirect via built href | not applicable | fixed relative path, id from server data, encoded |
| New data exposure | not applicable | no new fields read; same report response |
| Access to the linked page | covered | session page route keeps its own checks |

**Next steps — go deeper**

- **[recommended]** Audit `/club/occurrences/[id]` for what a coach who only covered one session (substitution, trip) may read after the session has ended — the new link makes that page one tap away from "My units".
- Audit `countCoachUnits` (`packages/app/src/modules/activities/lib/coach-units.ts`) for sessions of other coaches leaking into a coach's list through handed-over roles.
- `om-auto-sec-report-pr pr:1933` — match squads add data to the same session page.

## PR #1865 — feat(people): joined counter per group and the coordinator's bulk invitation — phase 2 (#1847)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: grant widening keyed on an input field (defence in depth).
- Recommended next run: `om-auto-sec-report-pr pr:1292` — the coordinator's reach re-check reuses the share-reach rules of the personal invitation link.

### [Nit] A01 Broken Access Control — the `people` account commands

- **What:** `people.persons.create_account` widens the allowed grants from `club_admin` to `club_admin` + `coordinator` when its raw input carries `bulk: true`, so the authorization mode is chosen by an input field rather than by the calling command.
- **Why:** Today the only HTTP caller forces `bulk: undefined` (`api/persons/[id]/account/route.ts:34`) and the coordinator path still re-checks the reach, so nothing is reachable; a future caller that spreads a request body into the input would hand a coordinator the account creation with a caller-chosen login e-mail.
- **Fix:** Pass the bulk mode through the command context or a separate internal command id that no route can name, instead of an input field.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/api/invitations/summary/route.ts:13`

- **What:** The new `GET /api/people/invitations/summary` declares `requireAuth` + `people.invitations.share`, takes the scope from the session, computes the reach from the session's grants (`shareReach`) and answers counts per group only — no name, e-mail or phone — with `cache-control: no-store` and a capped page size.
- **Why:** Covered; a group or section of another club yields an empty list and the route has its probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/people.json:605`.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/lib/bulk-invitations.ts:226`

- **What:** `bulkReach` gives a coordinator only the coordinated sections and never derives a reach from a coach grant; the new feature `people.invitations.bulk` is granted to the coordinator role and asserted absent from coach and member in `packages/core/src/__tests__/roles.test.mjs:142`; each account the coordinator sends is re-authorized row-locked in the session's club and answers 404 like an unknown id when outside the reach.
- **Why:** Covered at the design level (Q-FI01, IL-D03); one shared reach rule this path reuses is reviewed in the unit of PR #1292.
- **Fix:** None needed here.
- **Apply elsewhere:** None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/widgets/dashboard/families-joined/widget.ts:1`

- **What:** The joined-counter widget and the coordinator's `/club` sheet read only the two routes above; the client never decides who may be invited, the server recomputes the plan at send time.
- **Why:** Covered.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read/write | covered | trusted scope in counter and plan |
| Cross-club id replay | covered | empty list / `not_in_plan`; inventory probes present |
| Feature/ACL metadata per method | covered | both routes |
| Role-name spoofing | covered | grants from `scopeContract`, features from roles catalogue |
| Wildcard grants reaching non-admin roles | covered | coach and member assert the feature absent |
| Coordinator reach re-check | risk surfaced | withheld |
| Grant mode chosen by input | risk surfaced | nit above, not reachable today |
| Personal data in responses / audit | covered | counts only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1292` — the reach rules the coordinator send depends on.
- `om-auto-sec-report-pr pr:1921` — the held-back count shown to the coordinator.
- Audit `people.persons.create_account` for a context-based bulk mode — removes the input-keyed grant widening.

## PR #1881 — docs(specs): spec close-outs, round 2 (#1875)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A01 Broken Access Control — `.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md`

- **What:** The calendar feed spec's security acceptance criteria (same 404 for unknown/revoked/expired/foreign-host tokens, 429 limits, no token in logs, cross-club tests, feed ends on block/anonymisation/club restriction) are ticked with named integration tests; AC-CF01 stays open for a manual staging check. The remaining edits are status lines and archive moves.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Spec security criteria evidenced | covered | tests named per criterion |

**Next steps — go deeper**

- **[recommended]** None in this batch; the feed itself belongs to the module batch.

## PR #1871 — fix(ci): twelve integration shards on a table averaged over eight runs (#1868)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — shard count and duration table only; the self-hosted `runs-on` expression is unchanged.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Self-hosted runner trust | covered | expression unchanged (`ci-runners:check`) |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1888 — chore(monorepo): relicense the core to FSL-1.1-ALv2 (D-063)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none specific — licence texts and manifest fields only.

### [Info] A06 Vulnerable and Outdated Components — `scripts/check-licenses.mjs:181`

- **What:** The licence and forbidden-package guards changed only in comments; their logic and allowlist are unchanged, and the updated unit test still asserts that a third-party AGPL dependency fails while the repository's own (now FSL-1.1-ALv2) workspaces pass.
- **Why:** The supply-chain licence gate is not weakened by the relicensing.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Guard scripts weakened | covered | comment-only changes; test still rejects AGPL deps |
| Forbidden package guard | covered | logic unchanged |
| Secrets / CI | not applicable | no CI or env change |

**Next steps — go deeper**

- **[recommended]** None security-specific; confirm the Enterprise overlay fixture's licence field stays in the licence check's walk.
- Keep `check-licenses` and `check-forbidden-packages` under `yarn guard` protection.
- No further run needed for this unit.

## PR #1884 — fix(people): send the invitation again as the club's e-mail with a 7-day personal link (#1872)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A07, A03. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1866` — the reminder job issues the same 7-day links without a staff action.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/people/lib/invitation-links.ts:16`

- **What:** "Send the invitation again" now e-mails a 7-day personal invitation link instead of the platform's 60-minute reset link; the activation bearer lifetime grows from one hour to seven days.
- **Why:** a forwarded or leaked e-mail stays usable for longer; mitigated because reissue revokes every earlier link of the person (`issueInvitationLink`, REQ-IL05), the link ends once the account is active, and the lifetime is the owner-approved DD-FI10 value.
- **Fix:** none required; keep the per-account (3 / 5 min) and per-administrator (20 / h) limits, which this PR keeps.
- **Apply elsewhere:** None found.

### [Info] A01 Broken Access Control — the `foundation` account service

- **What:** `sendInvitationAgain` re-reads the user inside the caller's trusted scope (`scope_denied` otherwise); the command derives the scope from the session (`trustedScopeOf`), checks the request origin before any link is made (`assertLinkRequestOrigin`, line 427, #1329), and the raw token never enters the command result or audit context. Covered.

### [Info] A03 Injection — `packages/core/src/club-url.ts:99`

- **What:** the club name (set by the club's own administrator) now reaches the e-mail subject and the `From` display name; `senderWithDisplayName` strips control characters and quotes the name (no header injection) and the body is rendered by React (escaped). Covered.

### [Info] A07 Identification and Authentication Failures — the `foundation` account service

- **What:** a login e-mail change of an invited account (`people.persons.update_account`) still sends the platform's 60-minute reset e-mail, as the PR states; not a weakness, only two activation paths with different lifetimes to keep in mind when auditing revocation.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope from session, not payload | covered | `trustedScopeOf` + `authorizeAccountTarget` |
| Origin check before link creation | covered | 403 `origin_rejected` first |
| Revocation of earlier links | covered | reissue revokes earlier links and started setup links |
| Token in logs / audit / response | covered | raw token only in the e-mail |
| Mail header / HTML injection via club name | covered | sanitized display name, React body |
| Rate limits | covered | per account and per administrator, unchanged |
| Personal data in audit `command_payload` | covered | input is a person id |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1866` — automated reminders issue the same link without a staff action; check scope and opt-out.
- `om-auto-sec-report-pr pr:1856` — the bulk invitation path sends many such links at once.
- Audit the 60-minute reset path of `people.persons.update_account` against the new 7-day path for consistent revocation.

## PR #1883 — fix(activities): an absence-note read logs the session or group, never the notice id (#1873)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A09. Deep vectors surfaced: access-log reference integrity.
- Recommended next run: `om-auto-sec-report-pr pr:1821` — the guardian-contacts read shares the same access log and reference columns.

### [Nit] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/services/absence-notices.ts:454`

- **What:** The session reference of a staff note read still comes first from the caller's optional `occurrenceId` query parameter (`packages/app/src/modules/activities/api/absence-notices/[id]/route.ts:22`), which is only checked to be a uuid and is written to `activities_contact_access_log.occurrence_id` without checking that the session exists in the club, belongs to the notice's person or is one the reader was in.
- **Why:** A staff reader who may already read the note can make the access-log row (the record a person gets on an access request) name an unrelated session; the read itself is still logged with actor, role and notice id, so it is a log-integrity gap, not a hidden read. Pre-existing, but this PR set out to make the reference true and left this source unchecked.
- **Fix:** Use the query `occurrenceId` only when it names a session of the caller's club in which the notice's person was a participant (or the notice's own session), else fall through to the notice session or the granting group.
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/services/guardian-contacts.ts` — same pattern, different context — worth a look — the other `auditedRead` caller; confirm its reference columns come from scoped rows, not request input.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/absence-notices.ts:463`

- **What:** When no true session or group reference exists, the note is returned as `null` instead of being read unlogged; the "never read without its log row" invariant holds and fails closed. Grants (`noticeAccess` → `assertInScope`) and the tenant/organization scope from `trustedScopeOf` are unchanged; a notice of another club still answers 404.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/lib/absence-notices.ts`

- **What:** The pure chooser `noteReadReference` never names the notice id and is unit-tested; the person's data export already maps `group_id` rows (#1821), so the export no longer lists a read "in a session" that does not exist.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant/organization from session | covered | `trustedScopeOf(ctx)` in the route |
| Cross-club notice id | covered | `findOne` with scope → 404 |
| Grant check before note read | covered | `noticeAccess` runs before any read |
| Read without audit row | covered | returns `note: null` when no reference |
| Access-log reference from request input | risk surfaced | nit above (staff-only, own club) |
| Cache headers | covered | `private, no-store` on GET |
| Personal data in audit payload | not applicable | read path, no command payload |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1821` — confirm the guardian-contacts read fills its access-log references only from scoped rows.
- Audit every `auditedRead` caller for request-supplied reference ids reaching `activities_contact_access_log`.
- Audit the person data export of `activities_contact_access_log` for rows whose session or group was later deleted (dangling references shown to the person).

## PR #1864 — feat(people): "Start of the club" people steps — families, coaches, first coach sign-in (#1844)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1938` — extends the same contributor with account states.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/start-steps-contributor.ts:94`

- **What:** The `clubStartSteps.people` contributor reads in the scope `club_core` passes from the session (route `club_core/api/start-checklist/route.ts:15`, `club_core.manage`), reaches group memberships only through the optional `groups.directory` seam, and returns booleans only — no name, id or sign-in time leaves.
- **Why:** Covered; module seam keeps the "no cross-module table" rule and leaks nothing beyond step states.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — the `foundation` account service

- **What:** `activeAccountSignIns` (used by the coach step) loads every user of the organization with the password-hash column to compute the account state in memory, filtered by tenant and organization.
- **Why:** Scope is correct; the hash stays server-side, but loading it for a boolean widens what a later logging mistake could expose and grows with club size.
- **Fix:** Select a computed "has password" flag (or filter to the coach user ids) instead of the hash column when convenient.
- **Apply elsewhere:**
  - the `foundation` account service — same pattern, different context — worth a look — `accountStates` reads the hash for the same reason, bounded by ids.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read | covered | trusted club scope from `club_core` |
| Module seam trust | covered | optional DI, booleans out |
| Feature/ACL metadata | covered | `club_core.manage` on the route |
| Sensitive columns loaded | covered | server-side only; info above |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1938` — the families invited step on the same contributor.
- Audit the `clubStartSteps.<module>` contributors as a set for any that return names or ids.
- `om-auto-sec-report-pr pr:1865` — the families counter the step mirrors.

## PR #1869 — fix(ui): keep row buttons disabled until the refresh brings new lock tokens (#1867)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit — client-only change.

### [Info] A04 Insecure Design — `packages/app/src/modules/lifts/components/SessionLifts.tsx:129`

- **What:** The change only keeps buttons disabled (a ref guard) until the refresh brings new `updatedAt` lock tokens in the session page, lifts and guardianships panels; the server's optimistic-lock 409 on a stale version is unchanged and remains the real guard, so a direct API call gains nothing.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Double submit / TOCTOU | covered | server keeps version check (409); client now avoids spurious 409s |
| Authorization change | not applicable | no route or command touched |
| Error disclosure | not applicable | flash messages unchanged |

**Next steps — go deeper**

- **[recommended]** Audit the lifts request actions (`lifts` commands) for concurrent accept/withdraw on the same seat without a row lock — a double-booked seat is the integrity risk the UI guard only masks.
- Audit `GuardianshipsPanel` writes (`people` guardianship commands) for server-side checks on ending a guardianship of another club's person.
- Re-run on `packages/app/.ai/qa/tests/people/ISSUE-1867-quick-second-click-lock-tokens.spec.ts` only if the version-check contract changes.

## PR #1866 — feat(people,club_core): one reminder to families who have not joined after N days (E53-S04, #1848)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Top OWASP categories: A07, A01, A09. Deep vectors surfaced: activation link delivered to a contact address that may differ from the login.
- Recommended next run: `om-auto-sec-report-pr pr:1884` — the same 7-day personal link is issued there from a staff action.

### [Nit] A07 Identification and Authentication Failures — `packages/app/src/modules/people/services/invitation-reminders.ts:90`

- **What:** The reminder sends a fresh account-activation link (set-password through the personal invitation link) to the person's contact e-mail when one is set, and to the login e-mail only otherwise, while the first invitation went to the login e-mail.
- **Why:** When staff later changed the contact e-mail, the activation of the invited account goes to an address that was never verified as the login; whoever holds that mailbox can set the password. Only staff who may edit a person's contact data can steer it, so it is not a cross-club or guest attack.
- **Fix:** Send the activation link to the login e-mail of the invited account (or require both to match), and keep the contact e-mail for notices that carry no credential.
- **Apply elsewhere:**
  - `packages/app/src/modules/people/services/audience.ts:159` — same pattern, different context — worth a look — the shared contact resolver prefers the contact e-mail for every module's mail; check other mails that carry a token.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/commands/jobs.ts:644`

- **What:** `people.invitations.remind` accepts only the `system_job` grant of the organization its context names (`authorizeJob`), runs per club through the club job sweep or the shell-only CLI, and is off in production unless `VEREINO_INVITATION_REMINDERS=on`; the new job key is in `lib/club-jobs.ts`.
- **Why:** Covered; no route reaches it and every read is in the found club's scope.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/people/emails/templates.ts:463`

- **What:** The raw token reaches the e-mail only as the delivery secret (wiped by the dispatch at its final state), earlier links of the person are revoked when the new one is issued, the one-reminder rule is enforced by a unique `(organization_id, idempotency_key)` dispatch key, and a job-issued link is marked by a null `created_by_user_id` (migration makes the column nullable; the table already sits in `lib/club-tables.ts`).
- **Why:** Covered; the token is never logged or written to the audit entry, which holds counts only.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/lib/settings.ts:257`

- **What:** The new club setting `invitationReminderDays` is validated 0–30 in the schema and by a database check constraint, and is written only through the club settings command.
- **Why:** Covered.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Background job scope | covered | `system_job` of the named organization; per-club run |
| Signed URLs and magic links | covered | 7-day link, earlier links revoked, token only as delivery secret |
| Link delivered to unverified address | risk surfaced | nit above |
| Idempotency of the reminder | covered | unique dispatch key, link rolled back on a lost race |
| Production switch fail-closed | covered | off unless `on`; off counts only |
| New `tenant_id` table | not applicable | only a column change on listed tables |
| Personal data in logs / audit | covered | counts only |
| Migration safety | covered | additive, `lock_timeout`, reversible |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1884` — staff-issued 7-day link and the foundation invitation seam.
- Audit every mail that carries a credential (`/club/i/`, set-password, handoff) for which address it uses — contact vs login.
- `om-auto-sec-report-pr pr:1292` — who may take a personal link; the reminder issues the same kind of link.

## PR #1863 — feat(payments,groups,communication): generic seams II PC-5 to PC-8 for an Enterprise module (#1860)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 5 findings: 0 blocker, 0 major, 0 minor, 1 nit, 4 info; 0 withheld.
- Top OWASP categories: A01, A09. Deep vectors surfaced: seam trusts the caller's scope (defence in depth only).
- Recommended next run: `om-auto-sec-report-pr pr:<first PR that registers a thread scope provider or resolves payments.externalCollections>` — the seams are dormant on `main`; their real risk lands with the first consumer.

### [Nit] A01 Broken Access Control — `packages/app/src/modules/payments/services/external-collections.ts:83`

- **What:** The three new DI seams (`payments.externalCollections.record`, `payments.chargesOfGroups`, `groups.activeParticipantNames`) copy `tenantId`/`organizationId` from the scope argument without asserting that both are present, well-formed ids; the "must be trusted scope" rule lives only in comments.
- **Why:** A future consumer that passes an incomplete or payload-derived scope is not refused at the seam, so a money-writing seam (receipt number, charge status) relies entirely on every caller being correct.
- **Fix:** Fail closed at each seam entry (both ids required UUIDs, else an internal error), as the thread scope context does through the command's trusted scope.
- **Apply elsewhere:**
  - `packages/app/src/modules/payments/services/charges-of-groups.ts:41` — same pattern, same risk — names and amounts of a group's charges.
  - `packages/app/src/modules/groups/services/active-participant-names.ts:34` — same pattern, same risk — participant names.

### [Info] A01 Broken Access Control — `packages/app/src/modules/communication/api/shared.ts:51`

- The thread routes moved from `requireFeatures` metadata to handler checks (`builtInFeatureRefusal` / `threadFeatureRefusal`). Reviewed on `main`: every method (`GET/POST threads`, `GET threads/{id}`, `replies`, `read`, `deliveries`, `PATCH/DELETE messages/{id}`) checks the feature before any other answer except for a live module-scope thread of the caller's own organization (`threadScopeTypeOf` filters tenant + organization, `data/queries.ts:293`); the read model and every command then require the provider's access (`services/threads.ts:446`, `commands/threads.ts:168`), and an unregistered scope answers 403 `scope_denied`. No provider is registered on `main`, so the module-scope path is dormant. Residual: a feature-less member can distinguish a module-scope thread id of their own club (403 `scope_denied`) from others (feature 403) — same-club only.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/payments/services/external-collections.ts:17`

- `externalCollections.record` books a payment (and a `KP` receipt number) without a `payments` audit entry; the calling module is told to log it. A consumer that forgets leaves a money movement visible only as the payment row and the `payments.payment.recorded` event. Worth a review gate on the first consumer.

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/payments/encryption.ts:24`

- The new `collector_label` (may name a person outside the club) is encrypted at rest and reaches existing clubs through the pre-deploy map sync; the columns sit on `payments_payments`, already in `payments/lib/club-tables.ts:8`, so export/delete cover them. Erasure of a club person does not touch it by design (the collector is not a club person).

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/communication/commands/threads.ts:488`

- The new `communication.threads.create_in_scope` command (subject and body are free text) returns `replayable: false`, so its input stays out of `action_logs.command_payload` (AGENTS.md rule, #1664 class).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature-flag / ACL bypass after metadata change | covered | handler checks on every thread route; built-in threads answer as before |
| Scope keys on every read/write | covered | thread scope type read and provider context use the session/command scope |
| Shared registries keyed without scope | covered | provider registry keyed by type only; provider receives trusted scope |
| Fail closed on provider answers | covered | only literal `true` grants; post needs read (`lib/thread-scopes.ts:62`) |
| Cross-club participants | covered | provider participants filtered to persons of the club (`participantsAmong`) |
| Seam caller scope trust | risk surfaced | nit above |
| TOCTOU on money flow | covered | charge row lock + numbering lock in one transaction |
| Personal data in audit payload | covered | `replayable: false` |
| New tenant table / club-tables | not applicable | only new columns on an existing listed table |
| Cross-club 404 / isolation inventory | not applicable | no new route path; existing probes cover the changed routes |
| Migration | covered | additive nullable columns + index, no backfill |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:<first consumer of the PC-5…PC-8 seams>` — the provider's `access` decides read/post without any `communication.*` feature, so the first provider is the real access-control surface.
- Audit every DI seam that takes a `scope` argument (`payments`, `groups`, `people` directory services) for a fail-closed scope assertion — one shared helper would remove the nit class.
- `om-auto-sec-report-pr pr:1863 --deep-scan` — confirm no other route relies on the removed `requireFeatures` metadata (e.g. page or feature-deny tooling that reads route metadata).

## PR #1836 — chore(deps): update dependency @ai-sdk/openai to v4.0.136 - abandoned
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** Despite the "abandoned" title the PR merged; its net lockfile change only removes 36 lines of entries made obsolete by #1832, after a text-merged lockfile failed the immutable install (lesson `text-merged-yarn-lock-fails-immutable-install`). Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1856 — feat(people): bulk family invitation from the panel — phase 1 (#1846)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A01, A04, A09. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1865` — phase 2 opens the same send path to coordinators, which is where the access surface grows.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/api/invitations/bulk/route.ts:25`

- **What:** `GET` and `POST /api/people/invitations/bulk` declare `requireAuth` + a feature per method, take tenant and organization only from the session (`trustedScopeOf`), and the command re-derives the caller's reach from the session's grants (`commands/bulk-invitations.ts:58`) and recomputes the plan under the club's bulk lock, so ids of another club or outside the plan are skipped as `not_in_plan`.
- **Why:** Covered; the route has its cross-club probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/people.json:569`.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — `packages/app/src/modules/people/api/invitations/bulk/route.ts:68`

- **What:** A send is capped at 50 distinct ids per call (checked in the route and again in the command), at 1,000 ids per body, at 600 invitations per club per hour (`limitBulkInvitations`, `services/account-limits.ts:98`), and serialized per club by an advisory lock (423 while another send runs).
- **Why:** Covered; a staff account cannot turn the send into an e-mail flood beyond the club-wide budget.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/people/commands/bulk-invitations.ts:90`

- **What:** The bulk command is not undoable, logs counts and the selection kind only with `replayable: false`, and each account still gets its own `people.persons.create_account` audit entry; the preview answers names and children's first names only, never an e-mail or phone, with `cache-control: no-store`.
- **Why:** Covered; meets the AGENTS.md rule on personal data in `command_payload`.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/api/persons/[id]/account/route.ts:34`

- **What:** The single-person account route now forces `bulk: undefined` after spreading the body, and the strict `createAccountSchema` accepts `bulk` only as the literal `true`, so a request cannot mark itself as part of a bulk send; the foundation helpers added here (`accountStates`, `takenLogins` in `foundation/services/accounts.ts:316`, `:349`) filter by the caller's tenant (and organization for the states).
- **Why:** Covered today; see the nit on PR #1865 about keying the grant on that flag.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read/write | covered | trusted scope in every query of the plan |
| Cross-club id replay | covered | ids outside the recomputed plan are skipped; inventory probes present |
| Feature/ACL metadata per method | covered | `GET`/`POST` both declare features |
| Club-grant check on server | covered | reach from `scopeContract`, not from the UI |
| Mass assignment | covered | strict schemas; route strips `bulk` |
| Rate limiting and abuse | covered | per-call, per-body and per-club-hour caps |
| Personal data in preview / audit | covered | names only in preview; counts only in audit |
| TOCTOU between preview and send | covered | plan recomputed under the club lock at send time |
| Open redirect / SSRF / uploads | not applicable | no URL, fetch or file input |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1865` — phase 2 lets a coordinator send, so the reach re-check is the critical part.
- `om-auto-sec-report-pr pr:1884` — the invitation e-mail and link lifetime this send reuses.
- Audit every caller of `people.persons.create_account` added after this window for a body spread into its input — the grant mode depends on an input field (today's callers, the account route and `enrolment/commands/accept.ts`, build or strip it).

## PR #1854 — feat(club_core): "Start of the club" widget with the club_core and groups steps (#1843)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1854 --deep-scan` — later `clubStartSteps.<module>` contributors must keep the booleans-only, own-scope contract.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/api/start-checklist/route.ts:15`

- **What:** `GET /api/club_core/start-checklist` declares `requireAuth` + `club_core.manage` (held only by `club_admin`), takes no parameters, reads the session's trusted scope and answers `private, no-store`; it is listed in the cross-club isolation inventory, and the dashboard widget requires the same feature.
- **Why:** No cross-club read and no 403 reaching a non-administrator's dashboard.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/services/start-checklist.ts`

- **What:** The new DI seam `clubStartSteps.<module>` passes the trusted scope to each contributor; the `club_core` and `groups` contributors count only their own rows in that scope and return booleans, no names, bank account or phone; a failing contributor yields `unknown`, never a 5xx, and an answer for a step the module does not own is dropped.
- **Why:** The seam leaks no personal data today; a future contributor that returns more than booleans would widen it.
- **Fix:** Keep `foldClubStartAnswers` dropping everything but `done` booleans so a later contributor cannot leak text through the seam.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature / ACL metadata per method | covered | GET `club_core.manage` |
| Tenant scope from session | covered | no parameters |
| Cross-club id answers 404 | not applicable | no id input; inventory entry present |
| Module seam data leakage | covered | booleans only |
| Contributor DoS (slow module) | covered | 3 s limit per contributor |
| Cache headers | covered | `private, no-store` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1854 --deep-scan` — re-check the seam when further modules register `clubStartSteps.<module>`.
- `om-auto-sec-report-pr pr:1890` — the help links added to the same widget.
- Audit the dashboard widget list for other admin-only widgets mounted without a matching feature.

## PR #1858 — chore(deps): group non-major production dependency updates in Renovate (#1857)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `renovate.json:76`

- **What:** Production minor/patch updates now arrive as one grouped PR; a larger PR is harder to review package by package, but `automerge` stays `false` (`renovate.json:19`), the 5-day release-age gate stays (`renovate.json:16`), P1/P2 platform packages stay disabled, and `dependency-review-action` runs on the PR.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Bot-driven update drift reviewed | covered | no automerge; human review + full batch suite |
| Release-age quarantine | covered | 5 days in Renovate and Yarn |

**Next steps — go deeper**

- **[recommended]** Check that the grouped PR's body lists every package with its changelog link so a reviewer can spot an unexpected new transitive dependency.

## PR #1855 — feat(activities): the coach's groups in the personal calendar feed — phase 2 (#1852)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1829` — the token lifecycle of the feed this phase extends.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/calendar-feeds.ts:289`

- Covered: the `coach` perspective needs `activities.coach` on create and update (403 `scope_denied`, `commands/calendar-feeds.ts:68`) and again on every feed read, and the coached sessions come from `staffCalendar` with the holder's grants recomputed per read, so a coach removed from a group or stripped of the feature stops seeing its sessions at the next fetch.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/calendar.ts:638`

- Covered: in feed mode `staffCalendar` reads no declarations and no rosters and returns no persons, so a coach's feed carries group, kind, time and (opt-in) place only — never participants' names or declaration counts.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/services/calendar-feeds.ts:304`

- Design note: a coach's feed address now reveals the whole schedule (and optionally the places) of every coached group, not just one family's; the phase-1 controls (365-day expiry, reissue, revoke, minimum content) apply unchanged, which makes the account-lifecycle gap reported on PR #1829 slightly more valuable to close.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature gate on UI and API (feature-flag bypass) | covered | `activities.coach` on write and on every read |
| Record scope of coached sessions | covered | `scopeWhere` over recomputed coach grants plus own `coachPersonId` |
| Personal data minimisation | covered | no rosters, declarations or names in feed mode |
| ICS injection | covered | same writer as phase 1 |
| Mass assignment | covered | perspectives normalised against the accepted list |
| Audit payload | covered | options only, `replayable: false` |
| Cross-club isolation | covered | feed scope from the host lookup; TEST-CF06 |
| SSRF / redirects / uploads | not applicable | no such surface |

**Next steps — go deeper**

- **[recommended]** Audit every long-lived personal link against the account lifecycle (password change, "sign out everywhere", blocking) — the coach perspective makes a leaked or retained feed address cover whole groups.
- `om-auto-sec-report-pr pr:1829` — the phase-1 token and route design this phase builds on.
- Audit `staffCalendar`'s `coachPersonId` fallback against substitution records — confirm a past substitute stops seeing a session once the substitution is withdrawn.

## PR #1861 — docs(analysis): gap analysis round 2, ranked proposals P10–P23 (#1859)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1861` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `gap analysis`
- Ranked proposals P10-P23: product scope only. Several proposals (public pages, imports, links) will need their own security design; none is specified here.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1851 — test(lifts): phone leak checks no longer match UUID hex
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 1 nit, 0 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: weakened test oracle.
- Recommended next run: none for this unit.

### [Nit] A01 Broken Access Control — `packages/app/.ai/qa/tests/lifts/TEST-LF06-circle-and-phones.spec.ts:55`

- **What:** The phone-leak assertions changed from "no `600`" to "no `+48` and no `600 ` with a space", which no longer catches a phone returned without the country prefix or without spaces (for example a normalised `600100200`).
- **Why:** A future change that exposes the guardians' phones in a normalised form to the circle, a bystander or a teen would pass TEST-LF06/LF12.
- **Fix:** Use the value-shaped pattern PR #1941 introduced for TEST-LF14 (both fixture phones with optional prefix and separators).
- **Apply elsewhere:**
  - `packages/app/.ai/qa/tests/lifts/TEST-LF06-circle-and-phones.spec.ts:61` — same pattern, same risk — the second-guardian view.
  - `packages/app/.ai/qa/tests/lifts/TEST-LF06-circle-and-phones.spec.ts:84` — same pattern, same risk — the bystander view.
  - `packages/app/.ai/qa/tests/lifts/TEST-LF12-teen.spec.ts:61` — same pattern, same risk — the teen view.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Weakened leak assertion | risk surfaced | `TEST-LF06-circle-and-phones.spec.ts:55` |

**Next steps — go deeper**

- **[recommended]** Grep the integration tests for other `not.toContain`/`not.toMatch` leak oracles keyed on a fragment of a value rather than the value's shapes.

## PR #1850 — test(activities): integration test for the 24-hour cover_still_open notice (#1849)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — test-only: adds TEST-CS10 for a staff notice; no app code.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Weakened security assertion | covered | no refusal, isolation or leak assertion relaxed |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1839 — docs(sdlc): rules for upstream Open Mercato pull requests
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1839` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `SDLC.md upstream-PR rules`
- Process text only. It keeps the owner approval step per upstream PR and the "security finding is never public" rule; no change to scope or secrets handling.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1835 — chore(deps): update dependency @ai-sdk/google to v4.0.141
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/google`; the follow-up commit removed an orphaned shared entry left by sibling bumps (lesson `sibling-lockfile-bumps-orphan-a-shared-entry`). Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1833 — chore(deps): update dependency @ai-sdk/anthropic to v4.0.121
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/anthropic` that only removes superseded lockfile entries (27 lines). Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1828 — refactor(core): move the spreadsheet import reader to @vereino/core (#1826)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A03, A04, A06. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr` on the `activities` fixture import that now consumes this reader — confirm it keeps the same server-side re-read and caps.

### [Info] A03 Injection — `packages/core/src/import-sheet/xlsx.ts:39`

- **What:** The moved XLSX reader keeps its hardening unchanged: entity processing off in the XML parser, any part with a DOCTYPE refused (`xlsx.ts:106`), only fixed element names read from the parsed tree (no key-driven merge, so no prototype-pollution path), and the format decided by magic bytes, never the file name (`file.ts:44-56`).
- **Why:** XXE, entity expansion and type confusion stay covered after the move; the ASVS rows were re-pointed to the new path and test file.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — `packages/core/src/import-sheet/sheet.ts:24`

- **What:** The caps move with the code: 5 MB file (checked before parsing, `file.ts:53`), 500 zip entries, a 30 MB inflated budget counted while streaming each part (`xlsx.ts:93`), 100 columns checked per cell before an array grows (`xlsx.ts:164`), 1,000 data rows and 1,000 characters per cell.
- **Why:** Zip bombs and wide-sheet memory blow-ups stay bounded; the remaining cost is one parse of up to 30 MB of XML per upload by an authenticated administrator.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A06 Vulnerable and Outdated Components — `packages/core/package.json:23`

- **What:** `fast-xml-parser` and `jszip` moved from `packages/app` to `packages/core` with the same caret ranges; `yarn.lock` still pins one resolution each (fast-xml-parser 5.12.1, jszip 3.10.2), so no new version entered.
- **Why:** No supply-chain change; the parser is now part of a package that may also be bundled for the browser, which adds no server risk.
- **Fix:** None needed; keep both in the dependency advisory audit.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XML external entities / DTD | covered | entities off, DOCTYPE refused |
| Archive bomb / entry count | covered | streamed byte budget, entry cap |
| Content type by magic bytes | covered | `detectImportFormat` |
| Prototype pollution in header mapping | covered | fixed-name lookups only |
| ReDoS | covered | linear patterns on bounded input |
| CSV/formula injection on re-export | not applicable | reader only; no export added |
| Dependency pins | covered | lockfile unchanged in versions |
| Tenant scope | not applicable | pure library, no data access |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr` on the PR that wires the `activities` fixture import to this reader — a second consumer must keep the server-side re-read and the caps.
- Audit every export of imported cell text (CSV/XLSX downloads of people or fixtures) for spreadsheet formula injection — the reader keeps leading `=`, `+`, `-`, `@` as typed.
- Add `fast-xml-parser` and `jszip` to the monthly lockfile advisory triage.

## PR #1842 — docs(specs): E53 and E54 specs are Ready per owner decisions of 2026-12-21
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1842` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `E53/E54 specs set Ready`
- Status change only. The bulk-invite design (600 mails per club per hour, one call at a time, ids intersected with the plan, no e-mails in the audit entry) is the security-relevant content and is consistent with PR #1785.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1841 — docs(specs): decision D-070 municipality view (Enterprise), epic E59
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1841` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `D-070 decision`
- Municipality view as an Enterprise epic (E59): no design yet. When specified, it is a cross-club read surface and needs the system-scope rules of `AGENTS.md` (Club list service, per-club scope) from the first draft.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1829 — feat(activities): personal calendar feed for guardians and members — phase 1 (#1827)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 6 findings: 0 blocker, 0 major, 1 minor, 0 nit, 5 info; 0 withheld.
- Top OWASP categories: A07, A04. Deep vectors surfaced: long-lived bearer link not tied to the account's credential lifecycle.
- Recommended next run: `om-auto-sec-report-pr pr:1855` — the coach perspective widens what one feed address reveals.

### [Minor] A07 Identification and Authentication Failures — `packages/app/src/modules/activities/services/calendar-feeds.ts:151`

- **What:** a feed address lives 365 days and the sessionless read only checks that the holder is an active, confirmed user with `people.self`; nothing revokes the feed when the holder changes or resets the password or ends all sessions (no `foundation.password.self_changed` subscriber in `activities`), and the spec does not decide this case.
- **Why:** someone who once held the member's session (shared office computer, a stolen phone) can turn the feed on and keep reading the children's training times and, if chosen, places and first names for up to a year after the member has secured the account; only a member who opens the profile section notices it is on (defence in depth, needs a prior account takeover).
- **Fix:** revoke the holder's live feed (or ask the spec owner to decide that) when the password changes or all sessions are ended, and name the feed in the "sign out everywhere" confirmation.
- **Apply elsewhere:**
  - None found in `activities` — its declaration links live at most 31 days, so the gap matters mainly for this 365-day feed.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/calendar-feeds.ts:318`

- Covered: the D-024 host lookup runs first, the Q-CF10 token lookup goes through `TokenLinkService.inspect` (256-bit random token, only the hash stored, indexed lookup by hash, constant-time compare, then narrowed to the host's tenant and organization), revoked and expired feeds and a restricted club answer the same 404, and every further read recomputes the holder's grants through `scopeContract.resolve` in the found scope — matching the approved AGENTS.md exception.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/api/calendar-feeds/[token]/route.ts:19`

- The per-client limit (600 a minute) is instance-wide and, where `RATE_LIMIT_TRUST_PROXY_DEPTH` is not measured, every client shares one counter, so one noisy client can pause every feed of the instance; the per-token layer (60 a minute, before any database read) is the real cap. Known and tracked as ASVS A-8 / #739 and R-CF7; the VPS example sets the depth to 1.

### [Info] A03 Injection — `packages/app/src/modules/activities/lib/calendar-feed.ts:150`

- Covered: every free-text property (`SUMMARY`, `DESCRIPTION`, `LOCATION`, `X-WR-CALNAME`) goes through RFC 5545 escaping of backslash, semicolon, comma and every CR/LF form before folding, and `URL`/`UID` are built only from the club origin and the session UUID, so a staff-entered group or place name cannot add properties or events.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/lib/calendar-feed.ts:95`

- Accepted by design (spec risk table): the token travels in the URL path to calendar providers, in the "Add to Google Calendar" query string and in the edge proxy's access log (short retention, `docs/ops/edge-proxy.md`); the app itself never logs the path or token, the limiter keys on the token's SHA-256, the action log is `replayable: false` with options only, and the path carries `Referrer-Policy: no-referrer`, `private, no-store` and `noindex`.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/api/calendar-feeds/[token]/route.ts:50`

- An unexpected exception after the token lookup answers through `errorResponse` with its own status instead of the uniform 404; reachable only with a valid token, so it is no enumeration oracle, but answering 404 for every non-429 failure would keep the "one refusal shape" rule airtight.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Signed URLs and magic links (expiry, scope creep) | covered | 365-day TTL, reissue and revoke; grants recomputed per read |
| Token lifecycle vs credential changes | risk surfaced | `services/calendar-feeds.ts:151` (minor, above) |
| Timing-safe compare | covered | hash lookup then `hashesMatch` in `foundation/services/token-link.ts` |
| Public endpoint derives scope from token, not query | covered | host lookup, then token narrowed to the host's club |
| Cross-club id answers 404 | covered | foreign token answers like an unknown one; TEST-CF06; inventory entry exempt with reason |
| Feature/ACL metadata per method | covered | `people.self` on every member method; `requireAuth: false` only on the feed read |
| Rate limiting (identifier tuple) | covered (known gap A-8) | per client + per token SHA-256 |
| Cache/referrer headers on token page | covered | `private, no-store`, `noindex`, `no-referrer` in `next.config.ts` |
| ICS/CRLF property injection | covered | `escapeIcsText` |
| Personal data minimisation | covered | no declarations, policies, call-ups or other children's names read in feed mode; place and wards' first names opt-in |
| Audit `command_payload` (`replayable: false`) | covered | all four commands |
| New `tenant_id` table in `lib/club-tables.ts` | covered | `activities_calendar_feeds` listed |
| Erasure (departure, account closed, club deletion, export) | covered | departure contribution, `people.person.account_closed` subscriber, club tables, data export without the hash |
| Club access state | covered | `restrictedClubOf` for the found tenant |
| Mass assignment on writes | covered | zod schemas; perspectives normalised; `coach` rejected in phase 1 |
| SSRF / open redirect | not applicable | no outbound fetch; links built from the club origin |
| Client-side token storage | covered | address held in component state only; Google link opens with `noopener noreferrer` |

**Next steps — go deeper**

- **[recommended]** Audit every long-lived personal link (calendar feeds, push subscriptions, rental and order links) against the account lifecycle — password change, "sign out everywhere", blocking — and decide one rule — the feed is the longest-lived bearer credential in the app.
- `om-auto-sec-report-pr pr:1855` — the coach perspective adds whole groups' sessions to one address.
- Audit the edge-proxy access-log retention and redaction for token paths (`docs/ops/edge-proxy.md`) — the feed is fetched every two hours, so its token lands in the log far more often than one-off links.
- Measure `RATE_LIMIT_TRUST_PROXY_DEPTH` on every deployed environment (A-8, #739) — until then the per-client feed budget is shared instance-wide.

## PR #1834 — chore(deps): update dependency @ai-sdk/cohere to v4.0.98
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/cohere` with the shared provider entries. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1832 — chore(deps): update dependency @ai-sdk/amazon-bedrock to v5.0.163
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/amazon-bedrock` with the shared provider entries. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1830 — chore(deps): update development dependencies (non-major)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A06, A03. Deep vectors surfaced: none.
- Recommended next run: Audit the lockfile with `yarn npm audit` after this bump — 22 packages moved, mostly test and build tooling.

### [Info] A06 Vulnerable and Outdated Components — `packages/ui/package.json`

- **What:** The Renovate group bumps test, lint and build tools (Playwright, Storybook, Vite, typescript-eslint, eslint-plugin-boundaries, Tailwind, testcontainers, tsx, prettier) to exact versions with a lockfile refresh; two new transitive packages that typescript-eslint and eslint-plugin-boundaries would pull in were held at the locked versions with resolutions, as the guard rule requires (lesson `typescript-eslint-bump-tightens-react-and-zod-rules`).

### [Info] A06 Vulnerable and Outdated Components — `packages/app/package.json`

- **What:** Three bumped packages ship in the browser bundle (`lucide-react` 1.57 → 1.92 through its caret range, `tailwind-merge`, `react-is` in `packages/ui` only); none parses untrusted input on the server. `react-is` is now 19.3.1 in `packages/ui` and 19.2.8 in `packages/app`, a version split, not a security risk.

### [Info] A03 Injection — `packages/app/src/modules/payments/data/validators.ts`

- **What:** The many source edits change zod's `{ message }` option to `{ error }`, which zod 4 treats the same for a string, plus type-only React imports; no schema bound, regex or refinement changed, and the one cast removed in `packages/app/src/modules/duties/commands/settings.ts` keeps the same `authorizeScoped` call, so input validation stays the same.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Lockfile pinning | covered | exact versions; `yarn.lock` refreshed |
| New transitive packages | covered | held with resolutions pending approval |
| Install-time scripts | inconclusive (next step) | not inspected per package |
| Validation semantics after zod option rename | covered | string `error` equals `message` |
| Runtime vs dev boundary | covered | runtime-bundled bumps are UI libraries only |

**Next steps — go deeper**

- **[recommended]** Run `yarn npm audit` on `main` and triage anything new from this lockfile refresh — the `yarn.lock` diff touched about 970 lines.
- Audit `testcontainers` and Playwright bumps for changed container file modes in CI (lesson `testcontainers-copy-keeps-checkout-file-mode`).
- Check that the `react-is` split between `packages/app` and `packages/ui` does not bundle two copies.

## PR #1831 — chore(deps): update github actions
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `.github/workflows/release.yml:56`

- **What:** The new commit pins (`actions/setup-node` v7.2.0, `amannn/action-semantic-pull-request` v6.1.4, `actions/dependency-review-action` v5.0.1, `googleapis/release-please-action` v5.0.3) were checked against each upstream tag through the GitHub API and match; every `uses:` in all nine workflows stays pinned by full commit SHA with the tag in a comment.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Action pinning by SHA | covered | all `uses:` pinned; new SHAs equal the tagged commits |
| Third-party action receiving secrets | covered | see PR #1751 fragment for the release-please token |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1751` — the bumped release-please action receives the owner's broad token.

## PR #1817 — feat(activities): first-use clarity for the map pin, the medical filter and staff without a group (#1803)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A03. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit — UI-only clarity changes.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/components/club/NoGroupNotice.tsx`

- **What:** The notice for staff without a group shows its link to the panel's club-wide sessions list only after `POST /api/auth/feature-check` grants `activities.view`, and the linked panel page enforces the same feature on the server; `staffWithoutGroup` (`packages/app/src/modules/activities/lib/member-session.ts`) only picks wording and reads no data, so no view widens.

### [Info] A03 Injection — `packages/app/src/modules/club_core/data/validators.ts:195`

- **What:** The map-pin inputs now send typed text instead of a number field, but the form converts with `numberOrNull` and the server schema still requires a number in ±90/±180, so no free text reaches the place row or the map link built from it.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature-gated link shown to a refused user | covered | feature check before showing the link (lesson `club-spot-widgets-hide-themselves-when-refused`) |
| Widget on `/club` spot calling refused API | covered | only `feature-check`, which never answers 403 |
| Coordinate input validation | covered | server number schema with range |
| New data exposure | not applicable | no new reads |

**Next steps — go deeper**

- **[recommended]** Audit the map link built from place coordinates and address (`packages/app/src/modules/activities/lib/venue.ts`) for URL-encoding of the free-text address in the external map URL.
- Audit the medical filter on the attendance page for which roles may toggle it and whether the server filters by grant, not only the UI.
- Audit the Today widget's `profile.contexts` source for staleness after a grant is removed.

## PR #1816 — fix(groups,communication): one audience label and one "Add to roster" on the empty roster (#1802)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — presentation-only change (labels made `sr-only`, a duplicate button and a table title removed); no route, data, grant or API change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Access control | not applicable | UI labels only; server-side roster and composer checks unchanged |
| XSS | covered | no new raw HTML; text from catalogs |
| New routes / tables | not applicable | none |

**Next steps — go deeper**

- **[recommended]** None for this unit; covered by the batch's communication runs (`om-auto-sec-report-pr pr:1863`).

## PR #1823 — docs(specs): calendar subscription feed spec is Ready per owner decision (#1772)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A01. Deep vectors surfaced: shared per-client limiter.
- Recommended next run: `om-auto-sec-report-pr` on the phase 1 implementation PR of the calendar feed (token route, host check, access-state read).

### [Nit] A04 Insecure Design — `.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md` (Security, Privacy, and Compliance: shared fetchers)

- **What:** the spec accepts that, until `RATE_LIMIT_TRUST_PROXY_DEPTH` is measured, every client shares one per-client counter for the feed route across the whole instance (600 a minute).
- **Why:** one noisy client can exhaust that shared budget and make every club's calendar feeds answer 429 for everyone (availability only; no data exposure), and calendar apps back off for hours after errors.
- **Fix:** measure the proxy depth before turning `VEREINO_CALENDAR_FEEDS` on in production, or size the limit at the edge proxy for this path as the spec's step 7 suggests; rely on the per-token limit as the real cap.
- **Apply elsewhere:**
  - None found (design-level; the same shared counter applies to every sessionless route until the proxy depth is set, already noted in `asvs-checklist.md` V2.4)

### [Info] A01 Broken Access Control — `.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md` (Q-CF10, DD-CF02, DD-CF03, DD-CF07)

- The approved design is sound: 256-bit token, hash-only storage through the P-10 token link (`inspect`, constant-time compare, writes nothing), one uniform 404 for unknown/revoked/expired/foreign tokens, the token valid only on its own club's address after the D-024 host lookup, authorization recomputed from the user's current grants on each read (a lost guardianship empties the ward part at once), `private, no-store`, `noindex`, `no-referrer`, a per-token limit keyed on the token's hash, 365-day expiry with reissue, and the new table on the club tables list. This PR changes status and records approvals only.

### [Info] A02 Cryptographic Failures — `.ai/lessons/random-test-keys-drop-leading-zero-bytes.md:1`

- The PR's flaky-test fix (fixed 32-byte test key) confirms the VAPID validator correctly requires 32-byte private keys. Production key generation goes through `web-push`'s `generateVAPIDKeys` (`web_push/services/vapid.ts:136`), not a bare ECDH `getPrivateKey()`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Token entropy, storage, compare | covered | P-10 reuse, hash only |
| Token oracle (410 vs 404) | covered | `inspect` + uniform 404 |
| Cross-club token use | covered | host club must own the token |
| Stale authorization | covered | grants recomputed per read |
| Token in logs / referrer | covered | no path logging, `no-referrer`; edge-proxy log retention noted |
| Rate limiting | risk surfaced | nit above |
| Spec-specific: new table on club tables list, export, erasure | covered | `ACTIVITIES_CLUB_TABLES`, data-export contributor |

**Next steps — go deeper**

- **[recommended]** Run this skill on the phase 1 implementation PR of the calendar feed: confirm the host check runs before the token lookup, the 404 body and timing are uniform, and the ICS writer escapes text fields (line folding, CRLF and `;`/`,` escaping in names and places).
- Audit the AGENTS.md exception wording added by phase 1 against the spec's approved text.
- Audit the edge proxy access-log retention for token paths (`docs/ops/edge-proxy.md` step 7).

## PR #1825 — chore(platform): register operator_crm, platform inventory from the app, page deny before role checks (#1822)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: route-existence signals around the page deny.
- Recommended next run: `om-auto-sec-report-pr pr:1745`. The deny seam this PR orders has a case-normalisation gap that applies to the page gate too.

### [Nit] A01 Broken Access Control — `packages/app/src/app/(backend)/backend/[...slug]/page.tsx:49`

- **What:** `generateMetadata` resolves the matched route's title before and independently of `backendPageGate`, and an unauthenticated caller of a `requireAuth` page is sent to sign in rather than to not-found.
- **Why:** A caller the prefix deny refuses can still tell that an operator-only page exists (its localized title, or the sign-in redirect for a signed-out visitor) even though the body is not-found. The PR's goal was to hide such pages.
- **Fix:** Run the same prefix deny in `generateMetadata` and return empty metadata when it refuses. Accept the sign-in redirect as a known existence signal.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/foundation/lib/tenant-deny.ts:200`

- `backendPageGate` keeps the original guarantees: no session means sign in, and the role and feature checks still run after the deny. The refactor did not remove any check (`accessAllowed` returns false on every former `renderAccessDenied` path, including an empty `allowedOrganizationIds`). The mixed-case page path still bypasses the deny (see PR #1745).

### [Info] A05 Security Misconfiguration — `packages/app/scripts/check-route-isolation.mjs:266`

- With `--modules-root`, `route-isolation:check` now resolves a platform inventory (for example the Enterprise package's `customers.json`) against the app's installed platform packages. This closes a gap where those routes went unchecked. `operator_crm` is registered only as a stub in the public fixture, so its real routes' cross-club probes live only in the private package.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Guard ordering (deny before role/feature) | covered | `backendPageGate` |
| Fail-open on refactor | covered | every former deny path still returns `access_denied` |
| Resource existence leak | risk surfaced | `generateMetadata` title |
| New module routes reachable | inconclusive (next step) | `operator_crm` real code is private |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1745`: fix the case-sensitive deny that this gate calls.
- Audit the private `operator_crm` module's routes, its deny entry and its isolation inventory.
- Audit the `(frontend)` catch-all for an equivalent deny: member and public pages of Enterprise modules are not covered by the backend gate.

## PR #1815 — feat(payments): highlight the child's card after cash and show paid/total on a partly paid charge (#1800)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — client-only display change on the coach page.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side access and scope | not applicable | client component and its test only; no route or command changed |
| XSS in rendered values | covered | values rendered as React text, no raw HTML |

**Next steps — go deeper**

- **[recommended]** None needed for this unit; covered by the batch's course fee and charge-ledger units.

## PR #1811 — feat(payments): "Cash with coaches: X — settle" line on the order campaigns widget (#1774)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit — client-only change.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/components/PaymentsDashboardWidget.tsx`

- **What:** the widget runs a feature check for `payments.cash.settle` before it reads `GET /api/payments/cash-custody`, whose own metadata requires the same feature.
- **Why:** a caller with only `payments.orders.manage` makes no custody read and sees no 403 toast; the server check is unchanged.
- **Fix:** none needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side feature check | covered | `payments.cash.settle` on the custody route (unchanged) |
| UI-only gating | covered | UI check mirrors the server, not replaces it |

**Next steps — go deeper**

- **[recommended]** Audit `payments/api/cash-custody/route.ts` for coach names and amounts across groups shown to a settle-only role.
- None further for this unit.

## PR #1809 — feat(club_core): terms column on management agreements and "club" logo caption on sections (#1777)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1889` — the contract notes change with stored free text.

Admin display only: a Terms column built from the agreement's stored numbers and booleans through catalog strings (`lib/contracts.ts` `facilityTermsNote`), and a "club" caption beside an inherited section logo. No route, read or sink changed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Output escaping | covered | catalog text with numeric parameters |
| Access control / scope | not applicable | no server change |
| Data exposure | not applicable | data already in the list response |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1889` — contract notes.
- Audit the contracts list route's features for treasurer vs admin access to agreement terms.
- `om-auto-sec-report-pr pr:1742` — section vocabulary override on the same module.

## PR #1824 — docs(specs): fixture import ready for phases 0-2 per owner decision (#1780)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1824` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `fixture import spec, phases 0-2 Ready`
- Owner decision text only; the Security section of PR #1808 (re-classify on commit and check the hash, zip bomb and DOCTYPE refusal, CSV formula cells stored as text) is unchanged.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1807 — feat(club_core): "Tournament · {club}" and the club phone line on the public event page (#1776)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A03. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1472` — the other club-entered value rendered as a link on public pages.

### [Info] A03 Injection — `packages/app/src/modules/club_core/components/public/PublicClubEventView.tsx:191`

- The club phone becomes a `tel:` link through `phoneHref` (`lib/public-page.ts`), which keeps only digits and `+`, so no scheme or markup can reach the `href`; the line shows only while the club publishes its `contact` block (the club's own contact, not a member's). The kicker is a catalog string with the club name as a text parameter.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| href injection via phone | covered | `phoneHref` strips everything but digits and `+` |
| Personal data on a public page | covered | published club contact only |
| Output escaping | covered | React text |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1472` — club-entered rules/privacy URLs.
- Audit the public club-event route for cancelled-event reason leakage (banner says it is withheld; confirm server side).
- `om-auto-sec-report-pr pr:1470` — public finder block.

## PR #1806 — feat(activities): "Open on the phone" link on the club events list (#1775)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit — UI-only link.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/components/ClubEventsTable.tsx:178`

- **What:** The link to `/club/club-events` (a fixed constant) shows only when the user holds both features the phone page requires (`activities.manage`, `people.self`); the phone page enforces them on the server, so hiding the link is convenience only and no access widens.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Open redirect | not applicable | constant href |
| UI-only gating | covered | target page keeps `requireFeatures` |
| New API surface | not applicable | none |

**Next steps — go deeper**

- **[recommended]** Audit `/club/club-events` and its API for a section-scoped coordinator seeing club events of other sections.
- Audit `useActivitiesFeatures` callers for decisions that rely on the client feature result without a server check.
- None further for this unit.

## PR #1805 — docs(specs): close out the coach attendance statistics spec (#1766)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 1 nit, 0 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none (docs only; path references and acceptance evidence).
- Recommended next run: none for this unit — the phase PRs #1708, #1715, #1714 carry the code.

### [Nit] A04 Insecure Design — `.ai/specs/implemented/2026-12-17-vereino-coach-attendance-statistics.md:418`

- **What:** the close-out marks the spec Implemented while Q-ST13 (must the club's information text mention the automated fading flag about a child) stays open and is said to "block production enablement only", yet no switch or toggle gates the flag (`packages/app/src/modules/activities/lib/attendance-stats.ts:325` computes it unconditionally).
- **Why:** a production deploy would show the profiling indicator to staff before the lawyer answers, so the "blocks production" statement is a process note that nothing enforces (GDPR transparency, not an exploitable weakness).
- **Fix:** either gate the flag behind a club or instance switch until Q-ST13 is answered, or record an owner decision that the open item does not block production.
- **Apply elsewhere:**
  - `docs/compliance/legal-verification.md` — same pattern, different context — worth a look — other open lawyer items of implemented specs (guardian account, volunteer duty, open tournaments) are described the same way; compare #1263 (closed), which enforced it for duties.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Security section of the spec | covered | authorization, isolation, sensitive data, profiling, abuse bounds all stated |
| Spec-specific: route guards named | covered | features and grants named per route |
| Spec-specific: personal fields / erasure | covered | nothing new stored |
| Production gating of open legal item | risk surfaced | nit, spec line 418 |
| Code changes | not applicable | comment/path edits only |

**Next steps — go deeper**

- **[recommended]** Audit every spec in `.ai/specs/implemented/` whose open lawyer item "blocks production enablement only" for an enforced gate.
- `om-auto-sec-report-pr pr:1714` — the family-facing statistics route.

## PR #1820 — feat(people): decide all waiting import rows at once — create all / skip all (#1796)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1820 --deep-scan` — compare the undo/replay path of every import command for the same open-import and administrator re-check.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/commands/imports.ts:433`

- **What:** The new `POST /api/people/imports/{id}/decisions` route takes tenant and organization only from the session (`importRouteContext`, `api/imports-shared.ts:19`), declares `requireAuth` + `people.manage`/`people.pesel.view` per method (`api/imports/[id]/decisions/route.ts:16`), and the command loads the import inside that trusted scope (`commands/imports.ts:141-150`) and checks the `club_admin` grant on the server (`allowedKinds: MANAGE_KINDS`, `commands/imports.ts:94`); a club B import id finds no row and answers 404.
- **Why:** Covered; the route also has its cross-club probe in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/people.json:165`.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — `packages/app/src/modules/people/commands/imports.ts:455`

- **What:** The bulk decision locks the import (lock token header), then the waiting rows `FOR UPDATE`, is bounded by the reader's 1,000-row cap, and the possible-match read (`services/import-possible-matches.ts:21`) decrypts only the club's live persons with the rows' birth dates, inside the same scope.
- **Why:** Concurrency, size and scope are covered; a stale page answers 409.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/people/commands/imports.ts:489`

- **What:** The command input is `{ id, action }` (strict schema, `data/validators.ts:339`) and the audit entry stores only counts and row numbers, so no personal data reaches `command_payload`; the undo re-checks the open import and the administrator (`replayOpenImport`, `commands/imports.ts:535`) and clears only rows still holding the bulk decision.
- **Why:** Covered; meets the `replayable` rule of AGENTS.md without needing it.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read/write | covered | trusted scope in load, rows, possible matches, undo |
| Cross-club id replay | covered | 404 by scoped load; isolation inventory entry present |
| Feature/ACL metadata per method | covered | `POST` metadata with features |
| Club-grant check on server | covered | `club_admin` via `authorizeScoped` |
| Mass assignment | covered | `.strict()` schema; route `id` overrides body |
| TOCTOU / concurrent bulk calls | covered | optimistic lock header + row locks |
| Personal data in audit redo input | covered | ids and action only |
| Rate limiting | not applicable | authenticated staff route |
| Injection / upload | not applicable | no new parsing |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1820 --deep-scan` — check every import command's replay path for the same open-import and administrator re-check.
- Audit `people/commands/imports.ts` commit step for the person-matching rules when bulk-created rows meet a reused guardian — the bulk create removes the per-row human check.
- `om-auto-sec-report-pr pr:1814` — the same review queue's client lock-token handling.

## PR #1794 — docs(brief): refresh the Later line and the parked list (#1778)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1794` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `product brief`
- Brief text only; no security-relevant decision.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1793 — docs(specs): close out the training outlines and medical expiry spec (#1769)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1793` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `spec close-out`
- Status and checklist update for training outlines and medical expiry. Medical expiry is health-adjacent data; the closed spec keeps it encrypted and out of events. No change in behaviour.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1792 — docs(specs): operator usage statistics and operator CRM are Enterprise modules (#1770)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1792` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `Enterprise classification`
- Operator usage statistics and operator CRM become Enterprise modules. Keeps operator-only features in the private package; the guard and isolation notes of the specs stay. No change in exposure.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1791 — docs(specs): close out the SZSP copy view and reminders spec (#1768)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1791` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `spec close-out`
- SZSP copy view and reminders spec closed out; docs only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1790 — docs(specs): close out the any-discipline spec (#1763)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — docs-only close-out (spec status, changelog row, README line); no security design changed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Security design change in spec | not applicable | status and wording only |
| Secrets or personal data in docs | covered | none found |

**Next steps — go deeper**

- **[recommended]** None for this unit; the any-discipline code was reviewed with its own phase PRs.

## PR #1788 — docs(specs): close out the coach substitutions spec (#1764)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1788` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `spec close-out (14 files)`
- Coach substitutions close-out across specs and the backlog; docs only. The design (candidate status recomputed server-side, notes encrypted, 404 for a non-candidate) is unchanged.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1821 — feat(activities): guardian contacts from the coach's group page (#1801)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A09. Deep vectors surfaced: none (personal-data read path checked end to end).
- Recommended next run: `om-auto-sec-report-pr pr:1883` — the later fix to the absence-note read reference touches the same append-only access log this PR's check constraint relies on.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/guardian-contacts.ts:219`

- **What:** The new group read loads the group in the session's trusted scope (`findGroups` filters tenant, organization and `deletedAt`), answers 404 for an unknown or other-club id, and then requires a `coach` grant on that exact group through `assertInScope` (`GROUP_CONTACT_READ_KINDS` = `coach` only), so a coordinator, an administrator or a coach assigned to one session of the group is refused on the server, not only in the UI.
- **Why:** Data minimisation holds: the consent names the coaches, and only consenting guardians with an account are returned (`contactSharingFilter`), only `phone` and `email`, only for the group's participants on today's roster.
- **Fix:** None needed; the cross-club probe is in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/activities.json:873`.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/services/guardian-contacts.ts:138`

- **What:** Every read, even an empty one, commits an append-only `activities_contact_access_log` row (actor, role, group, guardian ids, purpose, never the values) through `auditedRead` before the values are decrypted; the entity's check constraint (`packages/app/src/modules/activities/data/entities.ts:980`) forces exactly one of session or group, and the person data export now shows group-page reads.
- **Why:** A data-protection request can name every coach who read a guardian's contacts; the response is `private, no-store` and the client never caches or retries the read.
- **Fix:** None needed. There is no per-coach volume limit on these reads; a coach of the group is the intended reader, so this stays a monitoring question (the log supports it), not a finding.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/widgets/injection/club-group-contacts/widget.client.tsx:18`

- **What:** The widget renders only when the group page's acting role is `coach` (the administrator also holds `activities.coach`, so the feature alone would show a button that answers 403) and loads contacts only on an explicit tap.
- **Why:** Avoids background audited reads and the platform 403 toast; the server check above remains the control.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read path | covered | group, roster, guardians, consents and contacts all read with the trusted scope |
| Record-level authorization (IDOR) | covered | coach grant checked on the group id; other club answers 404 |
| Personal data minimisation | covered | consenting guardians with an account; phone and e-mail only |
| Audit of personal-data reads | covered | append-only log row committed before the read |
| Personal data in audit `command_payload` | not applicable | a GET, no command; log holds ids only |
| New `tenant_id` table in `lib/club-tables.ts` | covered | existing table, already listed (`lib/club-tables.ts:13`) |
| Erasure / export reaching the new column | covered | export handles group reads; `group_id` is an id, not personal data |
| Cache-key scope leakage | covered | `no-store`, client `gcTime: 0` |
| Rate limiting and abuse | covered | authenticated coach only; reads are logged |
| Migration changes | covered | adds nullable `group_id`, index and check; no data move |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1883` — same access log; confirms the notice-id-as-session value noted in this PR's run log is gone.
- Audit every caller of `auditedRead` for a value read that happens before the log row commits — the guarantee this PR relies on.
- Audit `people/services/person-directory.ts` `sharedContacts` callers for any path that skips the consent filter.

## PR #1813 — feat(payments): payment reminder names the payers it cannot reach (#1799)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A04, A01. Deep vectors surfaced: no throttle on a staff-triggered notification fan-out.
- Recommended next run: audit staff-triggered reminder routes for a per-recipient cooldown.

### [Nit] A04 Insecure Design — `packages/app/src/modules/payments/commands/group-charges.ts:308`

- **What:** "Send reminder" (`POST /api/payments/group-charges/remind`) has no cooldown ("each call sends again"), and this PR widens each call from e-mail only to e-mail plus an in-app notification.
- **Why:** a coach of the group can flood one family's inbox and notification list; the actor is the club's own staff with `payments.groups.collect`, so it is abuse inside one club, not a cross-club risk.
- **Fix:** keep the last reminder time per (child, payer) and refuse or skip a repeat within a day.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/services/group-charges.ts:368`

- **What:** `GET /api/payments/group-charges` adds `unreachablePayerIds`, which tells the coach which payers of their group's overdue charges have neither an e-mail address nor an account.
- **Why:** a small new fact about a payer, shown only for the caller's own group (403 `scope_denied` otherwise) and only ids the view already names; the audit context records counts only.
- **Fix:** none needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Group scope of the coach | covered | group outside the caller's grants answers 403 `scope_denied` |
| Notification fan-out abuse | risk surfaced | nit above |
| Personal data in audit context | covered | counts only |
| Feature metadata | covered | `payments.groups.collect` on POST |

**Next steps — go deeper**

- **[recommended]** Audit every staff-triggered reminder (`payments`, `activities`, `people`) for a per-recipient cooldown.
- Audit `payments.charge_overdue` notification payloads for amounts or names that reach a lock-screen push.
- `om-auto-sec-report-pr pr:1627` — the same coach view's other new counts.

## PR #1812 — feat(people): name the import columns and offer a template file (#1797)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A03. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1828` — the reader that reads files made from this template.

### [Info] A03 Injection — `packages/app/src/modules/people/lib/import-template.ts:42`

- **What:** The template CSV is built in the browser only from fixed i18n catalog texts (headers and a fictional example row, PESEL left blank); `csvCell` quotes `;`, `"` and line breaks but does not neutralise a leading formula character.
- **Why:** No user or club data reaches the file, so no formula injection is possible today; the helper would need a formula guard before it is ever reused for data exports.
- **Fix:** None needed now; if `importTemplateCsv` is reused for data, prefix cells starting with `=`, `+`, `-`, `@`, tab or CR.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| CSV/formula injection | covered | static catalog texts only |
| Personal data in template | covered | fictional example, PESEL blank |
| Server surface | not applicable | client-side download, no route |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1828` — the reader that parses sheets made from this template.
- Audit data CSV exports in `people` for a formula guard on cell text.
- `om-auto-sec-report-pr pr:1820` — bulk decisions on rows read from such sheets.

## PR #1819 — fix(overlay): drop the public companions of a shadowed module, so the overlay verify passes (#1750)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: audit of the overlay CI job to confirm that the private package's own isolation inventory covers every route of a shadowed module.

### [Info] A04 Insecure Design — `scripts/enterprise-overlay.mjs:193`

- `dropModuleCompanions` deletes the public module's QA tests, cross-club isolation inventory and seed, and its `vereino-modules.json` id when the Enterprise package shadows it (today `pilot_register`). In an overlay build, `route-isolation:check` and `ISSUE-628` then stop probing that module from the public side. Isolation coverage relies on the private package shipping an equivalent inventory. The ids come from directory names of the installed package, so the deletion paths are not attacker-controlled. Build-time script only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Path traversal in file deletion | covered | ids from local directory listing |
| Security test coverage silently dropped | inconclusive (next step) | private inventory |

**Next steps — go deeper**

- **[recommended]** Confirm the Enterprise repository ships `pilot_register` (and `usage_statistics`) isolation inventory and that the overlay job runs it.
- `om-auto-sec-report-pr pr:1612`: the module swap.
- Audit `route-isolation:check` for a module whose inventory file is missing in overlay mode: it should fail, not skip.

## PR #1810 — feat(activities): record cancelled_at on sessions and return it from activities.placeSessions (#1781)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A08. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr` on the first consumer of `cancelledAt` (E50 phase 3, #1651) — billing on late cancellation is where integrity matters.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/place-sessions.ts:135`

- **What:** The DI seam `activities.placeSessions` gains one field (`cancelledAt`, null unless the row is cancelled); every read still filters by the caller-provided `ActivitiesScope`, `deletedAt: null` and a 2000-row cap, and the default read still returns planned sessions only, so no new row reaches any consumer. The seam trusts the scope its in-process caller passes, as before.

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/activities/commands/occurrences.ts`

- **What:** `cancelled_at` is set only by the cancel commands from the server's own time and restored from the snapshot on undo; it is not client-settable, which matters because a later late-cancellation charge will rely on it. New nullable column on an existing table, so no `lib/club-tables.ts` change is needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope on DI read | covered | `...scope` in every `em.find` |
| Client-controlled timestamp | covered | set from command time only |
| Undo integrity | covered | snapshot carries `cancelledAt` |
| New tenant table | not applicable | column only |
| QA probe exposure | covered | DI probe under `.ai/qa/tests/_fixtures`, not shipped as a route |

**Next steps — go deeper**

- **[recommended]** Review the consumer of `cancelledAt` (E50 phase 3, #1651) for whether an undo-of-restore or a pilot refresh can move the timestamp and change a charge.
- Audit `activities.placeSessions` callers in `facilities` for the scope they pass (session-derived vs payload).
- Audit `pilot-refresh.ts` writes of `cancelledAt` stay staging-only.

## PR #1818 — fix(foundation): "Create account" sends the club's own invitation, not the platform's (#1798)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: the platform's role-grant check no longer runs on this path (documented decision; defence in depth).
- Recommended next run: `om-auto-sec-report-pr pr:1906` — the follow-up on the same account/invitation path.

The account is now written directly (the path the pilot seed and operator init already used) instead of through `auth.users.create`. Tenant comes from the command context's organization scope, organization from the validated selection (`selectionRejected` → `scope_denied`), roles are looked up by name inside that tenant only, the duplicate check is per tenant by e-mail hash, the audit entry is written in the same transaction with ids and role names only (no e-mail), the invitation link base is the club's stored address, and `people.persons.create_account` stays `replayable: false` (#1664).

### [Nit] A01 Broken Access Control — `packages/app/src/modules/people/services/person-accounts.ts:175`

- **What:** Bypassing the platform command also drops its `assertActorCanAssignUserDestination` / `assertActorCanGrantRoles` check (the actor must hold what the granted roles grant); the roles are now trusted because they are the person's desired roles computed on the server.
- **Why:** Today this is safe — the creator is a `club_admin` (top club role) or a coordinator whose path refuses any person with a staff role — but the safety now rests on the caller, so a future caller with a weaker grant (another job or bulk path) would silently be able to mint an account with staff roles.
- **Fix:** Re-run the platform's role-grant check (or an equivalent "actor may grant these roles" assertion) inside the direct write for session callers, skipping it only for the job and seed contexts.
- **Apply elsewhere:**
  - None found — the pilot seed and operator init use the same write from shell-only code.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/person-accounts.ts:130`

- `allowedKinds` defaults to `club_admin`; the coordinator path is reachable only through the bulk flag and re-checks IL-D03 reach under the person's row lock, answering 404 like an unknown id outside the reach. Covered.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Privilege grant requires a higher privilege | risk surfaced | nit above — check moved from platform to caller |
| Tenant/organization from session, not payload | covered | organization scope and validated selection |
| Roles resolved inside the tenant only | covered | `Role` lookup filtered by `tenantId`; unknown role aborts |
| Duplicate account / race | covered | per-tenant hash check plus unique index → `email_taken` |
| Audit trail of account creation | covered | same-transaction entry, actor = session user |
| Personal data in audit payload | covered | `replayable: false`, ids-only snapshot |
| Invitation link base from Host header | covered | club's stored address |
| Template injection in the e-mail | covered | club name passed as an i18n parameter into a React e-mail, escaped |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1906` — the follow-up on the same account and invitation path.
- Audit every caller of the foundation `createAccount` helper for the grant it runs under, now that the role-grant check lives in the callers.
- `om-auto-sec-report-pr pr:1818 --deep-scan` — compare the direct user write against the platform command for any other side effect (ACL cache invalidation, role-floor rules) it no longer triggers.

## PR #1814 — fix(people): keep import row decisions disabled until the rows are read again (#1795)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1820` — the server side of the same review queue.

### [Info] A04 Insecure Design — `packages/app/src/modules/people/components/imports/ImportRecord.tsx`

- **What:** A client-only fix: row actions stay disabled until the refresh finishes and the `PUT` answer's lock token goes into the cached rows; the server's per-row optimistic lock is unchanged and still refuses a stale token with 409.
- **Why:** The concurrency control stays on the server; the UI now just stops sending spent tokens.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| TOCTOU on row decisions | covered | server optimistic lock unchanged |
| Access control | not applicable | no route or command changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1820` — the bulk decision route on the same rows.
- The PR names other panels that release buttons before refresh; no security impact expected, the server lock decides.
- `om-auto-sec-report-pr pr:1828` — the reader behind these rows.

## PR #1787 — docs(specs): close out the section vocabulary spec (#1765)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1787` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `spec close-out`
- Section vocabulary spec closed out; docs only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1808 — docs(specs): fixture import from a template or a paste (#1780)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1808` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `fixture import spec, Security section`
- Design reviewed: authorization by `activities.manage` plus the group grant, foreign ids answer 404, the file is read in memory and never stored, the commit re-classifies instead of trusting the preview. Good. Points to hold at implementation: the 403 `scope_denied` for another section of the same club must not reveal group existence across clubs (club B stays 404); a size, row and cell-length cap must be enforced before parsing the XLSX (decompression ratio, not only file size); the paste path (phase 3) must treat pasted text as untrusted HTML-free text.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1804 — docs(specs): personal calendar subscription feed (#1772)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1804` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `calendar feed spec, Security section`
- Thorough threat model: 256-bit token stored as hash, uniform 404 for unknown, foreign, expired or revoked tokens, club-host check, per-token and per-client limit, `private, no-store`, `noindex`, `no-referrer`, grants recomputed on every read, minimum content by default. The code on `main` follows it (`activities/services/calendar-feeds.ts`, route headers). Residual: the token travels in the URL path, so proxy logs hold it for their retention (documented, `edge-proxy.md` step 7); the feed GET writes `last_read_on` at most once a day (an S8.6 deviation approved in Q-CF10).

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1789 — fix(docker): drop the shadowed public modules again after COPY in an Enterprise image (#1750)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `Dockerfile:85`

- **What:** After `COPY . .` the builder re-runs `dropShadowedAppModules` (`scripts/enterprise-overlay.mjs:165`) so the overlay package's module files win over the public ones; this makes the built image match the reviewed overlay (no stale public copy of a module the package replaces). Public builds skip the step (`/enterprise-overlay` absent); no secret, ARG or mount is added.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Build secrets in image layers | covered | no ARG/secret added; `dockerfiles:check` unchanged |
| Image content matches source | covered | shadowed modules dropped after COPY |

**Next steps — go deeper**

- **[recommended]** Audit the overlay's module replacement for ACL/guard parity: an Enterprise copy of a module must keep the public module's route metadata and interceptors.

## PR #1786 — docs(specs): close-out check of the exercise library spec — criteria ticked, stays In progress (#1767)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1786` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `spec close-out check`
- Exercise library criteria ticked, spec stays In progress. Docs only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1785 — docs(specs): family invitations after the import — bulk invite, joined counter, one reminder (#1759)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1785` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `family invitations spec, Security section`
- Design reviewed: plan limited to the session scope, body ids intersected with the plan (a foreign id is skipped like an unknown one), coach refused, administrator-only whole-club pick, 600 mails per club per hour, bulk audit entry with counts and `replayable: false`, reminder token only in `secret_params` until the final state, e-mail decrypted in memory. Sound. At implementation: the reminder raw token must never reach events, logs or the delivery row after the final state; invitation links must keep the existing hash, expiry and `no-referrer` rules of Q-IL05.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1784 — docs(specs): "Start of the club" checklist in the administrator's panel (#1760)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1784` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `"Start of the club" checklist spec`
- Checklist in the administrator panel: reads counts of existing modules and links to their pages. It must read each module through its own service in the caller scope and show no personal data. No new public surface is specified.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1783 — docs(compliance): every open lawyer item in one table (#1761)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1783` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `lawyer item table`
- Consolidated legal questions (GDPR bases, retention, invitations); no secrets or personal data. Several items (E53 invitation basis, calendar feed content, declarations) gate production enablement; they are tracked here, not decided.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1753 — chore(platform): register usage_statistics in the Enterprise switch and remove the usage code from pilot_register (#1750)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A08 (info only). Deep vectors surfaced: none.
- Recommended next run: audit the Enterprise `usage_statistics` and `pilot_register` modules — the operator guard now lives there and is not in this repository.

### [Info] A01 Broken Access Control — `packages/app/src/modules/pilot_register/lib/club-tables.ts:18`

- **What:** The removed operator usage route and page leave no dangling handler; the `pilot_register_usage_days` table that the shipped migration still creates stays covered by the club catalogue (declared by `pilot_register` unless `usage_statistics` is registered), and the ACL keeps only `pilot_register.view`/`.manage`.
- **Why:** `export-club`/`delete-club` keep working; no orphan feature or route.
- **Fix:** None needed.

### [Info] A08 Software and Data Integrity Failures — `scripts/enterprise-overlay.mjs:165`

- **What:** The overlay now deletes every public app module folder the Enterprise package ships under the same id, so the package's own operator guard and licence gate run instead of the public copy.
- **Why:** Without it an app file would silently override the package file of the same path; the step runs only on throwaway checkouts.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dangling routes/ACL after removal | covered | route, page, command and feature removed together |
| New tenant table coverage | covered | `pilotRegisterClubTables` |
| Supply chain (overlay) | covered | lockfile diff gate unchanged; only folder removal added |
| Enterprise module guards | inconclusive (next step) | code not in this repository |

**Next steps — go deeper**

- **[recommended]** Audit the Enterprise `usage_statistics` operator routes for the operator-tenant check — they replaced the public route removed here.
- `om-auto-sec-report-pr pr:1399` — the usage contributors that remain in the public modules.
- Audit `dropShadowedAppModules` callers — a misnamed package folder would delete a public module in the image build.

## PR #1782 — docs(ops): production go-live checklist (#1762)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1782` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `production go-live checklist`
- Checklist names owner actions (VPS, DNS, backups, monitoring, Vault cutover, no default super-administrator on production). No credential, address or IP is written. The G-11 line (no default `acme.com` super-administrator on production) is a good control; keep it a blocking gate.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1755 — chore(verify): entity-tables:check — fail when two entities map to the same table (#1754)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A04 Insecure Design — `packages/app/scripts/check-entity-tables.mjs:203`

- **What:** A static gate that fails when two entities map to one table; besides the ORM start failure it prevents, it removes a class of silent cross-module data mixing (one module reading another's rows through a shared table name).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cross-module data mixing | covered | duplicate table names refused |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1751 — ci(release): run release-please nightly with a token that starts CI (#732)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 1 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: secret over-scoping for a third-party action.
- Recommended next run: audit the fine-grained `MERGE_TRAIN_TOKEN` scopes against what each consumer needs.

### [Minor] A08 Software and Data Integrity Failures — `.github/workflows/release.yml:61`

- **What:** The third-party `googleapis/release-please-action` now receives `MERGE_TRAIN_TOKEN`, the owner's fine-grained token with Contents, Pull requests, Issues and **Workflows** write on the repository, instead of the job-scoped `GITHUB_TOKEN`.
- **Why:** The action is pinned by SHA (good), but Renovate's weekly "GitHub Actions" group moves that pin; one compromised upstream release accepted in review would run with a long-lived owner credential that can push workflow files and starts CI (which `GITHUB_TOKEN` pushes deliberately cannot), instead of a token that expires with the job.
- **Fix:** Mint a short-lived token for this job only from a dedicated GitHub App (`actions/create-github-app-token`, Contents + Pull requests write, no Workflows), or a separate fine-grained token without Workflows/Issues, and keep `MERGE_TRAIN_TOKEN` for the repository's own `scripts/merge-train.mjs`.
- **Apply elsewhere:**
  - `.github/workflows/merge-train.yml:61` — same pattern, different context — worth a look: the same token, but given to the repository's own script from `main` (sparse checkout, no PR code), so the exposure is the repository's code, not a third party.

### [Info] A01 Broken Access Control — `.github/workflows/release.yml`

- **What:** `skip-github-release: true` keeps tag creation with the owner (tag ruleset `v* tags: owner only`), the release PR opens as a draft that the merge train skips, and production still waits for the `production` environment approval, so the broader token cannot cut or deploy a release on its own.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets reaching third-party actions | risk surfaced | `.github/workflows/release.yml:61` |
| Action pinning by SHA | covered | release-please pinned (v5.0.3 verified in PR #1831) |
| Release/tag forgery | covered | no tag or GitHub release from the workflow |
| Workflow trigger trust | covered | `schedule` + `workflow_dispatch` only, `github.repository` guard |

**Next steps — go deeper**

- **[recommended]** Audit the scopes of `MERGE_TRAIN_TOKEN` against each consumer (merge train, release-please) and split it — the token is the repository's most powerful CI credential.
- Audit `docs/ops/github-settings.md` for who may dispatch `release.yml` and `deploy.yml` (environment reviewers, branch rules).
- `om-auto-sec-report-pr pr:1425` — the merge-train script that holds the same token.

## PR #1752 — docs(analysis): gap analysis for the next scope — ranked proposals (#24)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1752` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `gap analysis`
- Ranked proposals for the next scope; product text only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1749 — docs(runs): re-check #1690 — every exercise library phase is merged; content reviews pending
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1749` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run log (docs only)`
- Run log re-checking exercise library phases; no secret or personal data.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1748 — feat(training): starter sets for swimming and other disciplines — exercise library phase 5 (#1738)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none (data files and their validation only).
- Recommended next run: `om-auto-sec-report-pr pr:1746` — the sync command that loads these files.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Deserialization of starter files | covered | validated by `checkStarterFile` with per-discipline tag lists |
| Secrets or personal data in data files | covered | drill texts only, no names or addresses |
| Request surface | not applicable | no route, command or page changed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1746` — the operator command that writes these rows into the public library.
- Audit starter texts for third-party copyright before listing them `public`.
- `om-auto-sec-report-pr pr:1735` — the public routes that serve them.

## PR #1747 — fix(training): own wording for sharing, rating and reporting an exercise (#1743)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none (error codes and wording only).
- Recommended next run: `om-auto-sec-report-pr pr:1735` — the commands whose error codes this renames.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Error-code existence oracle | covered | new codes are subject-specific variants of existing 409/422 codes; unknown or other-club exercises still answer 404 |
| Minimal error shape | covered | codes only, no internal detail |
| Request surface | not applicable | no new route or scope change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1735` — the sharing commands themselves.
- `om-auto-sec-report-pr pr:1709` — the exercise routes these errors surface on.
- Audit `training/lib/error-codes.ts` statuses for 403 vs 404 on cross-club ids.

## PR #1745 — feat(foundation): generic tenant prefix deny and feature deny registry (#1744)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 5 findings: 0 blocker, 0 major, 1 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: path normalisation mismatch between the deny and the route matcher.
- Recommended next run: audit of the private Enterprise package's `di.ts` registrations against the deny registry. They decide what the seam actually closes, and no public entry registers anything.

### [Minor] A01 Broken Access Control — `packages/app/src/modules/foundation/lib/tenant-deny.ts:150`

- **What:** `prefixMatches` compares the request path with the registered prefix case-sensitively. The platform route matcher (`matchRoutePattern` in `@open-mercato/shared/dist/modules/registry.js:68`, used by `findApiRouteManifestMatch` and `findRouteManifestMatch`) compares static segments case-insensitively. A path whose module segment differs only in letter case therefore reaches the route but matches no deny entry.
- **Why:** The tenant prefix deny is a defence-in-depth layer. When an Enterprise entry registers it for an operator-only module, a refused caller who changes the case of the path skips it and reaches the route's own feature checks. If an Enterprise route relied on `allows` alone, the route would answer.
- **Fix:** Lower-case both sides before `prefixMatches` (prefixes when registered, the path in `matchingPrefixDenies`), or decide on the matched manifest route's canonical `path` instead of the raw request path. Add a unit test with a mixed-case path.
- **Apply elsewhere:**
  - `packages/app/src/app/(backend)/backend/[...slug]/page.tsx:114`: same pattern, same risk. The page catch-all passes the raw `pathname` to `tenantPrefixDenied('page', …)`, while `findRouteManifestMatch` matched it case-insensitively.
  - `packages/app/src/app/api/[...slug]/route.ts:537`: same pattern, same risk (API catch-all, raw `/api${pathname}`).

### [Info] A01 Broken Access Control — `packages/app/src/app/api/[...slug]/route.ts:513`

- A route's `beforeAuth` hook runs before the tenant prefix deny at line 537. A denied prefix's sessionless pre-auth code (a rate limit or a webhook pre-check) still runs and can answer with something other than 404, which shows the route exists. Acceptable by design. Keep `beforeAuth` free of data reads in modules that a deny closes.

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/lib/tenant-deny.ts:169`

- The deny covers only `/api/**` through the catch-all and `/backend/**` pages. Frontend and member pages (`/club/**`, `/p/**`), dedicated `src/app/api/**/route.ts` handlers, command-bus entry points, AI tools, search and the platform entity/query routes are not covered. The module's own feature checks plus the feature deny strip remain the real gate. `allows` fails closed on a throw or a non-`true` answer, which is good.

### [Info] A01 Broken Access Control — `packages/app/src/modules/foundation/services/feature-deny.ts:59`

- The feature deny is enforced by rewriting `role_acls`/`user_acls` (at the end of `foundation sync-role-acls-if-changed`, on every run, and in `createClub` at `club_core/services/club-onboarding.ts:204`), not at check time. Anything that re-grants afterwards keeps the feature until the next pre-deploy run: a direct platform `auth sync-role-acls` or a role edit by a holder of the platform ACL features. Club administrators hold no `auth.*` ACL feature, and `appliesToTenant` fails closed, so this is noted only. The strip also ignores a role's `isSuperAdmin` flag. No club role holds it today.

### [Info] A01 Broken Access Control — `packages/app/src/modules/foundation/data/queries.ts:790`

- `listTenantsWithAcls` is a new cross-tenant read (tenant ids only). It is listed in the AGENTS.md approved exceptions (#1744 owner decision), is reached only from the shell commands `foundation sync-role-acls-if-changed` and `foundation acl-deny status`, and every further read and write is narrowed to one listed tenant. It matches the approved shape.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Path normalisation between guard and router | risk surfaced | `foundation/lib/tenant-deny.ts:150` (case) |
| Fail-open on guard error | covered | `allows` throw or non-true answers deny; `appliesToTenant` throw applies |
| Guard ordering vs route checks | covered | after auth resolution, before `checkAuthorization` and `apiRequestGuard` |
| Shared registry singletons keyed without scope | covered | global store holds static entries only; the scope comes from the caller's session |
| Cross-tenant system-scope read | covered | approved shell-only listing, ids only |
| Cache invalidation after ACL change | covered | `rbacService.invalidateTenantCache` after the strip |
| Feature-flag bypass (UI vs API) | inconclusive (next step) | depends on what the private package registers |
| Error shape leaks | covered | denied prefix answers the generic 404 |

**Next steps — go deeper**

- **[recommended]** Audit the private Enterprise package's `registerTenantPrefixDeny`/`registerFeatureDeny` entries (operator_crm, customers, usage_statistics). They decide which routes and features the seam actually closes for club tenants.
- `om-auto-sec-report-pr pr:1825`: the page-gate ordering that builds on this seam.
- `om-auto-sec-report-pr pr:1739`: the platform `customers`/`feature_toggles` default grants this seam is meant to strip.
- Audit every guard in the API and page catch-alls (`apiRequestGuard`, access-restriction middleware) for the same case-sensitive path comparison against the case-insensitive platform matcher.

## PR #1746 — feat(training): the football starter base — exercise library phase 4 (#1736)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1735` — the starter rows are served through phase 3's public routes.

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/training/services/starter-sync.ts:45`

- **What:** the shell-only `training starter-sync --file` reads any path the operator names and validates it with `checkStarterFile` (`packages/app/src/modules/training/services/starter-sync.ts:56`) before writing starter rows into the library scope.
- **Why:** content then appears to every club and, at `public`, to guests; the schema check is the only gate, which is adequate for an operator-run shell command.
- **Fix:** none required; keep the command shell-only and the files reviewed in pull requests.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Library scope (approved exception) | covered | `syncStarter` writes the configured library scope only; shell-only, listed in `AGENTS.md` |
| Deserialization | covered | `JSON.parse` + zod schema; no dynamic import |
| Path traversal | not applicable | operator-supplied path on the shell only; default reads a fixed directory |
| XSS of starter text | covered | rendered as React text |
| Request surface | not applicable | one-line change to an existing route's source filter |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1735` — the public read and image routes serve the starter rows.
- Audit the starter files' licence notes (`sourceNote`) for third-party content rights before `public` visibility.
- `om-auto-sec-report-pr pr:1748` — further starter sets.

## PR #1735 — feat(training): exercise library phase 3 — share exercises with ratings, reports and moderation (#1690)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Top OWASP categories: A04, A05. Deep vectors surfaced: shared rate-limit key fallback, shared-cache lifetime after withdrawal.
- Recommended next run: `Audit the platform rate limiter's client-address resolution in production` — decides whether the nit below is real.

### [Nit] A04 Insecure Design — `packages/app/src/modules/training/api/library-shared.ts:47`

- **What:** when the client address cannot be resolved, guest reports use the platform's shared fallback key both for the rate-limit bucket and for the "one report per address and exercise" key (`publicReporterKey`).
- **Why:** behind a misconfigured proxy every guest shares one key, so the first guest report of an exercise blocks every later one (409) and five reports an hour exhaust guest reporting for everyone; guest reports never hide an exercise, so the impact is lost moderation signal only.
- **Fix:** refuse a guest report (or skip the per-address dedupe) when only the fallback key is available, and log it so the proxy depth can be fixed.
- **Apply elsewhere:**
  - `packages/app/src/modules/training/services/library.ts:1399` — same pattern, same risk — the outline guest report `reportAsGuest` uses the same address helper.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/training/api/public/library/exercises/[id]/route.ts:33`

- **What:** the public read is cached `public, s-maxage=60` and the public image `public, max-age=300, s-maxage=300` (`packages/app/src/modules/training/api/library-shared.ts:36`).
- **Why:** after a withdrawal, a lowered club level or an operator removal, a CDN or browser may keep serving the exercise for up to five minutes; acceptable for a takedown, but worth knowing for a copyright removal.
- **Fix:** none required; a takedown runbook could purge the edge cache.
- **Apply elsewhere:** None found.

### [Info] A04 Insecure Design — `packages/app/src/modules/training/data/queries.ts:176`

- **What:** the auto-hide counts distinct reporting clubs only (`rater_organization_id is not null`), so sessionless guest reports can never hide a shared exercise (threshold 3 clubs).
- **Why:** removes the anonymous take-down abuse vector; guest reports still reach the operator's moderation list.
- **Fix:** none; keep this invariant under test.
- **Apply elsewhere:** None found.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/training/services/library.ts:757`

- **What:** a guest report stores its free-text note (max 500) in the library tenant, keyed only by an HMAC of the client address; no erasure path reaches it.
- **Why:** a guest who writes personal data into a note cannot have it erased except through operator moderation; the club-side report sets `replayable: false` correctly.
- **Fix:** delete report notes when moderation closes the report, or set a retention.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Library scope (approved exception) | covered | every read/write uses `requireScope()` (configured library tenant); club writes go only through the allow-listed commands |
| Publish authorization | covered | `authorizeExercise` (author, section coordinator, administrator), club library level cap, terms and image-rights confirmation |
| Rating manipulation | covered | one rating per HMAC rater key, only after a server-recorded use; outline origins are server-controlled (`lib/outline.ts:155`) |
| Report-driven take-down by guests | covered | guest reports do not count toward the hide threshold |
| Rate limits on sessionless routes | covered | 120/min reads, 5/hour reports per client address; see nit |
| Personal data on public surfaces | covered | club name and "First L." only with name consent; no ids of the source club or exercise in the view |
| Audit `command_payload` | covered | report command `replayable: false`; publish/rate inputs hold no personal data |
| New `tenant_id` table in `lib/club-tables.ts` | covered | `training_library_exercises` added |
| Erasure of a person / a club | covered | `stripAuthorIn` strips author names of shared exercises; `eraseRater`/`eraseClub` cover both subjects |
| XSS on the public page | covered | React text rendering; licence link uses a constant URL with `noopener noreferrer` |
| Indexing of public content | covered | `robots: noindex, nofollow` until Q-O03 |
| Raw SQL | covered | `reportingClubs` and rating totals are parameterized |

**Next steps — go deeper**

- **[recommended]** Audit the platform rate limiter's client-address resolution (`trustProxyDepth`) on the production edge — every sessionless per-address limit in the app depends on it.
- Audit `training` moderation CLI (`library-moderate`) for an audit trail of operator decisions.
- `om-auto-sec-report-pr pr:1746` — the starter base writes the same shared table from a shell command.

## PR #1742 — feat(club_core,ui): section vocabulary phase 4 — the club override (#1740)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1742 --deep-scan` — confirm every renderer of the vocabulary id maps it through a fixed catalogue.

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/club_core/commands/sections.ts:162`

- **What:** The section `vocabulary` and the club `clubVocabulary` accept short text in the validators (`packages/app/src/modules/club_core/data/validators.ts:93`) but the commands allow only `VOCABULARY_IDS` (422 otherwise), undo re-checks with `isVocabularyId`, and readers (`lib/vocabulary.ts`, the public section frame in `services/public-site.ts`) fall back to the discipline default for anything else; the value selects i18n catalogue words and is never rendered as text.
- **Why:** No stored XSS on the public page and no mass assignment; the fields sit on existing tables and the existing section/settings permissions (club administrator) apply.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Input validation / allow-list | covered | `isVocabularyId` in commands |
| Stored XSS on public page | covered | id selects catalogue words |
| Mass assignment | covered | strict schemas, explicit patch fields |
| ACL per method | covered | unchanged section and settings routes |
| Undo replays an invalid stored value | covered | re-checked on undo |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1742 --deep-scan` — check every renderer of a vocabulary id uses the catalogue fallback.
- `om-auto-sec-report-pr pr:1913` — the other settings field of the window.

## PR #1739 — chore(platform): enable customers and feature_toggles only inside the Enterprise switch
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 1 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: default role grants reaching club roles.
- Recommended next run: audit of the private Enterprise package's feature deny entries for `customers.*`, `feature_toggles.*` and `auth.users.list` in club tenants.

### [Minor] A01 Broken Access Control — `packages/app/src/modules.ts:154`

- **What:** On an Enterprise build, the platform `customers` and `feature_toggles` modules grant their `defaultRoleFeatures` to the platform `admin` role (`customers.*`, `auth.users.list`, `feature_toggles.view`, `feature_toggles.manage`). Every club administrator holds that role (`CLUB_ADMIN_PLATFORM_ROLE = 'admin'`, `packages/app/src/modules/club_core/services/club-onboarding.ts:38`), and the role sync grants these features in every club tenant. No public code registers a feature deny that strips them. That depends entirely on the private package.
- **Why:** If the Enterprise package omits or narrows the deny, club administrators get the operator CRM surface, user listing and per-tenant feature-toggle overrides inside their own club. The data stays tenant-scoped, so there is no cross-club read. The result is unintended privilege and an operator-only surface exposed to clubs.
- **Fix:** Have the Enterprise package register a `registerFeatureDeny` for club tenants that covers `customers.*`, `feature_toggles.*` and `auth.users.list` (or the operator-only subset). Add a public overlay CI assertion (`foundation acl-deny status` empty and no such feature in a club role after `sync-role-acls-if-changed`).
- **Apply elsewhere:**
  - `packages/app/src/modules.ts:153`: same pattern, same risk (`feature_toggles` `admin` grants).

### [Info] A05 Security Misconfiguration — `packages/app/src/modules.ts:152`

- Public builds register neither module. The only public reference, the portal layout's `featureTogglesService` lookup, is wrapped in `try`. An Enterprise instance gets new platform tables and routes (`/api/customers/**`, `/api/feature_toggles/**`) whose cross-club isolation probes live in the private package's inventory (see PR #1825).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Wildcard grants reaching non-admin roles | risk surfaced | platform `admin` defaults reach club administrators |
| Feature-flag bypass | not applicable | build-time switch, both UI and API absent in public builds |
| Tenant isolation of new tables | inconclusive (next step) | platform modules are tenant-scoped; probes are private |

**Next steps — go deeper**

- **[recommended]** Audit the Enterprise package's feature deny and tenant prefix deny entries for `customers` and `feature_toggles` on club tenants.
- `om-auto-sec-report-pr pr:1745`: the deny seam and its case-normalisation gap.
- Audit `feature_toggles` per-tenant overrides to check whether any platform behaviour that matters for security reads a toggle a club admin could flip.

## PR #1741 — docs(specs): record owner decision on Q-SV09 and Q-SV11 for the section vocabulary (#1649)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1741` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `owner decisions Q-SV09, Q-SV11`
- Section vocabulary decisions; wording only. The read route returns section ids and wording ids only and hides non-public sections from members outside them (PR #1661).

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1737 — feat(training): the file-only outline — phase 2 (#1733)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A04, A09. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1735` — the library publish refusal of file-only outlines is the boundary that keeps these files inside the club; the sharing phase is where it is enforced.

### [Info] A01 Broken Access Control — `packages/app/src/modules/training/commands/outlines.ts:300`

- **What:** `training.outlines.create_from_file` runs the full create checks (trusted scope, the session/activity as the scope target, lock, one-outline rule) before any byte is stored and again inside the upload transaction; the route's form fields go through a strict schema (`packages/app/src/modules/training/data/validators.ts:59`) with no scope or group field, and the session's length default is read in the session's own scope only. Covered.

### [Info] A04 Insecure Design — `packages/app/src/modules/training/commands/library.ts:175`

- **What:** a file-only outline is refused by the library publish (`outline_needs_typed_parts`) and a typed outline's snapshot is an allow-list without `files`, so no uploaded PDF or photo reaches the library tenant (DD-OA06, BR-OA3). Covered.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/training/commands/outlines.ts:348`

- **What:** the command is not undoable and drops its input (`replayable: false`), logging ids only; when the coach leaves the topic empty the topic is derived from the uploaded file's name and is then part of the outline snapshot in the audit log like any typed topic (a file name can carry a person's name). Acceptable as outline content; worth knowing for erasure reviews.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope from payload on the multipart create | covered | scope from session; form fields strict, no scope keys |
| Refused create leaving stored bytes | covered | checks first, then one upload transaction that rolls back the attachment |
| Cross-club session/activity id | covered | lookups in trusted scope; unknown id answers 422 `outline_reference_invalid` |
| Upload checks | covered | shared `checkedOutlineFile` (magic bytes, caps, photo re-encode) |
| Files leaving the club through the library | covered | publish refusal + snapshot allow-list |
| Audit payload personal data | covered | `replayable: false`; topic-from-file-name noted (info) |
| Isolation probes for the new route | covered | inventory entry added |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1735` — confirms the publish refusal and snapshot allow-list hold for exercises shared on their own.
- Audit the series copy path (`copyIntoSessions`) for file sharing across sessions whose groups have different coaches — a file attached to the series is readable by every coach who may read any copy.
- `om-auto-sec-report-pr pr:1734` — the upload and file-serving foundation this phase reuses.

## PR #1722 — feat(club_documents,enrolment): participation declarations phase 3 — documents in the sign-up form (#1699)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A01, A05, A08. Deep vectors surfaced: none.
- Recommended next run: audit of the D-024 `clubCorePublicSite.clubFrame` callers as a set — this PR adds one more.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_documents/services/public-document.ts:120`

- Covered: the sessionless route uses the approved D-024 slug lookup (`clubFrame`, Q-PD15), then reads one version and its document by id inside the found tenant and organization only; a non-UUID id, unknown slug, foreign, draft, archived, deleted or group-wide document all answer the same 404; club texts only, no person or count. Rate-limited per client IP (120/min).

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/club_documents/api/public/[clubSlug]/versions/[versionId]/route.ts:23`

- Design note: the answer is shared-cacheable (`public, s-maxage=60`), so an archived document's text stays reachable for up to a minute; superseded versions of a published document stay readable by their UUID by design (an older form link keeps its text). Acceptable for club texts; staff guidance should keep personal data out of document bodies.

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/club_documents/services/signup-questions.ts:131`

- Covered: the public submit's answers only name version ids; `store` reloads each version in the form's scope and keeps it only for a published club-wide document or a section-wide one of the form's section, so a crafted answer cannot attach another club's or another section's document to an application.

### [Info] A01 Broken Access Control — `packages/app/src/modules/enrolment/lib/questions.ts:47`

- Covered: a contributed question `link` must be a same-site path (no scheme, no `//host`, no backslash), so no contributor can turn the public form into an off-site link; it opens with `rel="noopener noreferrer"`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Approved system-scope lookup narrows at once | covered | `clubFrame` then scoped reads only |
| Uniform 404 for foreign / unpublished targets | covered | one error code, no detail |
| Rate limit on sessionless route | covered | route metadata `rateLimit` |
| XSS in public document text | covered | `PrintBody` plain text through React |
| Open redirect / off-site link from the form | covered | same-site path regex |
| Mass assignment of answers to foreign documents | covered | `signupAnswerAllowed` |
| Clickjacking / framing of `/p/...` page | covered | global response headers (unchanged by this PR) |
| New tenant table in club-tables list | covered | `club_documents_signup_answers` added |
| Erasure of signup answers | covered | `clear` on application anonymisation/deletion; club deletion via club-tables |
| Acceptance confirmer spoofing | covered | confirmer derived from the accepted application's persons, not the payload |

**Next steps — go deeper**

- **[recommended]** Audit every caller of `clubCorePublicSite.clubFrame` / `clubForHost` for reads beyond the found scope — the list in `AGENTS.md` keeps growing.
- Audit the shared-cache headers of all `/api/*/public/*` routes for answers that vary by session or locale.
- `om-auto-sec-report-pr pr:1716` — reach of the staff paths that write confirmations.

## PR #1734 — feat(training): files on an outline — phase 1 (#1732)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 5 findings: 0 blocker, 0 major, 0 minor, 1 nit, 4 info; 0 withheld.
- Top OWASP categories: A01, A04, A05. Deep vectors surfaced: none exploitable; one integrity gap (undo after release).
- Recommended next run: `om-auto-sec-report-pr pr:1735` — the exercise library phase 3 shares exercises with images across clubs through the library tenant, the one place where outline media could leave a club.

### [Nit] Out of scope (not OWASP) — `packages/app/src/modules/training/commands/outlines.ts:455`

- **What:** `training.outlines.delete` is undoable but releases the outline's files right after the commit when no other live outline references them (`releaseUnusedFiles` counts only `deleted_at is null` rows, `packages/app/src/modules/training/data/queries.ts:18`); an undo then restores an outline whose `files` point at released attachments.
- **Why:** the restored outline lists files that answer 404 (data loss for the coach, no cross-club exposure); the same holds for exercise images.
- **Fix:** keep files of a soft-deleted outline until its undo window ends (count soft-deleted rows inside the window, or release from a delayed job), or make the undo refuse with a clear message when a file is gone.
- **Apply elsewhere:**
  - `packages/app/src/modules/training/commands/images.ts:174` — same pattern, different context — worth a look — exercise image removal releases at once too, but that command is not undoable.

### [Info] A01 Broken Access Control — `packages/app/src/modules/training/api/outlines/[id]/files/[attachmentId]/route.ts:126`

- **What:** a file is served only through an outline found in the session's trusted scope (`readOutline` filters tenant and organization, then `assertInScope`), only when that outline's server-owned `files` list holds the attachment id, and the platform `readScoped` re-checks owner entity, owner assignment, private partition and the caller's auth scope; add/remove take ids only (strict schemas) and the outline update ignores any client `files` (DD-OA07). Covered; another club's ids answer 404, and the isolation inventory gained probes for the routes.

### [Info] A05 Security Misconfiguration — `packages/app/next.config.ts:214`

- **What:** the inline PDF/photo response gets `Content-Security-Policy: default-src 'none'; sandbox` and `nosniff` from a dedicated `next.config.ts` entry, because the global CSP overrides a header set by the route (lesson `jsonb-text-like-and-route-headers-under-next-config`); `Cache-Control: private, no-store`, a fixed ASCII `filename` and an encoded `filename*` are set. Covered; any other route that serves user files inline needs its own config entry.

### [Info] A04 Insecure Design — `packages/app/src/modules/training/data/queries.ts:11`

- **What:** the PR fixed a latent defect: the old reference count matched `parts::text like` against a JSON spelling `jsonb::text` never produces, so a shared exercise image was released while session copies still referenced it; the new count uses a parameterized JSON path over `parts` and `files`. Fixed on main.

### [Info] A04 Insecure Design — `packages/app/src/modules/training/api/outline-file-upload.ts:201`

- **What:** formats are decided by magic bytes with per-kind size caps (10 MB PDF, 5 MB photo, 5 files per outline under the row lock), photos are re-encoded without metadata, and the platform caps the multipart body before parsing; PDFs keep their own metadata and are not malware-scanned (a documented spec decision: files reach only coaches of the same club who may read the outline).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cross-club id replay on file read/remove | covered | trusted-scope outline lookup + server-owned list + platform owner check |
| Mass assignment of `files` through outline update | covered | strict schemas; update keeps stored `files` |
| Content-type from header vs magic bytes | covered | `checkFileBytes` on bytes; stored mime from the check |
| Inline rendering XSS (PDF scripts, sniffing) | covered | sandbox CSP + nosniff via `next.config.ts` |
| Image metadata (GPS) leakage | covered | re-encode on upload; PDFs keep metadata by design |
| Decompression / oversized body | covered | platform multipart limit before parse; size caps |
| TOCTOU on the 5-file limit | covered | re-check under the outline lock in `persistLink` |
| Audit log personal data (file names) | covered | `replayable: false`, context holds the attachment id only |
| Release while still referenced | covered | JSON-path count across `parts` and `files` (fixed here) |
| Release vs undo of delete | risk surfaced | nit above (availability, not exposure) |
| New tenant table / club-tables | not applicable | jsonb column on an existing table |
| Data export | covered | name, kind, size, attachment id only, never bytes |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1735` — shared exercises carry images into the library tenant and back into other clubs; the copy path is the only cross-club media flow.
- Audit every `next.config.ts` header entry against the routes that serve user bytes inline (`/api/attachments/file`, outline images, club materials) — the route-header override is silent.
- `om-auto-sec-report-pr pr:1737` — the file-only outline reuses this upload path with a create target chosen from the form.

## PR #1731 — docs(upstream): mark five Open Mercato reports filed (#13076-#13080)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1731` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `upstream records marked filed`
- Front-matter status and issue numbers (#13076-#13080) only; reports are about UI and DX gaps, none a vulnerability.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1719 — docs(training): record owner decisions Q-EX08 and Q-EX15 for the exercise library (#1690)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1719` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `owner decisions Q-EX08, Q-EX15`
- Exercise library decisions; no security-relevant change.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1725 — feat(training): exercise library phase 2 — exercises of published outlines (#1723)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A03. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1735` — the shared-exercise half of the same search adds sessionless routes.

### [Info] A01 Broken Access Control — `packages/app/src/modules/training/services/library-disciplines.ts:24`

- **What:** the shell-only `training library-disciplines` lists every club through `clubCoreClubList.listClubs({ kind: 'shell' })` and writes each club's entries in that club's own scope through `trainingLibrary.setDisciplines`.
- **Why:** this is the approved cross-club caller named in `AGENTS.md` (Q-EX13); it never takes a scope from a request.
- **Fix:** none; keep it off any request path.
- **Apply elsewhere:** None found.

### [Info] A03 Injection — `packages/app/src/modules/training/data/queries.ts:254`

- **What:** the union search of library exercises is raw SQL; every value is a bound parameter, but the visibility and kind array literals are joined from arrays (`{a,b}`) before binding.
- **Why:** safe because both arrays come from internal constants (`visibilitiesFor`, `sharedKindsFor`); a future change that fed request values into them would allow array-literal tampering of the filter.
- **Fix:** bind them as real arrays (`?::text[]` with a JS array) or keep the comment that they must stay server constants.
- **Apply elsewhere:**
  - `packages/app/src/modules/training/data/queries.ts:298` — same pattern, same risk — the `kinds` literal in the same function.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Library scope (approved exception) | covered | `searchExercises`, `outlineExercise` read only the configured library tenant and organization |
| Visibility filter for a club viewer | covered | listed entries at `clubs`/`public` only; withdrawn outline answers 404 |
| Stale ref replay | covered | outline exercise ref carries a content hash; a changed exercise answers 409 `exercise_changed` |
| Feature metadata per method | covered | `training.library.use` on the new routes |
| Image read of a library exercise | covered | through the entry's own image read with expected owner and private partition |
| Pagination cap | covered | `pageSize` max 50, `q` max 200 |
| SQL injection | covered | parameterized; see info finding |
| Cross-club write | not applicable | reads only; loads copy into the caller's own outline |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1735` — adds publish, rating, reporting and public reads.
- Audit raw SQL in `training/data/queries.ts` for array-literal construction from any non-constant input.
- `om-auto-sec-report-pr pr:1746` — the starter base adds another writer of the same table.

## PR #1715 — feat(activities): attendance statistics phase 2 — Start card, unsettled sheet and staff list (#1706)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A03, A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1714` — family-facing reader of the same rule set.

### [Info] A03 Injection — `packages/app/src/modules/activities/data/queries.ts:125`

- **What:** `settledMarksOf` builds a Postgres array literal by joining occurrence ids into one string and binds it as a single parameter cast to `uuid[]`.
- **Why:** not injectable today (the value is a bound parameter and the ids are uuids read from the database in the caller's scope), but a future caller passing request-supplied ids would turn malformed input into a cast error (500) instead of a validation error.
- **Fix:** bind a JavaScript array (or validate ids as uuids inside the helper) so the helper is safe regardless of caller.
- **Apply elsewhere:**
  - None found in the files this PR touched.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/attendance-stats.ts:465`

- Covered: `GET groups` computes the same reach as the group route (administrator grant for the whole club, coordinator grant per section, coach grant per group, each re-checked with `grantContaining`); a foreign or out-of-reach `sectionId` answers 404; the 422 above 200 groups returns only the caller's own sections; page size capped at 100; `GET overview` requires `.view_own` in metadata and reads only the caller's coached groups.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Coordinator listing other sections | covered | coordinator ids only with `.view`; TEST-ST06 404 for the pool section |
| Coach with `.view_own` listing beyond coached groups | covered | `OWN_REPORT_KINDS` = `coach` |
| Cross-club `sectionId` | covered | inventory `foreign-ref` probe; 404 |
| Information in error bodies | covered | 422 lists only sections already in reach |
| Pagination caps | covered | max page size 100, 200-group bound |
| Raw SQL | risk surfaced | info only, `data/queries.ts:125` |
| Scope keys in raw SQL | covered | tenant + organization bound |
| Caching | covered | `private, no-store` |
| Performance / DoS | covered | TEST-ST10, chunked plain-row reads |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1714` — the guardian/member view.
- Audit raw `em.execute` helpers in `activities/data/queries.ts` for caller-supplied ids — make each helper safe on its own.
- Audit `scopeContract` `club_admin`/`coordinator` grant derivation that `readGroupList` relies on for whole-club reach.

## PR #1730 — fix(ops): Enterprise staging image builds without a module vereino-enterprise does not have yet
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A05 Security Misconfiguration — `Dockerfile:93`

- **What:** With `ENTERPRISE_SKIP_MISSING_MODULES=true` (set only by `enterprise-staging-image.yml`) `scripts/enterprise-switch.mjs --skip-missing` removes from `modules.ts` every Enterprise module the fetched package lacks; staging then runs without that module's routes and guards, which fails closed (no route) rather than open. The default (production and local builds) still refuses the build, and the workflow annotation lists only module ids already public in `modules.ts`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Environment-specific behaviour | covered | skip only in the staging image build argument |
| Closed-code leakage in public logs | covered | `--warn-only` prints module ids only |

**Next steps — go deeper**

- **[recommended]** Confirm no production build path sets `ENTERPRISE_SKIP_MISSING_MODULES` (deploy.yml builds the public shape only today).

## PR #1728 — fix(activities,groups,communication,account_links): lapsed-club member-page reads handle their 403 (#1727)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1291` — the server-side side of the same restriction.

Client-only change: member-page reads send `OWN_FORBIDDEN_HEADERS` or wrap in `nullWhenForbidden` so a by-design 403 of a lapsed club shows the section's own state instead of the platform toast. No server authorization changed.

### [Info] A01 Broken Access Control — `packages/app/src/modules/foundation/components/SecondFactorReset.tsx:48`

- **What:** in a lapsed club the API guard refuses the member's own identity-links and second-factor reads (now shown as the section's error state); a member there cannot review their sign-in methods until the club is restored. Not a weakness — the guard fails closed — but worth checking against the data-subject-rights allow-list (#1233) if self-service security settings should stay reachable.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Authorization moved to client | not applicable | server guards unchanged; UI only hides |
| 403 handling per AGENTS.md rule | covered | `nullWhenForbidden` / `OWN_FORBIDDEN_HEADERS` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1291` — server-side restriction paths of linked clubs.
- Audit `apiPathAllowedWhileRestricted` against the security-settings routes a member needs in a lapsed club.

## PR #1721 — feat(payments): orders.hand_over accepts a system job caller (#1718)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1657` — the read service a future job caller of this command will pair with.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/commands/group-charges.ts:388`

- **What:** `handOverAccess` grants `system_job` with the job scope source only when the context has no session and carries the system-actor flag; the order lookup narrows to `trustedScopeOf(ctx, access.scopeSource)` and the group and participant checks (403 `charge_out_of_scope`) still run.
- **Why:** a session can never select the job grant, so no HTTP caller gains club-wide hand-over; a job of another club finds nothing (404); no consumer dispatches it yet.
- **Fix:** none needed; a future subscriber that dispatches it must take the scope from its own job context, not from the event payload.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Session reaching the job grant | covered | `!ctx.auth && ctx.systemActor === true` |
| Background job scope | covered | job tenant only; cross-club order answers 404 |
| Idempotency | covered | 409 `order_already_handed_over` under row lock |
| Audit attribution | covered | `handedOverByPersonId` null for a job, audited |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1657` — review the paired read service and its scope contract.
- Audit the first subscriber or job that dispatches `payments.orders.hand_over` for payload-derived scope.
- Audit `foundation` `jobScope`/`trustedScopeOf` with a job source for any path that builds a job context from request data.

## PR #1720 — feat(people): role sync keeps module-declared roles, no derived member for module-owned accounts (#1717)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: audit the Enterprise module that registers `people.moduleRoles.*` — it grants the declared roles itself.

### [Info] A01 Broken Access Control — `packages/core/src/roles.ts:393`

- No privilege escalation through the seam: a declared role is only kept when the user already holds it (the sync never grants it), catalogue roles (`vereino_member`, `vereino_coach`, …) can never be declared (`isCatalogueAuthRole`), and an invalid declaration or one registered under another module's token is dropped (`packages/app/src/modules/people/lib/module-roles.ts:53`). Granting and revoking a declared role is the declaring module's duty and needs its own review.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/role-sync.ts:65`

- `moduleOwnedAccount` only removes the derived `vereino_member` role (less access); `ownsAccount` receives the sync's trusted scope and EntityManager. A module that answers `true` wrongly can only narrow a member's access, not widen it.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Wildcard / escalated grants | covered | held roles only, catalogue excluded |
| Role-name spoofing | covered | declaration validated, own-module token only |
| Scope in module callback | covered | trusted subject scope |
| Untrusted input | not applicable | DI-only seam |

**Next steps — go deeper**

- **[recommended]** Audit the module that declares roles (Enterprise build) for where it grants and revokes them and in which scope.
- Audit stale `vereino_*` roles kept because a module was declared once and later disabled — the sync would then remove them, which is the safe direction.

## PR #1712 — docs(specs): training outline attachments — a PDF or a photo on an outline (#1694)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1712` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `outline attachments spec, Security section`
- Design reviewed: access only through an outline found in the caller scope whose server-owned `files` list names the file, club B ids answer 404, magic-byte type check, photos re-encoded without metadata, PDFs served sandboxed with `nosniff` and never on a public route, no file reaches the library tenant, export and club deletion cover the files, the upload hint warns against children lists. At implementation: set a size cap and a PDF page or decompression guard, serve with `Content-Disposition` and a `Content-Security-Policy: sandbox`, and keep the attachment owner-assignment rule (lesson `attachment-owner-assignment-and-release`).

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1726 — fix(club_core): a second pilot refresh on the same day declares no absences again (#1724)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1726 --deep-scan` — only if the pilot refresh gating itself (staging refusal, slug source) needs a fresh look; this PR does not touch it.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/lib/pilot-seed/refresh.ts`

- **What:** The fix changes how the staging-only pilot refresh picks a group's next session (existing plus planned sessions) and resolves a planned session's id from the seed ledger by natural key (`activities/services/pilot-refresh.ts`, `ledger.requireId`); the shared `declareNo` writes in the caller's `ctx.scope`.
- **Why:** Idempotency of the refresh is restored; the run still reaches only the slugs listed in `VEREINO_PILOT_REFRESH_SLUGS` or the operator's shell argument, refuses outside staging (unchanged, `club_core/services/pilot-refresh-nightly.ts`) and writes in each found club's scope (the approved exception in `AGENTS.md`).
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on writes | covered | `declareNo` takes `ctx.scope`; ledger keys under `refresh:<date>:` |
| Background job scope | covered | job and shell paths unchanged; slugs never from request or payload |
| Workflow idempotency | covered | two-run unit test asserts the second plan writes nothing |
| Production exposure | covered | staging refusal unchanged |
| Personal data | not applicable | synthetic pilot data only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1726 --deep-scan` — re-check the staging refusal and slug source of every `seed-pilot` / refresh entry point together.
- Audit `foundation/lib/pilot-seed.ts` ledger writes for any path that could resolve an id from another club's ledger rows.
- Audit the pilot seed's declaration writers for events or notifications that could reach real addresses on staging.

## PR #1709 — feat(training): exercise library phase 1 — own and club exercises loaded into outlines (#1690)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none (tenant isolation, upload handling and audit payloads covered).
- Recommended next run: `om-auto-sec-report-pr pr:1735` — phase 3 adds the sessionless surface on top of these exercises.

### [Info] A01 Broken Access Control — `packages/app/src/modules/training/commands/exercises.ts:181`

- **What:** the exercise loader of update, delete, image and undo narrows by `id` + `tenantId` only, not by `organizationId`.
- **Why:** safe today because one club is one tenant and `authorizeScoped` then checks the record target (author, section, club administrator) against the session's grants; a tenant that ever held two organizations would rely on that second check alone.
- **Fix:** add the trusted `organizationId` to the loader's filter as defence in depth.
- **Apply elsewhere:**
  - `packages/app/src/modules/training/commands/exercises.ts:200` — same pattern, different context — worth a look — the 404-peek of `authorizeExercise`.

### [Info] A01 Broken Access Control — `packages/app/src/modules/training/lib/exercises.ts:155`

- **What:** the club administrator reads, edits and (from phase 3) may publish every coach's `own` exercise; the spec states this (DD-EX01, "every exercise for the club administrator").
- **Why:** a coach's private drill can leave the club through the administrator's publish under the administrator's own terms acceptance; a deliberate design, recorded for the owner's awareness.
- **Fix:** none required; optionally require the author's own terms acceptance before an `own` exercise is shared by someone else.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read and write | covered | `services/exercise-view.ts` lists and reads with the trusted scope; another coach's own exercise reads as 404 |
| Cross-club id answers 404 | covered | `readExercise` returns null outside the scope; load into outline checks the source first |
| Feature metadata per method | covered | every new route method declares `requireAuth` + `training.outlines.write` |
| Upload content type by magic bytes | covered | `checkOutlineImage` on the buffer; stored file name rebuilt by `storedFileName`; `nosniff` on reads |
| Private storage partition | covered | `readScoped` with `requirePrivatePartition` and expected owner |
| Audit `command_payload` with personal data | covered | inputs hold drill text and tags only; the image travels outside the input |
| New `tenant_id` table in `lib/club-tables.ts` | covered | `training_exercises` added |
| Erasure / data export | covered | exercises in the person export; departure keeps them with the club (Q-EX09), names come live from `people` |
| SQL injection | covered | ORM filters, `escapeLikePattern` on the name search |
| XSS in rendered exercise text | covered | React text rendering, no raw HTML sink |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1735` — sharing makes these exercises reachable by other clubs and guests.
- Audit `training` loaders for tenant-only filters — confirm none is reachable for a tenant with more than one organization (library, operator tenants).
- `om-auto-sec-report-pr pr:1734` — outline files reuse the same attachment helpers.

## PR #1716 — feat(club_documents,account_links): participation declarations phase 2 — staff on the phone, reminders, paper, copy, All clubs (#1698)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A01, A04, A09. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1722` — the public document text route is the module's only sessionless surface.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_documents/commands/confirmations.ts:191`

- Covered: the paper route shares the member feature `club_documents.confirm`, but the `record_paper` command checks `club_documents.remind` or `.manage` server-side, then the record grants (`club_admin`, or `coordinator` of the participant's section through `managesGroup`); subjects outside that reach are skipped, and a named confirmer who is not the subject's confirmer today refuses the request.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_documents/services/views.ts:482`

- Design note: a section coordinator reads the print payload (version text, subject name and birth year, confirmer) of any confirmation of a participant of their sections, including confirmations of documents of other sections or club-wide ones; inside one club and consistent with the spec's reach, but wider than the status table shows.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_documents/commands/reminders.ts:37`

- Covered: "Remind" is limited to staff reach (never a coach), to documents that ask today, and to one dispatch per document and recipient in any 3 days (`lib/reminders.ts` `REMINDER_WINDOW_DAYS`), so a coordinator cannot flood families with e-mail.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/club_documents/commands/confirmations.ts:281`

- Covered: the paper note (free text about a person, encrypted at rest) stays out of the audit snapshot, and the command is `replayable: false`; the row records `recorded_by_person_id`, so who entered a paper is traceable.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature check vs club grant on paper and remind | covered | command re-checks features and record grants |
| Coach reaching write paths | covered | `managesGroup` excludes coaches |
| Cross-club group or document id | covered | 404 `club_documents_scope_not_found` / `not_found` |
| Status read without reach | covered | `reachableGroups` returns an empty set for staff without grants |
| E-mail flooding through reminders | covered | 3-day window per document and recipient |
| Personal data in audit payload | covered | ids only, note excluded |
| All clubs contributor scope | covered | runs as the club's own user in that club's scope, counts only |
| Role catalogue change (coordinator, coach) | covered | features added match the reach checks |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1722` — sessionless route and enrolment seam.
- Audit `account_links` "All clubs" contributors as a set — each module's contributor must keep to counts and its own club's scope.
- Review whether coordinators should read confirmations of documents outside their sections (spec decision, not a defect).

## PR #1714 — feat(activities): attendance statistics phase 3 — the guardian's and the member's view (#1707)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: audit the `guardian` grant of `scopeContract` (people module) — this route's whole reach rests on it.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/attendance-stats.ts:545`

- **What:** `GET persons/{personId}` requires `activities.attendance.declare` in metadata, then answers 404 for an unknown person and for any person the caller holds neither a `self` nor a `guardian` grant for (`findActingRole`).
- **Why:** checked by reading: another child's guardian, a coach, an administrator without a grant and another club's person all get the same 404 (TEST-ST07, inventory `foreign-id`), and the answer shape carries no group numbers, other children, rank or fading flag; the remaining dependency is that the `guardian` grant reflects only active guardianships (owned by `people`).
- **Fix:** none required here; keep the grant derivation under test when guardianship rules change (adult wards, ended guardianships).
- **Apply elsewhere:**
  - None found.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/attendance-stats.ts:165`

- The DI method `activitiesAttendanceStats.personView(scope, personId)` does no grant check ("the caller checked the grant"); today only `readPersonAttendance` calls it, which checks first; any future in-process caller must do the same.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Guardian reading another child | covered | `guardian` grant matched on `personId`; 404 (TEST-ST07) |
| Member reading another member | covered | `self` grant only; 404 |
| Existence oracle | covered | unknown and out-of-reach both 404 |
| Cross-club person id | covered | scoped `findPersons`; inventory `foreign-id` probe |
| Group-level leakage to families | covered | response shape: person's numbers only; marks read filtered by `personId` |
| Absence reason / medical data | covered | only an `excused` boolean the family itself declared |
| Widget personId from spot context | covered | server re-checks the grant |
| Caching | covered | `private, no-store` |

**Next steps — go deeper**

- **[recommended]** Audit `scopeContract` `guardian` grant derivation in `people` (ended guardianships, adult wards, guardians across linked clubs) — every family-facing read in `activities` relies on it.
- Audit the other `vereino:club:ward:*` widgets for reads that skip the server-side grant check.
- `om-auto-sec-report-pr pr:1714 --deep-scan` — sweep other person-keyed family routes for the same 404 discipline.

## PR #1713 — fix(ci): ten integration shards on a duration table averaged over six runs (#1705)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — shard plan and duration table only; the self-hosted `runs-on` expression is unchanged.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Self-hosted runner trust | covered | expression unchanged (`ci-runners:check`) |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1711 — fix(facilities): slot dialog offers the competition type by the group's discipline (#1710)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1295` — the larger facilities change of the window.

### [Info] A04 Insecure Design — `packages/app/src/modules/facilities/lib/slot.ts`

- Design note: the event types are offered by the group's discipline, and the comment says "offered, not enforced". The server-side validation is still the `activities` event schema, which accepts every type of `SLOT_EVENT_TYPES`, so the client list is no security boundary. No route or access rule changed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Client-only validation | covered | server schema in `activities` still decides |
| Server surfaces | not applicable | a pure helper and the slot dialog only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1295` — season rentals phase 1 carries the facilities access surface of this window.

## PR #1704 — feat(club_documents): participation declarations phase 1 — publish, confirm, see who is missing, print (#1697)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A09, A02. Deep vectors surfaced: none above nit (person data export completeness).
- Recommended next run: `om-auto-sec-report-pr pr:1716` — phase 2 widens who may record and read confirmations (coordinators, paper channel).

### [Nit] Out of scope (not OWASP) — `packages/app/src/modules/club_documents/services/people-contribution.ts:24`

- **What:** the person data export lists only the confirmations whose subject is the person, not the confirmations the person gave as a guardian for a ward (the rows the erasure deliberately keeps with their id as `by_person_id`).
- **Why:** a guardian's access request (GDPR art. 15) omits records that name them as the confirmer, while the erasure report does name them as kept.
- **Fix:** add the rows with `byPersonId = person` (document title, version, ward reference, date) to the export, or record in the spec why they are left out.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_documents/services/views.ts:473`

- Covered: every read (member list, member document, confirmation print, version print, status) takes the scope from the session (`trustedScopeOf`) and decides on record grants (`self`, `guardian`, `club_admin`, `treasurer`), never role names; a foreign or unknown id answers 404 (`club_documents_*_not_found`); the confirm command refuses any subject the caller does not confirm for with one 403 before writing, and rereads the document `FOR SHARE` so a stale version cannot be confirmed.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/club_documents/commands/shared.ts:124`

- Covered: every `club_documents` command logs with `replayable: false` and snapshots of ids and club texts only, so no raw input (document text typed by staff) reaches `action_logs.command_payload.__redoInput`.

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/club_documents/encryption.ts:1`

- Design note: only the paper note is encrypted at rest; document titles and texts are treated as club texts, not personal data (the form warns the administrator). Correct as long as staff do not paste personal data into a document; worth a line in staff guidance.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read and write | covered | `api/shared.ts` `callerContext`/`runCommand` use the trusted scope |
| Cross-club id answers 404 | covered | uniform `club_documents_*_not_found` |
| Guardian / self confirmation for another family | covered | `commands/confirmations.ts` `confirmerRole` per subject, whole request refused |
| TOCTOU publish vs confirm | covered | `FOR SHARE` read + current-version check in the transaction |
| Personal data in audit payload | covered | `replayable: false`, ids-only `after` |
| XSS in document text / print views | covered | `PrintBody` renders plain text through React, no raw HTML |
| New tenant tables in club-tables list | covered | `lib/club-tables.ts` |
| Erasure / departure reaching new tables | covered | subject rows deleted; guardian rows kept with recorded basis |
| Person data export completeness | risk surfaced | nit above |
| E-mail template injection | covered | title passed as a React text node |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1716` — the paper channel and coordinator reach are the most permissive write paths in this module.
- Audit `scopeContract` `guardian` grants for ended guardianships — every confirm and print check relies on them.
- `om-auto-sec-report-pr pr:1722` — the module's only sessionless route.

## PR #1708 — feat(activities,groups): attendance statistics phase 1 — the coach's group view (#1687)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A09. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1714` — the family-facing person view is the more exposed reader of the same statistics.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/api/attendance-stats/groups/[groupId]/route.ts:14`

- **What:** the route's metadata declares only `requireAuth`; the feature check (`activities.reports.view` or `.view_own`) and the record reach run in the service through `authorizeReportTeam` (`services/pzpn-export.ts:72`).
- **Why:** checked by reading: a caller without either feature gets 403 `scope_denied` before any record is read, a group outside the reach (another coach's group, another section, another club, inactive) gets the 404 of an unknown group, so there is no existence oracle; the only risk is a future edit that drops the service call and leaves the route unguarded by metadata.
- **Fix:** none required; optionally keep a metadata-level feature where a single feature suffices, as the overview route does.
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/api/attendance-stats/groups/route.ts:15` — same pattern, different context — worth a look — same service-side "either feature" check.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/services/attendance-stats.ts:12`

- Design decision (Q-ST11): staff reads of children's attendance statistics, including the automated fading flag, are not written to the audit log, consistent with other attendance reads; accepted, noted for the ASVS logging review.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Coach reading another group | covered | `grantContaining` with `coach` only for `.view_own`; 404 (TEST-ST02) |
| Coordinator outside own sections | covered | coordinator grant matched on `sectionId`; 404 |
| Guardian / member reaching staff view | covered | 403 `scope_denied` (TEST-ST02) |
| Cross-club group id | covered | scoped `findGroups`; isolation inventory `foreign-id` probe |
| Scope from payload | covered | `trustedScopeOf(ctx)` |
| `groups.directory.participantPeriodsOf` seam | covered | `Group`, `Season`, `GroupMembership` reads all carry tenant + organization |
| Aggregate leakage of absence reasons / medical data | covered | only an `excused` boolean; no notice category or note |
| Caching of personal data | covered | `cache-control: private, no-store` |
| Heavy query | covered | one group, season at most 400 days, chunked marks |
| Client widget refused calls | covered | page requires `groups.view`; route decides reach |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1714` — the guardian/member path of the same data.
- Audit `scopeContract` grant derivation for `coach` (assistant memberships, closed memberships) — every reach decision here rests on it.
- `om-auto-sec-report-pr pr:1715` — the list route widens the reach to a whole club for administrators.

## PR #1702 — feat(activities,groups,web_push,people,ui): generic seams PC-0 to PC-4 for an Enterprise module (#1700)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A01, A10. Deep vectors surfaced: none.
- Recommended next run: audit the Enterprise module that consumes these seams — every seam trusts its caller to pass the trusted scope.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/api/member-destinations/route.ts:13`

- **What:** The new `GET /api/people/member-destinations` declares `requireAuth` + `people.self`, takes the scope and user only from the session, checks each declared feature through the platform `rbacService` (never role names), and answers `private, no-store`; nothing in the request names a record.
- **Why:** Covered; the route has its probe in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/people.json:246`.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A10 Server-Side Request Forgery — `packages/app/src/modules/people/lib/member-destinations.ts:38`

- **What:** A declared destination's `href` must match a closed pattern of lowercase path segments under `/club/` (no scheme, host, query or fragment), checked at registration and again when listed.
- **Why:** Covered; a module cannot inject an off-site or script link into the member menu.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/groups/services/active-participant-counts.ts:28`

- **What:** `groups.activeParticipantCounts` and the widened `activities.placeSessions` read option (`activities/services/place-sessions.ts`, closed status list in `activities/lib/place-sessions.ts`) filter by the scope the caller passes and return integers or session facts only; they are DI seams with no route.
- **Why:** Covered by design; each seam relies on its caller passing a trusted scope, as the AGENTS.md seam rule requires.
- **Fix:** None needed here; keep the caller-side check in the consuming module's review.
- **Apply elsewhere:** None found

### [Info] A03 Injection — `packages/app/src/modules/web_push/services/allow-list.ts:27`

- **What:** Modules may register push allow-list entries; a built-in type cannot be overwritten, an entry is validated at registration and again before every use (fail closed), it picks one of the closed categories and names the closed list of variables its text may read.
- **Why:** Covered; a registered entry cannot widen the push payload beyond its declared variables.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read | covered | trusted scope in route; caller scope in seams |
| Role-name spoofing | covered | `rbacService` feature checks |
| Feature-flag bypass | covered | destinations listed only for held features |
| Open redirect / link injection | covered | closed `href` pattern |
| Push payload widening | covered | closed variables, re-validated |
| Shared registries keyed without scope | covered | DI registrations hold declarations, no per-club data |

**Next steps — go deeper**

- **[recommended]** Audit the Enterprise module consuming PC-0…PC-4 — confirm it passes `trustedScopeOf` to every seam.
- `om-auto-sec-report-pr pr:1720` — the module-declared roles seam of the same initiative.
- `om-auto-sec-report-pr pr:1415` — the data-export contributor seam.

## PR #1703 — feat(club_core,activities,people,lifts): seed a near away match and a lifts demo in pilot clubs (#1686)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A01 (info only). Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1631` — runs this demo nightly.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/lib/pilot-seed/refresh.ts:474`

- **What:** The refresh's lifts demo picks the first two non-test guardians of the group who joined lifts and writes, in their name, a seat offer, a seat request and an acknowledgement of the lifts notice (`lifts/services/pilot-seed-contributor.ts`), plus final "yes"/"no" declarations (`activities/services/pilot-declarations.ts`).
- **Why:** On a staging club with real pilot families this records a notice acknowledgement and offers the person never made; staging-only and operator-chosen (spec PF-D03), no outside actor.
- **Fix:** Limit guardian-attributed writes (notice acks above all) to ledger-seeded persons.

### [Info] A01 Broken Access Control — `packages/app/src/modules/lifts/services/pilot-seed-contributor.ts:1`

- **What:** The new lifts contributor and the declarations helper write through entities with the found club's scope, with no event and no notice; the lifts switch is read from the club's own settings.
- **Why:** No cross-club write or outbound message.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant scope | covered | scope spread on every write |
| Notifications/events | covered | none emitted |
| Consent and notice records | risk surfaced | info above — design, staging only |
| Request surface | not applicable | shell/worker only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1631` — the unattended nightly caller of these writes.
- Audit `lifts` purge snapshots for seeded rows — the demo writes session end snapshots used by the purge.
- `om-auto-sec-report-pr pr:1610` — refresh core.

## PR #1692 — docs(specs): MT-AC-01 target becomes CI p50 ≤ 60 min, met at 53.5 min (#1039)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1692` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `MT-AC-01 target change`
- Merge-throughput criterion amended to p50 60 min with measurements and run ids; the text holds CI run ids and a PR flake note only. No secret or host.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1685 — feat(foundation,activities,communication,payments,people,club_core,open_events,account_links,web_push): section vocabulary phase 3 — messages and the public page (#1683)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A01, A03. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr spec:.ai/specs/2026-12-16-vereino-section-vocabulary-for-roles.md` — phase 4 (Q-SV09/Q-SV11) is still open and may widen what public answers carry.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/services/public-site.ts:755`

- The sessionless section answer gains `section.vocabulary`, derived only from the already-public section's discipline (`isPublic: true`), after the existing D-024 slug lookup and the same 404 rules; the open-event form adds the event section's (or club's) vocabulary read in the found club's scope (`open_events/services/entry-views.ts:80`). An enum value, no new identifiers or personal data.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/invitation-links.ts:210`

- The invitation-link page reads the club's vocabulary only after the Q-IL05 token lookup found a link, in that link's tenant and organization; for an unknown token nothing is read. For a known but revoked/expired link it reveals the club's vocabulary, which adds nothing beyond the club name the page already shows.

### [Info] A01 Broken Access Control — `packages/app/src/modules/account_links/services/all-clubs.ts:149`

- "All clubs" resolves each club's vocabulary in that club's own container and scope, only after `clubReadRefused` passes; an unavailable club gets the default and nothing is read.

### [Info] A03 Injection — `packages/app/src/modules/foundation/lib/notification-vocabulary.ts:88`

- The vocabulary rides inside the encrypted dispatch params as a reserved key and is validated against the closed enum when read back (`isVocabularyId`), then stripped before the template schema parses; an unknown value falls back to base words, so a stored value cannot select arbitrary catalogue keys.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Public endpoints derive scope from slug/token | covered | section page, event form, invitation page |
| New data on public answers | covered | enum only |
| Cross-club reads in All clubs | covered | per-club container and scope |
| Template / key injection | covered | closed enum, base-word fallback |
| Fail closed | covered | vocabulary failure never blocks a message; logs only the error name |
| Personal data in logs | covered | logger records `error.name` only |
| New routes / tables | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/2026-12-16-vereino-section-vocabulary-for-roles.md` — check phase 4 before it adds person-level vocabulary to public or cross-club answers.
- Audit `club_core.vocabulary.ofPerson` callers — it is the only lookup keyed by a person id; confirm every caller passes its own trusted scope.
- `om-auto-sec-report-pr pr:1685 --deep-scan` — sweep the other dispatch producers for params that could collide with the reserved vocabulary key.

## PR #1701 — feat(training): library "New outline" and "My outlines", age category select (#1693)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none (client components only).
- Recommended next run: `om-auto-sec-report-pr pr:1725` — the library reads these pages call.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Client-only access checks | not applicable | no server route changed; existing routes keep their feature checks |
| XSS | covered | labels rendered as React text |
| Open redirect | not applicable | internal links only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1725` — the server side of the library search.
- `om-auto-sec-report-pr pr:1709` — the outline and exercise routes.
- Audit `training/components/club/club-client.ts` callers for 403 handling (`nullWhenForbidden`).

## PR #1696 — docs(specs): attendance statistics for the coach and the guardian (E51, D-068)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1696` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `attendance statistics spec, Security section`
- Design reviewed: record scope from grants, a guardian sees only their ward and never other children, the group numbers, a rank or the "fading" flag (enforced by response shape, TEST-ST07), 404 for ids out of scope, no new storage. The flag is automated profiling of a child; its legal note is on the lawyer list (Q-ST13). Nothing to fix.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1695 — docs(specs): exercise library for training outlines spec (D-069, #1691)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1695` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `exercise library spec, Security section`
- Design reviewed: publish builds an allow-listed snapshot with no person, section or club ids, the library tenant is reached only through `trainingLibrary`, reports with automatic hiding at 3 clubs, rate limits on public routes, images checked by bytes and stripped of metadata, author name only with consent and stripped on anonymisation. Matches the approved system-scope entry in `AGENTS.md` (configured library scope only). Legal questions L-EX1-L-EX4 gate production, not build.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1689 — docs(specs): decisions D-068 attendance statistics (coach and guardian), D-069 exercise library for outlines
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1689` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `decisions D-068, D-069`
- Attendance statistics (children are never compared or ranked) and exercise library decisions; the D-068 point 6 rule (no group numbers to guardians) is a privacy control that is enforced by response shape in the spec.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1684 — feat(club_core,people,payments,ui): section vocabulary phase 2 — every other screen, club-wide and person rules (#1682)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A03. Deep vectors surfaced: none.
- Recommended next run: none needed — wording through the club's vocabulary.

### [Info] A03 Injection — `packages/ui/src/member/member-nav.ts:1`

- **What:** About 60 client components and the member navigation swap fixed words for the club's chosen section vocabulary (a closed choice in club settings) and adjust the glossary check; no route, permission or read changes.
- **Why:** Covered; the vocabulary is a closed key, rendered as text.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New server surface | not applicable | client components and a check script |
| Text injection through club settings | covered | closed vocabulary key |
| Tooling change | covered | `check-glossary.mjs` widened allow-list only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1702` — the member navigation seam changed in the same weeks.
- None further for this change.

## PR #1679 — fix(groups): list a section's public groups youngest first (#1676)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: query amplification on a sessionless page render.
- Recommended next run: Audit the sessionless public section page renders for per-request query counts and the per-client limit of #1235 — the youngest-first order adds dictionary reads per age category to an anonymous render.

### [Nit] A04 Insecure Design — `packages/app/src/modules/groups/services/age-categories.ts:211`

- **What:** `categoryRanges` now also runs on the public catalogue of a section (`groups/services/public-catalog.ts:64`) and checks each distinct age category entry with `isAgeCategoryEntry` one by one (two queries per entry) before `rangesByEntry`, on a sessionless page render.
- **Why:** An anonymous visitor's page load now costs a number of database round trips proportional to the club's age categories; bounded by the club's own dictionary (tens of entries), so only a small amplification, not a denial of service.
- **Fix:** Resolve the live entries with one query (`ageCategoryEntries` already does this for a list of ids) and reuse it in `categoryRanges`.
- **Apply elsewhere:**
  - `packages/app/src/modules/groups/services/application-targets.ts:77` — same pattern, different context — worth a look — the sign-up form's targets use the same helper (moved, not new).

### [Info] A01 Broken Access Control — `packages/app/src/modules/groups/services/public-catalog.ts:46`

- **What:** The reorder keeps the existing filter (`isPublic: true`, `isActive: true`, `deletedAt: null`, the trusted club scope and the section) and adds only ordering; the finder order (`enrolment/lib/finder-order.ts`) is pure and changes no data that leaves the server.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Public endpoint scope from URL/slug, not query | covered | catalogue still reads the club found by the approved slug lookup and the section's public groups only |
| Non-public groups or personal data on the public page | covered | filter unchanged; only ordering keys (age bounds, names) used |
| Rate limiting / abuse on sessionless routes | risk surfaced | per-entry dictionary reads on an anonymous render (nit above) |
| Injection / XSS | not applicable | no new rendering of free text |
| Cross-club id replay | not applicable | no id taken from input |

**Next steps — go deeper**

- **[recommended]** Audit the sessionless public section and club page renders (`club_core/services/public-blocks.ts` and the groups public catalogue) for per-request query counts against the per-client slug limit of #1235 — anonymous renders are the cheapest abuse surface in this area.
- `om-auto-sec-report-pr pr:1917` — the public finder read contract built on the same order and fit rules.

## PR #1681 — feat(activities,groups,club_core): section vocabulary phase 1 — session and group pages (#1680)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1681 --deep-scan` — the later vocabulary phases (overrides, messages) reuse `club_core.vocabulary`; check them together.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/api/vocabulary/route.ts:25`

- **What:** The new `GET /api/club_core/vocabulary` takes the club only from the session's trusted scope, returns section ids and wording ids only (`private, no-store`), and limits the section list to every live section for a `club_core.view` holder, otherwise to public sections and the sections of groups the caller or the caller's wards belong to; the `groups.personSections` seam (`packages/app/src/modules/groups/services/person-sections.ts:24`) reads in that scope and returns section ids only.
- **Why:** A hidden section's id never reaches a member outside it; there is no id parameter to replay across clubs.
- **Fix:** None needed.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/lib/vocabulary.ts:90`

- **What:** The club-wide word (`club`) and the person words are computed over all live sections, hidden ones included, so a member can infer that some section uses a different wording than the visible ones.
- **Why:** At most a one-bit hint about an unseen section's discipline; no id, name or member data leaves.
- **Fix:** Optional: compute the club-wide word over the sections the caller may see, if the spec treats hidden sections' disciplines as confidential.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope from session, never payload | covered | `trustedScopeOf(ctx)`; no input |
| Hidden-section enumeration | covered | filtered by `club_core.view` or own memberships |
| Module seam (DI contract) scope | covered | `groups.personSections` re-derives `{tenantId, organizationId}` from the trusted scope |
| Feature metadata | covered | `requireAuth` only, by design (every club user reads words) |
| Cross-club isolation probe | covered | inventory entry added in `club_core.json` |
| Tooling script (`check-glossary.mjs`) | not applicable | build-time text check, no runtime surface |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1681 --deep-scan` — sweep later vocabulary phases' callers of `club_core.vocabulary`.
- Audit message producers that call `ofPerson` with a person id taken from input rather than from a scoped row.
- Audit `GET /api/groups/member-groups` for the same hidden-section rule.

## PR #1674 — feat(activities): delete an unused SZSP dictionary entry, 409 szsp_code_in_use when in use (#1639)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1674 --deep-scan` — sweep the other `szsp_event_types` commands for the same tenant-only load.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/commands/szsp-dictionary.ts:209`

- **What:** `DELETE /api/activities/szsp/event-types/{id}` requires `activities.manage` per method and runs a command that loads the row by id in the trusted tenant (`loadEntry`, `:73`), authorizes the club administrator against the row's own organization (`authorizeScoped` with `ADMIN_KINDS`), checks the version and locks the row; the undo re-checks that the snapshot's club is the caller's. A cross-club probe was added to the isolation inventory.
- **Why:** Another club's id answers like an unknown id; only the club administrator deletes; the deletion is audited and undoable.
- **Fix:** None needed. `loadEntry` filters by tenant only and relies on the grant check for the organization; adding `organizationId` to the load would make the scope explicit (one club per tenant today, so no live effect).

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/commands/szsp-dictionary.ts:236`

- **What:** The in-use check reads the club's series and sessions inside the transaction, but a concurrent series or session save that stores the same code does not take the dictionary row's lock.
- **Why:** A race can leave a session pointing at a deleted code; this is a data-integrity edge for the club's own administrator, not a security boundary.
- **Fix:** Optional: take the dictionary row lock (or re-check the code) in the series and session writers.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature/ACL per method | covered | `PUT` and `DELETE` both require `activities.manage` |
| Club-grant check on server | covered | `ADMIN_KINDS` in `authorizeScoped` |
| Cross-club id answers 404 | covered | trusted-tenant load; isolation probe added |
| Optimistic lock / stale delete | covered | `updatedAt` from body, query or header; 409 when stale |
| Undo replay across clubs | covered | snapshot club compared with the caller's scope |
| Personal data in audit `command_payload` | not applicable | dictionary entries hold no personal data |
| TOCTOU on the in-use check | risk surfaced | info only, integrity edge (`:236`) |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1674 --deep-scan` — check every dictionary-style command that loads by tenant only.
- Audit the series and session writers for codes that point at a deleted dictionary entry.
- Audit the "Update to the new default" command's soft-delete path for the same in-use race.

## PR #1671 — docs(specs): close out absence notices, sign-up form, season rentals; Google Play drift; ENG-AC-05 (#1644)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A07. Deep vectors surfaced: none (docs only).
- Recommended next run: `om-auto-sec-report-pr spec:.ai/specs/2026-12-03-vereino-google-play-android-app.md` — the acceptance criteria still open are the production-facing ones.

### [Info] A07 Identification and Authentication Failures — `.ai/specs/2026-12-03-vereino-google-play-android-app.md`

- **What:** Docs-only close-out (spec moves, link fixes in earlier security reports, ticked criteria); the Google Play spec now records as met: the club finder's 429 after 20 lookups a minute and `?next=` pinned to the found club origin (GP-AC-02), asset links 404 on an unknown host (GP-AC-04), account deletion refusing the sole administrator and changing nothing on another club's host (GP-AC-07), and signing keys only in the approved `google-play` environment (GP-AC-11).
- **Why:** These are security acceptance criteria claimed by tests named in the spec; no code changed in this PR.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets or hostnames in docs | covered | none added |
| Security criteria claimed without evidence | covered | each tick names its test |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/2026-12-03-vereino-google-play-android-app.md` — GP-AC-01/03/09/10 (device, Play Console, production) remain open.

## PR #1669 — docs(specs): club payments spec implemented — AC-012 from the Stripe test-mode run (#1645)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none (docs only).
- Recommended next run: none needed — docs only.

### [Info] A08 Software and Data Integrity Failures — `.ai/specs/implemented/2026-10-27-vereino-club-payments.md`

- **What:** AC-012 records the Stripe test-mode evidence: a replayed `payment_intent.succeeded` webhook created no second payment, and fulfilment books only when the provider's amount equals amount plus fee (`fulfilmentPlan` in `payments/lib/checkout-rules.ts:135`); Przelewy24 was never exercised.
- **Why:** webhook replay protection and amount integrity were proven live; the run log keeps no keys, secrets or personal data.
- **Fix:** none needed; a Przelewy24 run would extend the same proof to that method.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Webhook replay | covered | evidence in AC-012 |
| Amount integrity | covered | provider amount must equal amount + fee |
| Secrets in docs | covered | none recorded |

**Next steps — go deeper**

- **[recommended]** Audit late-capture handling named by lesson `payment-gateway-events-miss-late-captures` for a charge cancelled while a payment is in flight.
- None further for this unit.

## PR #1678 — test(foundation): TEST-S05 covers linking and Facebook on a club address (#1677)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A07. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A07 Identification and Authentication Failures — `packages/app/.ai/qa/tests/foundation/identity/TEST-S05-club-address-sign-in.spec.ts`

- **What:** Extends social sign-in coverage on a club's own address to account linking and Facebook, the path that uses the approved D-027 `(provider, subject)` lookup; test-only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Social sign-in on club host | covered | linking and Facebook asserted |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1663 — chore(deps): update dependency semver to v7.8.6 [security]
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — the remaining vulnerable copy is reachable only with trusted input.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock` (`bullmq` → `semver: "npm:7.8.5"`)

- **What:** The fix (GHSA-rfgr-cjwv-66j6, range-parsing ReDoS) moved every caret range to 7.8.6 and 6.x to 6.3.2, but `bullmq` 6.3.15 pins `semver` exactly at 7.8.5, so a vulnerable copy stays in `packages/app/node_modules/bullmq/node_modules/semver`; `bullmq` parses only the Redis server's own version string, never a request value, so the ReDoS is not reachable. A `resolutions` entry (`"semver@npm:7.8.5": "7.8.6"`) would remove the copy and quiet future audit noise.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Audit tool output triaged | covered | remaining 7.8.5 copy assessed as not reachable |
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| ReDoS on untrusted input | not applicable | no Vereino code passes request data to a semver range API |

**Next steps — go deeper**

- **[recommended]** `yarn npm audit --recursive` triage of exact-pinned transitive copies that caret bumps leave behind (the `bullmq` pattern) — one resolution line each.

## PR #1656 — feat(payments): public course price says "or in {k} instalments" and course fees spec close-out (#1640)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1506` — the course-quote route of the same spec carries the money logic.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/lib/public-prices.ts:1`

- **What:** The public prices block now adds only the instalment count of a split course fee (`instalmentCount`, from `fee.instalments.length`), never instalment amounts or due dates; the block still reads only public groups (`publicGroups`) in the slug-lookup scope and only while the club publishes `prices`.
- **Why:** Deliberate data minimisation on a sessionless page.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Public endpoint scope from slug | covered | unchanged provider frame |
| Data minimisation on public pages | covered | count only, no amounts/dates per instalment |
| Price manipulation by client input | not applicable | read-only display |
| New route / rate limit | not applicable | existing form route (60/min per IP, `no-store`) |
| Injection (XSS) in public price text | covered | i18n-formatted integers, rendered by React |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1506` — the staff course-quote route and sign-up price share this spec.
- Audit the `payments.publicPrices` provider's group filter against inactive or hidden groups after the skill-level and category changes of the groups batch.
- `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-12-11-vereino-course-fees-paid-upfront.md` — instalment charging and refunds are outside this unit.

## PR #1635 — chore(pilot_register): run the club access state sync in the pre-deploy step (#1580)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A04 Insecure Design — `scripts/vereino-predeploy.sh:25`

- **What:** A failed access-state sync only warns, so a club that should be read-only after a lapse stays unrestricted until the next daily `pilot_register:daily` run; before this PR it waited for that run anyway, so the PR only shortens the window. The sync is the approved shell-only `pilot_register access-state sync` (AGENTS.md list), runs only when `VEREINO_OPERATOR_*` is set, and writes through `club_core.access_state.set` per club.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Fail-open on a restriction | covered | bounded by the daily job; documented |
| System-scope read | covered | approved shell-only caller |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1675 — refactor(core,pilot_register): generic usage counter names, club access state phase 3 (#1529)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-12-13-vereino-club-access-state.md` — the spec is now closed; one look at the whole access-state design is worth more than this rename.

### [Info] A01 Broken Access Control — `packages/core/src/usage-metrics.ts`

- **What:** A pure rename of the usage counter seams (`pilotRegisterUsageToken` → `clubUsageCountsToken`, DI tokens `pilotRegisterUsage.<module>` → `clubUsageCounts.<module>`) with no aliases, plus doc updates (`AGENTS.md`, `BACKWARD_COMPATIBILITY.md`) and moving the access-state spec to `implemented/`; the contributors in `people`, `activities`, `communication` and `payments` keep counting in the club scope they are called with.
- **Why:** No behaviour, scope or guard changed; the operator usage step still writes integers only into the operator tenant's register row.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on the usage counters | covered | contributors unchanged apart from the token name |
| Seam reaching another module | covered | DI token rename only; no new caller |
| Access-state guards | not applicable | no guard code changed (only a doc link in `club_core/lib/access-state.ts`) |
| Missing registration fails open | covered | `pilot_register/services/usage.ts` resolves the renamed tokens; a missing one counts nothing, it grants nothing |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-12-13-vereino-club-access-state.md` — review the finished access-state design as one unit.
- Audit the `club_core.access-read-only` interceptor and `apiRequestGuard` for routes that a lapsed club can still write through.
- Audit each `clubUsageCounts.<module>` contributor for counts that include soft-deleted or other-organization rows.

## PR #1673 — test(activities): TEST-SZ09 SZSP dictionary browser test, tick SZ-AC-05…09 (#1641)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — test-only: adds a browser test of the SZSP dictionary admin page.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Weakened security assertion | covered | no refusal, isolation or leak assertion relaxed |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1672 — feat(club_core): club settings choose the declaration kind of a competition (#1637)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1913` — another club-settings change of the window.

Additive settings key: `competition` joins `ACTIVITY_TYPES` with an enum-validated declaration kind (`declarationKindSchema`, default `confirm`). Validation stays strict; a stored invalid value falls back to defaults (documented rollback in `BACKWARD_COMPATIBILITY.md`). No route, scope or permission changed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Mass assignment / schema strictness | covered | enum schema, unknown keys refused by the settings route |
| Fail-closed on bad stored value | covered | defaults on invalid |
| Access control | not applicable | unchanged route |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1913` — organiser legal form in club settings.
- Audit `activities` declaration handling of `absence_only` for competitions (who may skip confirmation).
- `om-auto-sec-report-pr pr:1742` — club vocabulary override in settings.

## PR #1670 — docs(upstream): records for the key-store platform gaps of DD-K07 (#1643)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1670` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `upstream drafts for key-store gaps (DD-K07)`
- Six records. Two are marked fixed upstream (encrypted writes without a DEK; key rotation skipping integration credentials) and four are drafts (Vault CAS 403, token renewal and AppRole login, versioned DEKs). They describe platform behaviour in the installed 0.10.1 that stores encrypted fields unencrypted when no DEK is reachable. Vereino guards this locally (`foundation/services/encryption-guard.ts`, 503 `key_store_unavailable`, TEST-K05) and upstream fixed it in a public PR before the record was written, so nothing exploitable is newly disclosed. No Vault token, path or policy value is written. Keep `OM_ENCRYPTION_UNAVAILABLE_POLICY=reject` in the boot check at the platform upgrade, as the record says.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1666 — fix(communication): club roles see their in-app notifications (#1665)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: Audit the platform `notifications` routes reachable with `notifications.view` — the grant now reaches every club user.

### [Info] A01 Broken Access Control — `packages/core/src/roles.ts:259`

- `vereino_member` (implied by every assignable role) gains the platform feature `notifications.view`. In the installed platform this feature gates only the own-notification list plus the `types` and `channels` registry reads; the read/mark-read/dismiss/restore/action routes already required only authentication and filter by `recipientUserId` and the request's tenant/organization. The broader `notifications.create`, `manage`, `manage_user_preferences` stay ungranted. No new Vereino route; the integration test checks another group's and another club's coach see nothing.

### [Info] A01 Broken Access Control — `packages/app/src/modules/communication/components/club/ClubNotificationsPage.tsx:95`

- A notice's `linkHref` is rendered as a client navigation target without an origin check; notices are created only by server-side producers (`inAppLinkHref`), so this is safe while no producer forwards user-supplied URLs. Keep link building server-side and relative.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Wildcard / broad grants to member roles | covered | single own-scope platform feature |
| Scope on notification reads/writes | covered | platform filters by recipient + tenant/organization |
| Open redirect via notice link | covered | server-built links only (info above) |
| Club spot widget making refused calls | covered | bell is behind the granted feature |
| New routes / tables | not applicable | none |

**Next steps — go deeper**

- **[recommended]** Audit the platform `notifications/[id]/action` route (requireAuth only) — every club user now has a surface that lists notices with actions; confirm an action re-checks the actor's rights.
- Audit every `createClubNotificationBatch` producer for `linkHref` built from stored or user-influenced values.
- `om-auto-sec-report-pr pr:1666 --deep-scan` — confirm `foundation sync-role-acls-if-changed` grants the feature only to club roles, not the operator or library tenants.

## PR #1668 — chore(deps): let Renovate's grouped weekly PRs open in the Monday window (#1642)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `renovate.json`

- **What:** `prHourlyLimit: 0` and `prPriority` change only when PRs open; `prConcurrentLimit` (10), the release-age gate and `automerge: false` are unchanged, so no update reaches `main` without review.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Bot-driven update drift reviewed | covered | review and gates unchanged |

**Next steps — go deeper**

- **[recommended]** None beyond the batch-level Renovate review in PR #1858's fragment.

## PR #1628 — feat(payments): M-08 says cash is accepted by the coach or the treasurer
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — client text change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side access and scope | not applicable | client page and catalog text only |
| XSS in rendered values | covered | values rendered as React text, no raw HTML |

**Next steps — go deeper**

- **[recommended]** None needed for this unit; covered by the batch's course fee and charge-ledger units.

## PR #1627 — feat(payments): the coach's campaign card shows how many children have ordered (#1574)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed — additive counts in an already scoped view.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/services/group-charges.ts`

- **What:** `groupCampaigns` adds `ordered` and `children` per campaign, computed from the selected group's participants, and `GET /api/payments/group-charges` passes them through.
- **Why:** counts of the caller's own group only (a group outside the caller's grants answers 403 `scope_denied`); no names or amounts added.
- **Fix:** none needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Group scope | covered | existing `scope_denied` check on `groupId` |
| Data minimisation | covered | integer counts only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1813` — the same view's new payer reachability field.

## PR #1626 — feat(club_core): the P-01 Facilities tile names the booking mode (#1573)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1470` — the larger public club-page block of the window.

`facilities.publicPlaces` adds one boolean `onlineRequests` to the club-page `places` block, the same fact the public places page P-03 already shows, still only while `places_calendar` is published. No new route, read or personal data.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Data exposure | covered | one boolean already public on P-03 |
| Scope narrowing | covered | unchanged provider context |
| Output escaping | covered | catalog text chosen by the boolean |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1470` — public finder block.
- Audit `facilities/services/public-schedule.ts` for unpublished places in the count.
- `om-auto-sec-report-pr pr:1495` — tile facts on the same page.

## PR #1662 — docs(specs): participation declarations confirmed in the app (E49-S01, #1654)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1662` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `participation declarations spec, Security section`
- Design reviewed: three new features plus record grants, coach limited to own groups, coordinator to own sections, `subjectPersonIds` capped at 10, reminder rate limit, superseded versions answer 409, the free-text paper note is encrypted, a document with confirmations cannot be deleted, club B ids answer 404. The public text of a version (phase 3) uses the approved D-024 lookup only. Sound.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1661 — docs(specs): section vocabulary for roles (D-065) (#1653)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1661` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `section vocabulary spec, Security section`
- Design reviewed: the read returns ids only; non-public sections are hidden from members without a group in them; unknown section id reveals nothing; wording ids are a closed validated list. Nothing to fix.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1658 — feat(training): training outlines in the person data export (#1638)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, Out of scope (not OWASP). Deep vectors surfaced: export completeness (GDPR art. 15).
- Recommended next run: `om-auto-sec-report-pr pr:1735` — the library ratings, uses and reports with free-text notes were added there; whether they belong in the export is decided by that design.

### [Nit] Out of scope (not OWASP) — `packages/app/src/modules/training/services/data-export-contribution.ts:24`

- **What:** the `training` contributor exports outlines, accepted terms and saved exercises from the club, but never the subject's rows in the library tenant: library entries they published (with their author credit), and their ratings, uses and reports (rater-key based; a report carries a free-text `note`, `packages/app/src/modules/training/data/entities.ts:350`).
- **Why:** these rows are pseudonymous personal data of the subject (the departure erasure deletes them, `packages/app/src/modules/training/services/departure-contribution.ts:39`), so an access request answered from the export is incomplete.
- **Fix:** add a library section read through `trainingLibrary` for the subject's rater keys and authored entries (counts or own texts only, no other person's data), or record in `docs/compliance/data-subject-requests.md` why the library tenant is excluded.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/training/services/data-export-contribution.ts:25`

- **What:** every read is narrowed to the subject's tenant and organization and the subject's person id; the library tenant is never read. Covered.

### [Info] A04 Insecure Design — `packages/app/src/modules/training/lib/data-export.ts:171`

- **What:** an outline copied from the library exports only `copiedFromLibrary`, never the origin credit naming another club's author (art. 15(4)), images and files by attachment id only, never bytes. Covered.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Subject scope from trusted export context | covered | tenant + organization + person id on every query |
| Third-party personal data in the export | covered | origin credit left out |
| Export completeness | risk surfaced | nit above (library tenant rows) |
| Bytes / encrypted data re-emitted | covered | attachment ids only |
| DI seam (`people.dataExport.training`) | covered | optional registration read with `hasRegistration` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1735` — decide whether rater rows and report notes are in scope of the person export.
- Audit every `people.dataExport.<module>` contributor against the same module's `people.departure.<module>` erase list — whatever erasure deletes as personal data should be in the export or documented as excluded.
- `om-auto-sec-report-pr pr:1709` — saved exercises entered the export there.

## PR #1667 — fix(people): keep personal data out of the audit log's redo input (#1664)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 1 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A09. Deep vectors surfaced: personal data surviving erasure in audit rows.
- Recommended next run: `om-auto-sec-report-pr` on the PR that builds #1664 item 4 (`stripForResources` after the #1930 upgrade).

### [Minor] A04 Insecure Design — `packages/app/src/modules/people/commands/persons.ts:308`

- **What:** after this PR an anonymised person's data still survives in the audit log: the `snapshot_before`/`snapshot_after` of every person command, the redo inputs of rows written before the fix, and the redo inputs of undoable commands outside `people` that still store contact data or free text about a person (listed on #1664).
- **Why:** the erasure promise (GDPR Art. 17, people life-cycle residual risk V-L03) is not met for audit rows; anyone with audit-log read access in that club can still read the erased person's names and contact data. Not exploitable across clubs, readable only by staff holding the audit feature.
- **Fix:** already decided on #1664 (option A): call the platform's `ActionLogService.stripForResources` from `people.persons.anonymize` and run a one-off strip for people already anonymised once the Open Mercato upgrade (#1930) lands; add `redoInput` projections to the undoable commands listed on the issue.
- **Apply elsewhere:**
  - `packages/app/src/modules/facilities/commands/rentals.ts:756` — same pattern, same risk — `facilities.rentals.update` (undoable) logs no redo projection, so contact and billing fields stay in the redo input.
  - Already tracked as #1664 (open).

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/people/lib/audit-redo.ts:54`

- `people.persons.update` and `update_self` now log ids only and rebuild the redo input from `snapshotAfter`, restoring exactly the fields the undo restores (no PESEL, notes or import id); non-undoable commands across eight modules log `replayable: false`. The rule moved into `AGENTS.md` (Never).

### [Info] A04 Insecure Design — `packages/app/src/modules/people/commands/erasure.ts:122`

- `people.persons.anonymize` no longer stores the typed confirmation last name (`replayable: false`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Personal data in audit `command_payload` | covered for new rows of the swept commands | `replayable: false` / id-only redo |
| Erasure reaching audit snapshots | risk surfaced | minor above, #1664 |
| Rows written before the fix | risk surfaced | minor above, #1664 item 4 |
| Redo rebuilding from snapshot | covered | field set equals the undo's |
| Undo token kept for undoable commands | covered | projections, not `replayable: false` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr` on the PR that implements #1664 item 4 — confirm the strip covers parent and related ids and old rows.
- Audit every undoable command listed on #1664 for a redo projection — `facilities.rentals.update` first (contact and billing data).
- Audit consent commands (`people.guardianships.set_consents`, `people.persons.set_own_consents`) whose staff note stays in the redo input.

## PR #1660 — feat(web_push): the substitute gets a web push for substitution_assigned (#1636)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: none (privacy design note). Deep vectors surfaced: none.
- Recommended next run: none needed for this unit.

### [Info] Out of scope (not OWASP) — `packages/app/src/modules/web_push/lib/categories.ts:1`

- `activities.substitution_assigned` joins the push allow-list with the cover entries' rule: the lock screen shows the activity, day and time only, never the note or a name (template in `lib/push-copy.ts`). The PR also restores the missing templates of the four cover pushes, which until now fell back to the generic text (fail-safe, no data leaked). Recipient selection stays with the activities notice (never the acting user).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Free text or names on the lock screen | covered | closed parameter list: activity, date, time |
| Wrong recipient | covered | recipients come from the existing in-app notice |
| New routes / tables | not applicable | none |

**Next steps — go deeper**

- **[recommended]** Audit the `activity` parameter source of the cover and substitution notices: an activity name typed by staff is free text that reaches the lock screen (cleaned and capped, but visible).
- Audit `activities` substitution notices for recipient scoping (only the substitute of that session in that club).
- No further run of this skill needed for this unit.

## PR #1659 — feat(activities): generic read service for the sessions and attendance of groups (#1646)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none (DI seam design notes only).
- Recommended next run: `om-auto-sec-report-pr pr:1659` once the first consumer (grant settlement, DD-G11) lands — the service has no caller outside the QA probe today, so its safety depends on how that caller derives scope and checks features.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/attendance-summary.ts:37`

- **What:** `activitiesAttendanceSummary.sessions(scope, query)` performs no authorization of its own: it trusts the `scope` argument and, with `named: true`, returns every person's mark (person ids) for any group of that club.
- **Why:** the boundary is the caller; a future consumer that passes a scope not taken from `trustedScopeOf(ctx)`, or skips its own feature/grant check, would expose a whole club's attendance per person.
- **Fix:** keep the documented contract (scope from the caller's own request or job, own feature check before the call) and verify it in the review of the first consumer; consider a JSDoc `@remarks` naming the required checks.
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/services/attendance-stats.ts:145` — same pattern, different context — worth a look — `groupView`/`personView` are DI methods that also rely on the caller having checked the grant.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/services/attendance-summary.ts:50`

- Covered: the service fails closed on a missing tenant or organization, narrows every read to the caller's club (another club's group id finds nothing), caps the query at 200 group ids and 400 days (`lib/attendance-summary.ts:37`), validates ids as uuids, chunks attendance reads, and writes nothing.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read | covered | tenant + organization on `Occurrence` and `Attendance` reads |
| Scope taken from payload | covered | scope is a separate argument; the query carries no scope |
| Missing scope treated as unrestricted | covered | throws on missing tenant/organization |
| DI seam authorization | inconclusive (next step) | no consumer yet; caller must authorize |
| Bulk exfiltration / heavy query | covered | 200 groups, 400 days, chunked reads |
| Injection (ORM) | covered | MikroORM filters only |
| Audit / logging | not applicable | read only, nothing logged |
| Cross-club probes | covered | QA probe `ISSUE-1646-attendance-summary` calls it per club scope |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:<grant-settlement consumer>` — review the first real caller of `activitiesAttendanceSummary` for scope derivation and the feature check before `named: true`.
- Audit every DI read service registered in `activities/di.ts` for the "caller already authorized" contract — several services hand per-person data to any in-process caller.
- `om-auto-sec-report-pr pr:1659 --deep-scan` — sweep other modules' generic read services for the same contract.

## PR #1657 — feat(payments): generic read service for the delivered orders of a kit campaign (#1647)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: audit the first consumer of `payments.kitOrders` — the service trusts the scope its caller passes.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/services/kit-orders.ts:36`

- **What:** `payments.kitOrders.listForHandOver(scope, input)` filters every query by the caller-supplied tenant and organization, fails closed (empty list) on a missing scope or malformed input, and returns no prices, payer or contact data; it has no consumer on `main` yet.
- **Why:** the service cannot tell a trusted scope from a payload scope, so a future caller that passes an event or request field would read another club's orders (child ids, print names and numbers).
- **Fix:** none now; the consumer's review must confirm it passes `trustedScopeOf(ctx)` or its job scope, as the contract row in `BACKWARD_COMPATIBILITY.md` states.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read | covered | tenant + organization on campaign, orders, lines, products, charges, payments |
| Cross-club id | covered | another club's campaign answers an empty list |
| Data minimisation | covered | no prices, payer or contact fields selected |
| Seam trust of caller scope | inconclusive (next step) | no consumer yet |

**Next steps — go deeper**

- **[recommended]** Audit the first module that resolves `payments.kitOrders` — confirm it passes a session or job scope, never a payload one.
- `om-auto-sec-report-pr pr:1721` — the command a consumer will call after this read.
- Audit other optional DI read services that take a `scope` argument (`clubUsageCounts.*`, `clubStartSteps.*`) for the same caller-trust contract.

## PR #1655 — feat(groups): read the level label of a section's groups (#1648)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: Audit the callers of `groups.directory.listGroups` with a section filter — the contract trusts the caller to derive the filter from the caller's grants.

### [Info] A01 Broken Access Control — `packages/app/src/modules/groups/services/group-directory.ts:262`

- **What:** `listGroups` (DI seam `groups.directory`) now also returns each group's level label and serves a one-section filter for a coordinator's planning; every read is narrowed to the scope the caller passes, and the contract states that the caller derives the filter from the author's grants — the seam itself checks no grant, so a future caller passing a request-supplied section id would widen what a coordinator sees within the club (no cross-club exposure: the scope still binds).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read of the seam | covered | `...scope` on every `em.find` of `group-directory.ts` |
| Cross-club section id | covered | a section of another club returns nothing (scope filter) |
| Personal data through the seam | not applicable | group names, level and age category labels only |
| Contract change (BACKWARD_COMPATIBILITY) | covered | additive field, recorded in the BC file |

**Next steps — go deeper**

- **[recommended]** Audit every caller of `groups.directory.listGroups` / `findGroups` (activities, communication, payments, duties) for a filter or id that comes from the request instead of the caller's grants — the seam trusts its callers by design.

## PR #1652 — docs(specs): decisions D-065 section vocabulary, D-066 declarations, D-067 host venue view
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1652` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `decisions D-065, D-066, D-067`
- Section vocabulary, declarations and host venue view decisions; no new exposure beyond the specs reviewed in #1661 and #1662. D-067 (host venue view) shares venue data between clubs; it should be specified with explicit minimum fields, as D-067 states.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1613 — feat(club_core,pilot_register): club access state guards and seams in the core (#1529)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none live.
- Recommended next run: `om-auto-sec-report-pr pr:1613 --deep-scan` — list every sessionless command that writes into a club and decide which of them a read-only club should refuse.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/services/access-guards.ts:155`

- **What:** The guards moved from `pilot_register` keep their behaviour: the global interceptor refuses writes of a user or API key of a restricted club except the data-subject-rights allow-list (`packages/app/src/modules/club_core/lib/access-guards.ts:17`); the API guard (`packages/app/src/app/api/[...slug]/route.ts:632`) refuses users without the `club_admin` grant (checked through the scope contract, not a role name) except sign-in, own profile and the rights routes; the public intake guard and the `account_links.clubAccess` hook read only the one club already narrowed to. All are inert while `VEREINO_PILOT_LAPSE_RULE` is off.
- **Why:** The move keeps the tenant-only read (`restrictedClubOf(tenantId)`), so no guard reads the operator tenant or another club.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/services/access-guards.ts:161`

- **What:** A command with no user (`auth.sub` missing) is never refused, by design, so the club's jobs and the shell keep working; the same rule lets sessionless token-link writes (for example declaration answers, an invitation activation, a rental cancellation) still change data in a read-only club. Only the "new person's data" intakes call `assertClubTakesPublicData`.
- **Why:** This is a policy gap, not a confidentiality issue: only people who already hold a link of that club can write, and the club is restricted for commercial, not security, reasons.
- **Fix:** Decide per token flow whether a read-only club should refuse it, and call the intake guard there if so.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/services/access-guards.ts:217`

- **What:** The page middleware fails open (logs and keeps the page) on any error, relying on the API guard, which has no try/catch and so fails closed.
- **Why:** Acceptable layering: a page shell without data leaks nothing.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Role-name guards | covered | `club_admin` grant via scope contract |
| Tenant scope of the restriction read | covered | caller's tenant row only |
| API-key callers | covered | key without a user refused like a non-admin |
| Allow-list prefix matching | covered | `/foundation/profile` has only profile routes |
| Data-subject rights during restriction | covered | rights commands and routes stay open |
| Sessionless writes into a read-only club | risk surfaced | info (policy) |
| Fail-open vs fail-closed layering | covered | API guard fails closed |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1613 --deep-scan` — enumerate sessionless write commands across modules against the read-only policy.
- `om-auto-sec-report-pr pr:1255` — the origin of the rights allow-list (`people.persons.update` for the administrator).
- Audit the `auth.users.update` self-update exception: confirm the platform command cannot change one's own roles while the club is read-only.

## PR #1630 — fix(foundation): mercato CLI resolves @/ imports of the overlaid Enterprise package (#1629)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — CLI path-alias resolution for repository files only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dynamic code loading | covered | aliases resolve inside the overlaid workspace only |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1625 — feat(payments): M-09 payment result says the receipt comes from the payment provider (#1571)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — client text change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side access and scope | not applicable | client page and catalog text only |
| XSS in rendered values | covered | values rendered as React text, no raw HTML |

**Next steps — go deeper**

- **[recommended]** None needed for this unit; covered by the batch's course fee and charge-ledger units.

## PR #1624 — feat(activities): a cover request opens only until 2 hours before the start (#1592)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1624 --deep-scan` — only to recheck the accept path's deadline against the same server clock; low expected impact.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/lib/cover-requests.ts:59`

- **What:** The two-hour deadline is enforced on the server: the open command computes `coverOpenProblem` with the server's own clock inside the write transaction (`packages/app/src/modules/activities/commands/cover-requests.ts:300`), answers 422 `cover_not_allowed` with `past_deadline`, and the hidden button is only a convenience.
- **Why:** A coach cannot open a late request by calling the API directly; no client-supplied time is trusted.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side enforcement of the window | covered | command uses `new Date()` on the server |
| TOCTOU between check and commit | covered | check and insert in one transaction; unique index on an active request (23505 handled) |
| Caller identity | covered | `not_coach` unless the caller is the session's coach |
| Client-supplied time | not applicable | none accepted |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1624 --deep-scan` — confirm accept, withdraw and expiry use the same server clock and scope.
- Audit the cover-request notification fan-out for recipients outside the session's club.
- Audit the settlement of a taken cover for rate or amount changes made after acceptance.

## PR #1623 — fix(activities): coach summary in the reader's locale, report month from the URL (#1606)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1588` — the job and report this fix formats.

Formatting fix with no new surface. The report pages keep the month in `?month=YYYY-MM` through `useReportMonth` (`components/coach-units-client.tsx:75`); the value is parsed by `monthFromSearch` and the server still validates it (400 `report_month_invalid`), and the router writes back only to the same pathname, so no redirect target comes from input. The monthly summary now writes its notice variables per recipient locale (`lib/coach-summary.ts` `coachSummaryVariables`), with the locale taken from the contact resolver, and still sends counts only. The job loggers get per-job component tags; the logged fields are scope ids and counts, no personal data. An upstream draft (`.ai/upstream/2026-12-15-notification-variables-not-locale-aware.md`) is a platform i18n gap, not a security finding.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Open redirect from the URL month | covered | same-path `router.replace`, month validated |
| Log content | covered | scope ids and counts only |
| Notification content | covered | counts only, per-locale formatting |
| Server-side month validation | covered | unchanged 400 `report_month_invalid` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1588` — the monthly summary's recipients and the job's authorization.
- Audit notification variable sources across `activities/services/*-notice.ts` for user-typed text interpolated into titles.
- `om-auto-sec-report-pr pr:1587` — the corrections feeding the report.

## PR #1622 — fix(activities): name why a cover request ended and tell the acceptor of a withdrawal (#1605)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: response-code ordering reveals a request's end state to a non-candidate of the same club.
- Recommended next run: `om-auto-sec-report-pr pr:1591` — the parent feature holds the access model this fix relies on.

The fix adds three additive 409 codes, a Map-based status-to-problem lookup (no prototype-key leak), the notification type `activities.cover_withdrawn` and the subscriber `notify-cover-withdrawn`. The subscriber prefers the emitter's trusted scope, reloads the request in that scope, notifies only the acceptor (never the actor), and the push template names activity, day and time only; nothing personal is added to payloads or the audit log.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/commands/cover-requests.ts:373`

- **What:** The accept command evaluates the request's status (now answering `cover_request_withdrawn`, `_expired`, `_superseded` or `_taken`) before the candidate check, so a coach of the same club who is not a reader of the request still learns how it ended, while `GET .../{id}` answers that coach 404.
- **Why:** Low impact: it needs a random request id that only readers see, stays inside one club and reveals a status, not content.
- **Fix:** Optionally run the candidate (or reader) check first and answer 404 to non-readers, matching the read route.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Information disclosure through error codes | risk surfaced | info: status before candidate check |
| Prototype-key lookup in the status map | covered | `Map` lookup in `lib/cover-requests.ts` |
| Subscriber scope | covered | context scope wins over the payload; request reloaded in scope |
| Notification recipients and content | covered | acceptor only, never the actor; activity, day, time |
| Audit payload | not applicable | no new input field |
| Route metadata | covered | accept route unchanged apart from OpenAPI text |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1591` — the cover-request access model (reader roles, candidate recomputation, confirm grants).
- Audit the accept path ordering across `activities` decision commands for status-before-authorization leaks of the same kind.
- `om-auto-sec-report-pr pr:1667` — the audit redo-input fix that the cover commands depend on.

## PR #1621 — fix(club_core): show coordinator and contract dates in the reader's language
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1889` — contract notes change on the same admin screens.

Display-only: dates in the contracts table and the coordinator picker are formatted with `Intl` (`lib/display-format.ts`, input passed through unchanged when not a date). The coordinator search already returned adults' birth dates to the admin panel; this change only formats them.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Output escaping | covered | React text |
| Personal data exposure | covered | no new field |
| Access control / scope | not applicable | no server change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1889` — free-text contract notes (encryption, export, audit payload).
- Audit the people search used by the coordinator picker for feature gating of birth dates.
- `om-auto-sec-report-pr pr:1809` — same contracts table.

## PR #1619 — fix(activities): late coach correction — reason in the phone history, keep the reason after a 409, Polish wording (#1607)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none (client change; the data was already in the response).
- Recommended next run: `om-auto-sec-report-pr pr:1587` — the correction route and the history this fix renders.

Client-only change: the phone's session history now shows each substitution entry's reason (`components/club/CoachSessionBlock.tsx:93`), rendered as a text node, and the correction sheet keeps the typed reason after a 409. The reason was already returned by `GET /api/activities/calendar/{id}?as=coach|coordinator` (`services/calendar.ts:803`), which requires `activities.coach` / `activities.view` and returns only a session in the caller's staff calendar (403 otherwise).

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/calendar.ts:803`

- **What:** The substitution history with decrypted reasons goes to every staff reader of the session (any coach of the group, the coordinator), and the phone now displays it; an absence reason a coach typed ("sick", a family matter) is visible to the other coaches of the group.
- **Why:** By design per the spec (the panel's record already shows it), but the reason field may hold health information about a coach.
- **Fix:** Consider returning the absence reason only to the coordinator, the club administrator and its author, and the kind alone to other coaches.
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/api/occurrences/[id]/route.ts:142` — same pattern, different context — worth a look: the panel detail returns the same history.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS of the reason | covered | React text node |
| Who receives the reason | risk surfaced | info: all staff readers of the session |
| Server-side gate of the read | covered | staff feature plus staff calendar membership |
| New API surface | not applicable | client only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1587` — the correction route's grant and window checks.
- Audit the recipients of decrypted substitution reasons across staff reads (calendar, occurrence detail, attendance list).
- `om-auto-sec-report-pr pr:1591` — cover requests reuse the same history.

## PR #1634 — feat(enterprise-switch): register the staff_checks module id with an overlay fixture stub (#1600)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: audit of the private Enterprise module(s) `staff_checks`: their routes, deny entries and isolation inventory.

### [Info] A01 Broken Access Control — `packages/app/src/modules.ts:159`

- Registers the Enterprise module id(s) `staff_checks` inside the `enterprise-switch` block, plus a public CI fixture stub with no entities, routes, pages or features. A public build is unchanged. The real modules ship from the private `@vereino/enterprise` package, so their routes, scope handling, `lib/club-tables.ts` entries and cross-club probes are outside this public review.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New routes reachable in public build | not applicable | build-time switch off |
| New module code | inconclusive (next step) | private package |

**Next steps — go deeper**

- **[recommended]** Audit the private module(s) `staff_checks` in the Enterprise repository (routes, scope, tenant deny, isolation inventory).
- `om-auto-sec-report-pr pr:1745`: the deny seam those modules rely on.
- Audit the overlay CI job to confirm it runs `route-isolation:check --modules-root` against the real package before an image is built.

## PR #1633 — feat(contracts): occurrence facts expose score and away flag; group directory exposes age category (#1632)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: Audit the consumers of `activities.occurrenceFacts` (training, lifts, enrolment) for ids taken from the request — the seam answers for ids its caller has already authorized.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/occurrence-facts.ts:1`

- **What:** Two DI seams grow additively — `activities.occurrenceFacts` adds `isAway` and the recorded score, `groups.directory.ageCategories` returns an entry's name and upper age bound — both read only in the scope the caller passes (`...scope` on each query) and carry no personal data; like the rest of these seams they rely on the caller having authorized the ids.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on the new reads | covered | activity read and age category entries/ranges filter by tenant and organization |
| Personal data in cross-module contracts | not applicable | score, away flag, category name and bound only |
| Contract change (BACKWARD_COMPATIBILITY) | covered | additive, recorded in the BC file |

**Next steps — go deeper**

- **[recommended]** Audit the consumers of `activities.occurrenceFacts` (`training/services/outline-view.ts`, `lifts/services/directory.ts`, `enrolment/lib/trials.ts`) for occurrence ids taken from input without a prior grant check.

## PR #1631 — feat(club_core): nightly pilot club refresh on staging (#1608, phase 3)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A05, A01 (info only). Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1610` — the refresh core this job calls.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/workers/pilot-refresh.ts:188`

- **What:** The worker ignores its job payload entirely and takes the clubs only from `VEREINO_PILOT_REFRESH_SLUGS` (`lib/pilot-seed/nightly.ts:152`), parsed like `--slugs` (max 20), then refreshes each through the approved slug lookup (Q-PF07) in that club's scope.
- **Why:** A forged or replayed queue job cannot pick a club or a scope.
- **Fix:** None needed.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/club_core/lib/pilot-seed/nightly.ts:155`

- **What:** Fail-closed in three layers: the boot check refuses the variable on any non-staging host (`packages/app/scripts/vereino-boot-env.mjs:133`), each run re-checks the seed's positive staging allow-list and removes the schedule when refused, and `scripts/vereino-worker.sh` only registers while the variable is set.
- **Why:** A production worker cannot refresh anything even if the boot check were bypassed.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Background job payload scope | covered | payload not read |
| Environment gate | covered | boot check + per-run allow-list + schedule removal |
| System-scope schedule | covered | one stable id, `scopeType: system`, targets only its queue |
| Logs | covered | slug, status and organization id only; no personal data |
| Error handling | covered | failures logged per club, never thrown into the queue |
| Request surface | not applicable | worker and shell only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1610` — the refresh core this job calls.
- Audit staging's `VEREINO_PILOT_REFRESH_SLUGS` against the register's staging-pilot rows — refreshing a club with real users writes fictional data next to theirs.
- `om-auto-sec-report-pr pr:1703` — guardian-attributed writes run nightly.

## PR #1620 — feat(groups): "{n} medicals to renew" badge per team on /club/groups (#1575)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04, A09. Deep vectors surfaced: none exploitable.
- Recommended next run: `om-auto-sec-report-pr pr:1620 --deep-scan` — sweep every other reader of `people.medicalStatus` for the same caller-aware path, since health data now flows through a second module.

### [Nit] A04 Insecure Design — `packages/app/src/modules/people/services/medical.ts:84`

- **What:** `callerStatuses` (new on the `people.medicalStatus` seam) deliberately takes any number of person ids, while the route it mirrors caps a request at `MEDICAL_STATUS_MAX_IDS`; the groups list feeds it every participant of every team on the page.
- **Why:** A staff caller with `groups.view` and `people.medical.view` can make one list read decrypt and audit-log statuses for all rosters on a page; bounded by the list's page size and the club's own rosters, so cost only, no exposure.
- **Fix:** Apply a ceiling in `callerStatuses` (e.g. page size times a roster bound) or chunk the read.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/groups/api/groups/route.ts:42`

- **What:** The count of health data (special category) per team is computed through `callerStatuses`, which re-checks `people.medical.view` for the session's trusted scope and drops persons outside the caller's grants (`medicalStatusScopedIds`), so a coach counts only their own groups' players; the list stays scoped by `scopeWhere`, the count is opt-in (`includeMedicals=true`) and the isolation inventory gained a cross-club probe for it.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/people/services/medical.ts:110`

- **What:** The staff read of statuses moved from the route into the shared `auditedMedicalStatuses`, so the groups list now records a coordinator's or coach's read (DPIA D-14, ids only) exactly like `GET /api/people/medical-status` — health-data access stays auditable on the new path.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Health data reaching callers without `people.medical.view` | covered | feature re-checked in `callerStatuses`; null otherwise |
| Coach / coordinator grant narrowing | covered | `medicalStatusScopedIds` drops persons outside grants |
| Cross-club ids | covered | list scope + new isolation probe |
| Audit of staff health-data reads | covered | `auditedRead`, ids only |
| Limits on batch size | risk surfaced | unbounded id list (nit above) |
| Cross-module ORM relation | covered | type-only import, DI token resolved with `hasRegistration` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1620 --deep-scan` — check every other consumer of `people.medicalStatus.statuses` (the variant without caller checks) passes only ids its caller already authorized.
- Audit the medical status erasure path — confirm anonymisation clears `medical_valid_until` and the audit read rows hold ids only.

## PR #1618 — feat(activities): the organiser's public notes on a one-off event on P-06 (#1576)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A03, A04. Deep vectors surfaced: none beyond design notes (staff free text published on a sessionless page).
- Recommended next run: `om-auto-sec-report-pr pr:1559` — the switch that decides which club events reach the same public Events page.

The PR adds `activities_activities.public_notes` (plain text, one-off activities only) and publishes it on the sessionless public Events page (`GET /api/club_core/public/{clubSlug}/events`, P-06). Writes go through the existing activity/event commands (`activities.manage`, section-scoped `authorizeScoped`); the request schema caps the raw input at 20 000 characters and the command refuses more than 2000 after trimming (422 with `field`). The public read selects only `id, name, type, sectionId, publicNotes` of active one-off activities of public groups in the found club's scope (`services/public-events.ts:144-155`), so the internal `description` stays unpublished. The public card renders the notes as a React text node with `whitespace-pre-line` (`club_core/components/public/PublicEventsView.tsx:158`); no HTML or markdown sink.

### [Info] A03 Injection — `packages/app/src/modules/club_core/components/public/PublicEventsView.tsx:158`

- **What:** Staff-entered free text now reaches a public, unauthenticated page; it is rendered as escaped text and the OpenAPI schema states "plain text (never HTML)".
- **Why:** Covered today; a later switch to a markdown or rich-text renderer would turn this field into a stored-XSS sink on the club's public origin.
- **Fix:** Keep the plain-text contract; any future formatting goes through the shared sanitizer, with a unit test that a markup string stays inert.
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/data/entities.ts:169`

- **What:** The public notes are free text the organiser may fill with a contact person's phone or e-mail; they are neither encrypted nor reached by the departure erasure, by design (published data).
- **Why:** A contact detail typed into the notes stays public after that person leaves the club, until staff edit the event.
- **Fix:** Add a help line in the form that names "no personal contact details" or point it at the club's published contact block; no code change needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS on the public page | covered | React text node, no raw-HTML sink |
| Internal description leaking to the public read | covered | explicit field list in `services/public-events.ts` |
| Tenant scope of the public read | covered | approved D-024 slug lookup, then the found club's scope only |
| Mass assignment / size limits | covered | strict schemas; 20 000 input cap, 2000 stored cap |
| Audit payload with personal data | not applicable | public text by design; snapshot field only |
| Erasure reach | risk surfaced | info: free text not erased on departure (design) |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1559` — the one-tap public switch decides which club events reach P-06; confirm the server re-checks the organiser's grant.
- Audit every field the public club pages render (`club_core/components/public/**`) for a raw-HTML or markdown sink — one shared check guards all public text.
- `om-auto-sec-report-pr pr:1461` — the public header chips that frame these pages.

## PR #1617 — feat(activities): declaration link shows the place and the confirm-by deadline (#1570)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none (token page keeps its controls).
- Recommended next run: `om-auto-sec-report-pr pr:1454` — the declaration share counts the same sessions this link serves.

The sessionless declaration link (`GET/POST /api/activities/declaration-links/{token}`) gains two read-only fields: the place name (club place or typed venue name) and the `confirm`-deadline instant. The token handling is unchanged: hashed token lookup, per-IP rate limits on both methods (`metadata` lines 26-27 plus `enforceSessionlessLimits`), `Cache-Control: no-store`, and `Referrer-Policy: no-referrer` from `next.config.ts`. The place is read through `findPlaces` in the link's own club scope (`services/declaration-links.ts:341`). The client trusts the server's 409 `declaration_deadline_passed` over the device clock, so the deadline stays enforced server-side.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/declaration-links.ts:341`

- **What:** Whoever holds the link (it is a bearer credential and may be forwarded in a group chat) now also learns where the session takes place, not only when.
- **Why:** Low impact: place names are club facilities or venues already shown on the member calendar and usually on the public schedule; no address of a person.
- **Fix:** None needed; keep the field to the place's name and never add a typed address of a private venue.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Token hashing, expiry, revocation | covered | unchanged lookup in `services/declaration-links.ts` |
| Rate limits on the sessionless route | covered | per-method `rateLimit` plus sessionless limits |
| `no-store` / `no-referrer` on the token page | covered | route header and global policy |
| Scope of the added place read | covered | found link's tenant and organization only |
| Deadline enforced client-side only | covered | server answers 409; the client follows it |
| Personal data added to the page | not applicable | place name and an instant only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1454` — confirm the share link's counting change does not widen which sessions a link can declare for.
- Audit every sessionless token route of `activities` for a consistent `no-store` header on error answers (404/409/429), not only on 200.
- `om-auto-sec-report-pr pr:1431` — the absence notices that feed the same expectation rows.

## PR #1614 — test(facilities): poll the billing series count in TEST-SR08 (#1611)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — test-only: replaces a one-shot count with `expect.poll`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Weakened security assertion | covered | no refusal, isolation or leak assertion relaxed |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1597 — docs(runs): second CI triage of the Renovate PR #1590
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1597` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run log (docs only)`
- CI triage log for a Renovate PR; run ids only, no secrets.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1596 — chore(deps): update dependency @tanstack/react-virtual to v3.14.32
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@tanstack/react-virtual` and `@tanstack/virtual-core` (client-side list virtualisation, no network or data surface). Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1595 — chore(deps): update dependency @ai-sdk/openai to v4.0.132
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/openai` with two `provider-utils` entries (run logs only otherwise). Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1616 — feat(club_core): seed-pilot --refresh adds this month's fees and fresh threads (#1608, phase 2)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04 (info only). Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1631` — the nightly job runs these steps unattended.

### [Info] A04 Insecure Design — `packages/app/src/modules/payments/services/pilot-seed-contributor.ts:171`

- **What:** Step `payments.refresh_fees` generates the month's charges through `writeGeneration` under the club's generation lock and records payments on a fully open previous month, reading charges from the club's own tables (not only seeded ones), with no event and no receipt e-mail.
- **Why:** On a staging club with real pilot users the refresh would mark real open charges as paid with fabricated receipts; staging-only and operator-chosen (spec PF-D03), so not exploitable by an outside actor.
- **Fix:** Consider limiting the pay step to charges of ledger-seeded persons, or refusing staging-pilot clubs.

### [Info] A01 Broken Access Control — `packages/app/src/modules/communication/services/pilot-seed-contributor.ts:161`

- **What:** Step `communication.refresh_messages` writes threads, participants and messages through entities in the found club's scope only, with no dispatch, event or notification (Q-PL09); every query and the usage of `PilotRefreshContext.scope` were checked.
- **Why:** No cross-club write or outbound mail.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant scope on reads/writes | covered | `ctx.scope` on fees, generations, charges, payments, threads |
| Money integrity (double pay, concurrent generation) | covered | generation lock + re-read; `ledger.ensure` keeps an existing payment |
| Outbound e-mail / notifications | covered | no events, no dispatch |
| Personal data in audit payload | not applicable | no command bus writes |
| Request surface | not applicable | shell/worker only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1631` — the unattended caller.
- Audit `payments` `writeGeneration` callers for the generation lock — the refresh is a new caller outside the daily job.
- `om-auto-sec-report-pr pr:1703` — further guardian-attributed writes.

## PR #1615 — fix(ci): bot-job Docker clean-up keeps the containers of jobs still running (#1593)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `scripts/ci-runner-setup.sh:501`

- **What:** The clean-up now keeps containers labelled `ci-runner.slot` by another running job; the label is set by the job's own harness, so a job could mark containers to survive a bot clean-up, but bot jobs no longer run on the host (PR #1603) and the daily prune timer removes anything older than two days.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Hook inputs controlled by jobs | covered | PATH/DOCKER_HOST fixed in the hook; branch/actor from runner env |

**Next steps — go deeper**

- **[recommended]** None beyond the PR #1337 fragment.

## PR #1590 — chore(deps): update dependency @ai-sdk/google to v4.0.137
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/google` with the shared provider entries. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1589 — chore(deps): update dependency @ai-sdk/cohere to v4.0.95
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/cohere` with the shared provider entries. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1585 — chore(deps): update dependency @ai-sdk/anthropic to v4.0.116
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/anthropic` (lockfile entry removal plus run logs). Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1594 — docs(lessons): a test database dropped at once in several jobs is runner infra
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1594` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `lesson and run log`
- Lesson about test databases dropped in parallel jobs (runner infra). Contains CI run ids and container error messages; no secret or host.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1612 — feat(enterprise): register pilot_register from the Enterprise package in an overlay build (#1601)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: audit of the private `pilot_register` against the AGENTS.md approved system-scope rules (operator scope only, club access state writer).

### [Info] A01 Broken Access Control — `packages/app/src/modules.ts:162`

- In an overlay build, `pilot_register` is registered from the private package instead of `@app` (exactly one of the two, evaluated statically). The AGENTS.md approved exceptions for `pilot_register` (operator-scope-only reads and writes, the `clubsWithJobState` listing, the access-state writer) name public paths (`pilot_register/services/register.ts`, `data/queries.ts`). On an Enterprise instance the code that runs is the private copy, which this public review cannot see. The approval and its checks must be re-confirmed there.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules.ts:152`

- The switch reads `NEXT_PUBLIC_VEREINO_ENTERPRISE`, which also ships to the browser. It is a build flag, not a secret, and it reveals only whether the instance is an Enterprise one.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Duplicate module registration (two copies of guards) | covered | mutually exclusive static switch |
| Approved system-scope lookups moved out of review | inconclusive (next step) | private copy |

**Next steps — go deeper**

- **[recommended]** Audit the private `pilot_register` copy against the AGENTS.md approved system-scope description.
- `om-auto-sec-report-pr pr:1819`: the overlay drops the public module's isolation probes.
- Audit the operator routes' session-tenant check in the private copy.

## PR #1604 — feat(groups): generic staff-row injection spots on the club and backend group pages (#1599)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: review the first widget registered on `vereino:club:group:staff-row` when it lands — the spot itself grants nothing.

### [Info] A01 Broken Access Control — `packages/app/src/modules/groups/lib/staff-row-spots.ts:27`

- **What:** Two new injection spots pass `{ groupId, personId, role }` of a staff row to any registered widget; no widget is registered yet, and `InjectionSpot` mounts widgets regardless of `metadata.features`, so a future widget must gate itself before its first read (AGENTS.md rule `club-spot-widgets-hide-themselves-when-refused`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Widget making refused API calls | not applicable | no widget registered yet; rule documented in README |
| Personal data in spot context | covered | ids and role only, of rows the caller already sees |
| Feature-flag bypass | not applicable | UI-only spot, no API |

**Next steps — go deeper**

- **[recommended]** Review the first module that registers a widget on either staff-row spot for self-gating and for data it fetches about the staff member.

## PR #1610 — feat(club_core): seed-pilot --refresh rolls a pilot club's calendar forward to today (#1608, phase 1)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A01 (info only). Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1631` — the nightly job is the only path that runs this refresh without a person at the shell.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/services/pilot-refresh.ts:106`

- **What:** The refresh is a shell-only caller of the approved slug lookup `lookupClubForOffboarding` (Q-PL03), runs after the staging allow-list in the CLI (`packages/app/src/modules/club_core/cli.ts:183`), and narrows every read and write to the found tenant and organization (`PilotSeedScope`); the contributor reads and writes checked in `activities/services/pilot-refresh.ts` all spread `ctx.scope`, and the lease uses a parameterized advisory lock.
- **Why:** Matches the AGENTS.md exception; no request or payload reaches the scope.
- **Fix:** None needed.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/services/pilot-refresh.ts:100`

- **What:** By design (spec PF-D03) the refresh finds its actors in the club's own data, not in the seed ledger, and does not refuse a club that holds real (non-seeded) people; it writes attendance, closes and cancels sessions in whatever staging club the operator names.
- **Why:** On a staging club used by real pilot users (a "staging pilot" of #1396) a mistyped slug writes fictional history next to real people's records; staging-only, operator-chosen, no external actor.
- **Fix:** Consider refusing a club whose register row is a staging pilot, or limiting writes to ledger-seeded persons.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant scope on every read/write | covered | `ctx.scope` spread on every `find`/`create` in the refresh contributors |
| Environment gate (staging only) | covered | `pilotSeedEnvironment` before any read, allow-list of positive markers |
| SQL injection | covered | advisory lock and queries parameterized |
| Side effects (events, mail) | covered | fill writes sessions directly, no generator event (lesson `session-generator-event-has-side-effects-in-live-clubs`) |
| Audit/personal data in command payload | not applicable | writes go through entities, not commands, except job commands with ids only |
| Request/HTTP surface | not applicable | shell only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1631` — the unattended nightly caller of this refresh.
- Audit the seed contributors' `refreshSteps` for any future job command reuse that emits events — the lesson rule is only enforced by review.
- `om-auto-sec-report-pr pr:1703` — adds writes on behalf of guardians (declarations, lifts).

## PR #1591 — feat(activities): coach-to-coach cover requests — coach substitutions phase 1 (#1581)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A09, A04, A01. Deep vectors surfaced: personal free text in the audit redo input at merge time (fixed later on main), unreviewed privilege change under the opt-in automatic confirmation, notification fan-out without a rate limit.
- Recommended next run: `om-auto-sec-report-pr pr:1667` — confirm the #1664 fix covers every cover-request command and plan the clean-up of audit rows written between the merge of #1591 and #1667.

Access model checked on `main` (`7eee7848f`): every new route (`GET /api/activities/cover-requests`, `GET .../{id}`, `POST .../{id}/accept|confirm|decline|withdraw`, `POST /api/activities/occurrences/{id}/cover-requests`) declares `requireAuth` + `requireFeatures: ['activities.coach']` per method and takes tenant and organization from the session (`trustedScopeOf` / `trustedTenantId`), never from the body. The read answers 404 to anyone who is not the requester, the acceptor, a free candidate of an open request or a coordinator/administrator of the session's section, and to a request of another club (`services/cover-requests.ts` `roleOf`, `readCoverRequest`). Accept re-checks the candidate list and the busy rule inside the write lock and refuses the requester (`commands/cover-requests.ts:373-389`); confirm/decline need a `coordinator` or `club_admin` grant matching the session's section (`PLAN_KINDS`); withdraw authorizes only the requester's `self` grant; the deadline job accepts only a `system_job` context. `activities_cover_requests` is in `lib/club-tables.ts`, the note is encrypted (`encryption.ts`), departure clears the person's notes and a hand-over supersedes their requests (`services/departure-contribution.ts`), event payloads and push templates carry ids, activity, day and time only, never the note, and the routes answer `private, no-store`. Cross-club probes exist in the isolation inventory.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/commands/cover-requests.ts:332`

- **What:** As merged, `activities.cover_requests.open` (free-text note about a coach's absence) and `activities.cover_requests.decline` (free-text reason) kept their raw input as the audit `command_payload.__redoInput`; `replayable: false` was added later by #1667 (lines 332 and 484 on `main`).
- **Why:** Audit rows written between the merge of #1591 (2026-12-15) and #1667 still hold those texts, which the departure erasure (that clears only `activities_cover_requests.note`) does not reach.
- **Fix:** Live code is fixed; include `activities.cover_requests.open` and `.decline` rows in the clean-up tracked by #1664 (already tracked), and correct the stale validator comment that says the decline reason is "kept only in the audit log" (`data/validators.ts:286`; it is now kept nowhere).
- **Apply elsewhere:**
  - None found in this unit (accept, confirm and withdraw take ids and a version only).

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/commands/cover-requests.ts:391`

- **What:** Under the club setting `cover_confirmation = automatic`, any free coach candidate of the club — regardless of section — becomes the session's coach on acceptance with no reviewer, and with it gains that group's coach view for the session.
- **Why:** A deliberate, administrator-chosen setting (DD-CS04, default `coordinator`); worth stating in the settings help text that it widens who reaches a group's participants.
- **Fix:** Keep the default; optionally limit automatic acceptance to candidates of the session's section, or keep the audit trail visible to coordinators (it is: the substitution history is append-only).
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/services/cover-notice.ts`

- **What:** Each opened request pushes an offer to every free coach candidate of the club; open and withdraw have no per-coach rate limit, and each new request gets its own notice group.
- **Why:** A coach can repeatedly notify all colleagues of their own club (nuisance only, within one club, audited per command).
- **Fix:** Optional: a small per-requester cap on opened requests per day, or reuse the group key per session.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/subscribers/notify-cover-offered.ts:28`

- **What:** The five cover subscribers fall back to the payload's `tenantId`/`organizationId` when the subscriber context carries none (`ctx.tenantId ?? parsed.data.tenantId`).
- **Why:** The events are emitted only by this module's commands after commit with the trusted scope, so the fallback is not reachable from a request; it is the repository's established subscriber pattern and defence-in-depth only.
- **Fix:** Prefer the context scope and drop the event when it is missing, if the platform always supplies it.
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/subscribers/notify-cover-accepted.ts:28` — same pattern, same (non-)risk
  - `packages/app/src/modules/activities/subscribers/notify-cover-withdrawn.ts:29` — same pattern, same (non-)risk

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side auth and feature per method | covered | every route declares `requireAuth` + `activities.coach` |
| Record-level authorization (IDOR) | covered | `roleOf` recomputes candidate status at every read; non-readers get 404 |
| Privilege escalation through acceptance | covered | candidate + busy check under lock, requester refused; automatic mode is opt-in (info) |
| Confirm/decline grant | covered | `coordinator` / `club_admin` matched to the session's section |
| Tenant scope from session, cross-club 404 | covered | `trustedTenantId` in `peekRequest`; isolation inventory probes |
| TOCTOU / double acceptance | covered | session row, schedule lock, request row locked in one order; first acceptance wins |
| Background job scope | covered | `system_job` only, `clubJobWorker`, per-club scope |
| Personal data in audit payload | risk surfaced | fixed later by #1667; old rows tracked by #1664 |
| Encryption of free text | covered | `coverRequestNote` encrypted field; decrypted only for a reader |
| New tenant table in club tables / erasure | covered | `lib/club-tables.ts`; note cleared on departure |
| Notification content | covered | activity, day, time; never the note |
| Rate limiting and abuse | risk surfaced | info: offer push fan-out without a cap |
| Mass assignment | covered | strict zod schemas on every write |
| Club setting change | covered | `coverConfirmation` enum through the existing settings command |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1667` — confirm every cover-request and substitution command with free text is non-replayable and that #1664 covers the rows written before the fix.
- Audit `activities/services/substitution-writes.ts` for every path that changes a session's coach (series edits, cancellations, hand-overs) superseding open cover requests — a stale accepted request must never confirm onto a session that changed hands.
- `om-auto-sec-report-pr pr:1622` — the follow-up that added ended-request codes and the withdrawal notice.

## PR #1584 — chore(deps): update dependency @ai-sdk/amazon-bedrock to v5.0.156
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/amazon-bedrock` with the shared provider entries. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1566 — docs(sdlc): report Open Mercato findings upstream
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1566` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `SDLC upstream reporting, `.ai/upstream/` records`
- Adds the process and 17 records. All are UX, DX and a11y gaps except one platform correctness gap: password reset picks an arbitrary account when one e-mail exists in several tenants (filed upstream as a public issue, #12482). The mail always goes to the entered address and no takeover is described, so it is a correctness defect, not a vulnerability, and `AGENTS.md` "security finding is never written down publicly" is not triggered. Vereino fixed it locally (#1384). Records name staging behaviour and file paths of upstream only; no secret or tenant data.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1562 — feat(club_core): participation requirements as a notice above the classes on P-02 (#1553)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1470` — the higher-impact public-page change of the same window.

Presentation-only move of the `conditions` block on the public section page into an information notice. The club-entered text stays a React text node (`whitespace-pre-line`, no HTML), shown only while the block is published.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Stored HTML injection of club text | covered | text node, no `dangerouslySetInnerHTML` |
| Data exposure | not applicable | same block as before |
| Access control / scope | not applicable | no server change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1470` — public finder block.
- Grep public components for `dangerouslySetInnerHTML` on club-entered text.
- `om-auto-sec-report-pr pr:1472` — club-entered links on the same pages.

## PR #1561 — feat(payments): M-09 payment result shows a status badge per charge and "Back to Today" (#1547)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — client display change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side access and scope | not applicable | client components only; the return page reads the same routes as before |
| XSS in rendered values | covered | values rendered as React text, no raw HTML |

**Next steps — go deeper**

- **[recommended]** None needed for this unit; covered by the batch's course fee and charge-ledger units.

## PR #1560 — fix(payments): the coach's order campaign card formats the order deadline (#1550)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — date formatting only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side access and scope | not applicable | client page and a pure formatter in `lib/charge-ledger.ts` |
| XSS in rendered values | covered | values rendered as React text, no raw HTML |

**Next steps — go deeper**

- **[recommended]** None needed for this unit; covered by the batch's course fee and charge-ledger units.

## PR #1556 — feat(payments): the Today payments row counts the open charges (#1545)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — client display of a count the route already returned.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side access and scope | not applicable | widget reads `GET /api/payments/my-charges/summary` (`payments.view_own`), unchanged |
| XSS in rendered values | covered | values rendered as React text, no raw HTML |

**Next steps — go deeper**

- **[recommended]** None needed for this unit; covered by the batch's course fee and charge-ledger units.

## PR #1609 — docs(specs): pilot club refresh — seed-pilot --refresh rolls a pilot's history forward (#1608)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1609` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `pilot club refresh spec, Security section`
- Shell only in phases 1-2, staging allow-list, scope only from the slug lookup, additive (no edit of rows a person entered, TEST-PF01). Phase 3 adds a worker-side caller of the approved slug lookup (Q-PF07, approved on #1608). The code on `main` limits the job to the `VEREINO_PILOT_REFRESH_SLUGS` list and describes it as staging only (`club_core/services/pilot-refresh-nightly.ts`); confirm the production refusal is a hard check, not only a schedule setting.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1603 — fix(ci): keep dependency-bot runs off the self-hosted runners
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: audit the self-hosted runner trust model (see PR #1337 fragment).

### [Info] A08 Software and Data Integrity Failures — `.github/workflows/ci.yml:161`

- **What:** The bot exclusion (`renovate/*`, `dependabot/*`, bot actors) lives only in the workflow's `runs-on` expression, which a same-repository PR carries in its own copy; the root-owned job-started hook (`scripts/ci-runner-setup.sh:473`) checks only repository and event. Renovate edits workflow pins but not this expression, so it holds in practice; mirroring the bot check in the hook would make it independent of the PR's workflow file.

### [Info] A08 Software and Data Integrity Failures — `scripts/ci-scope.mjs`

- **What:** After review a dependency update still reaches the self-hosted runners through the merge-train batch push (`merge-train/**`) and the push to `main`; this is the intended trust point (reviewed and queued), and the bot-branch Docker clean-up hook no longer runs for those jobs.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Self-hosted runner trust | covered | fork PRs and bot branches on GitHub-hosted |
| Guard enforced outside PR control | covered | `ci-runners:check` pins the exact expression; hook covers repo/event |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1337` — the shared-user, shared-daemon slot model the exclusion protects.

## PR #1602 — feat(enterprise-switch): register the skills module id with an overlay fixture stub (#1598)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: audit of the private Enterprise module(s) `skills`: their routes, deny entries and isolation inventory.

### [Info] A01 Broken Access Control — `packages/app/src/modules.ts:158`

- Registers the Enterprise module id(s) `skills` inside the `enterprise-switch` block, plus a public CI fixture stub with no entities, routes, pages or features. A public build is unchanged. The real modules ship from the private `@vereino/enterprise` package, so their routes, scope handling, `lib/club-tables.ts` entries and cross-club probes are outside this public review.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New routes reachable in public build | not applicable | build-time switch off |
| New module code | inconclusive (next step) | private package |

**Next steps — go deeper**

- **[recommended]** Audit the private module(s) `skills` in the Enterprise repository (routes, scope, tenant deny, isolation inventory).
- `om-auto-sec-report-pr pr:1745`: the deny seam those modules rely on.
- Audit the overlay CI job to confirm it runs `route-isolation:check --modules-root` against the real package before an image is built.

## PR #1588 — feat(activities): hours in the coach units report and the monthly coach summary (#1583)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A03. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1623` — the follow-up that writes the summary's variables per recipient locale.

The coach units report (`GET /api/activities/reports/coach-units`, unchanged gate `activities.reports.view` / `view_own`) gains minutes and two CSV columns. The new job `activities.coach_summary.monthly` accepts only a `system_job` context (`authorizeScoped` with `scopeSource: { job: true }`), runs in the club's own scope, and sends in-app notices with counts only (no names): club administrators for the club, coordinators for their sections (each section report built with `{ kind: 'sections' }`), each coach their own line. The marker table `activities_coach_summary_runs` holds no personal data and is in `lib/club-tables.ts`; the job key is in `lib/club-jobs.ts`. The shell command `activities monthly-coach-summary --tenant --org` is operator-only. The audit entry carries counts only.

### [Info] A03 Injection — `packages/app/src/modules/activities/lib/coach-units.ts:264`

- **What:** The CSV export now has more columns; every field still passes `csvField`, which prefixes a formula-leading value with `'` and quotes separators, quotes and line breaks.
- **Why:** Covered: coach names typed by staff cannot run as spreadsheet formulas.
- **Fix:** None needed; keep new columns behind `csvField`.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Job trigger authorization | covered | `system_job` only, scope from the job context |
| Notification recipients and content | covered | counts only; coordinators limited to their sections |
| Idempotency / double send | covered | advisory lock, `skipExistingGroup`, unique (org, month) marker |
| New table in club tables | covered | `activities_coach_summary_runs` listed |
| CSV formula injection | covered | `csvField` neutralizes prefixes |
| Report gate | covered | unchanged per-method features |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1623` — the month taken from the URL and the per-locale variables.
- `om-auto-sec-report-pr pr:1587` — the coach corrections that change which coach the report credits.
- Audit the `view_own` path of the coach units report for a caller with both `view` and `view_own` and a `sectionId` outside their grant.

## PR #1587 — feat(activities): who closed the session and late coach corrections (#1582)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A09, A04. Deep vectors surfaced: free-text reason in the audit redo input at merge time (fixed on main by #1667).
- Recommended next run: `om-auto-sec-report-pr pr:1667` — confirm the #1664 clean-up plan covers the correction entries written between 2026-12-14 and 2026-12-16.

New route `GET, POST /api/activities/occurrences/{id}/coach-correction`: both methods declare `requireAuth` + `requireFeatures: ['activities.manage']`; scope comes from the session (`trustedScopeOf`); `GET` reads the session in that scope (404 otherwise) and runs `assertInScope` with `PLAN_KINDS` (coordinator of the section or club administrator); `POST` goes through `activities.occurrences.correct_coach`, which re-authorizes with `authorizeScoped` under the optimistic lock, checks the correction window (current or previous club month), the candidate list and the busy rule. The reason is 3–200 characters, stored encrypted (`encryption.ts` `substitutionReason`). New columns `completed_by_person_id` / `completed_at` sit on an existing table already in `lib/club-tables.ts`. `closedBy` appears only on staff reads (session detail, staff calendar, attendance list).

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/commands/substitutions.ts:114`

- **What:** At merge (2026-12-14) `substitutionLog` set no `replayable: false`, so the correction reason (free text about a coach) went into `action_logs.command_payload.__redoInput`; #1667 (2026-12-16) added `replayable: false` for every substitution command.
- **Why:** Rows written in those two days keep the plain reason in the audit log, outside the encrypted column and the erasure; readable only by the club's audit viewers.
- **Fix:** Fixed for new rows; scrub the old rows with the #1664 clean-up (tracked as #1664).
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/commands/cover-requests.ts` — same pattern, same risk — same window, see the #1591 fragment.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/api/occurrences/[id]/coach-correction/route.ts:26`

- **What:** A correction rewrites who led a closed session (and so who the units report pays) without the corrected coach's confirmation; it is bounded by the section grant, the two-month window and a required reason, and leaves a `coach_corrected` history entry.
- **Why:** By design; a coordinator could shift paid units between coaches of their section, visible only in the history and the audit log.
- **Fix:** Consider notifying the previous and the new coach of a correction so the affected coach sees it.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature metadata per method | covered | both methods `activities.manage` |
| Section grant on read and write | covered | `assertInScope` / `authorizeScoped` with `PLAN_KINDS` |
| Cross-club id | covered | scoped `findOccurrence`, 404 |
| Optimistic lock / TOCTOU | covered | lock token required; busy check inside the transaction |
| Mass assignment | covered | strict schema; id from the URL |
| Audit payload with free text | risk surfaced | info: fixed by #1667, old rows #1664 |
| Encryption of the reason | covered | `substitutionReason` encrypted field |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1667` — verify the redo-input fix and the clean-up scope for rows written before it.
- `om-auto-sec-report-pr pr:1588` — the units report and monthly summary that consume the corrected coach.
- Audit who receives `closedBy` and substitution reasons across staff reads (`services/calendar.ts`, `services/attendance-list.ts`).

## PR #1565 — feat(groups): category, level and league on the group cards; "{n} medicals to renew" in the squad header (#1551)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1620` — the server-side medicals count that followed this client-only one.

### [Info] A01 Broken Access Control — `packages/app/src/modules/groups/components/club/ClubGroupPage.tsx:1`

- **What:** Client-only change: the squad header counts red and orange chips from the medical statuses the page already loaded through the audited `GET /api/people/medical-status` (`medicalsToRenewCount` in `packages/ui/src/member/medical-status-model.ts`), so no new health data leaves the server; group class parts are rendered as escaped React text.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New health-data exposure | covered | derived from statuses already returned to the same caller |
| XSS from league / level text | covered | React text nodes, no raw HTML |
| Refused calls from the phone page | not applicable | no new request |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1620` — the list-level count moves the same health data into the groups route.

## PR #1534 — feat(club_core,pilot_register): club access state in the core, written by the pilot register (#1529)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A09. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1613` — the guards that act on this state are where a mistake would refuse too little.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/commands/access-state.ts:70`

- **What:** `club_core.access_state.set` accepts only a `system_job` grant with the scope taken from the job context (`allowedKinds: ['system_job']`, `scopeSource: { job: true }`), so no club user, not even the club administrator, can set or clear their own club's state; the shell (`packages/app/src/modules/club_core/services/access-state-cli.ts:40`) and the register's sync (`packages/app/src/modules/pilot_register/services/access-state-sync.ts:28`) run it with `jobCommandContext` in one club's scope, after the approved lookups.
- **Why:** The writer boundary of Q-AS02 holds.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/api/access-state/route.ts:15`

- **What:** `GET /api/club_core/access-state` and the deprecated alias `GET /api/pilot_register/club-status` (`packages/app/src/modules/pilot_register/api/club-status/route.ts:73`) declare `requireFeatures: ['club_core.manage']`, read only the session's trusted scope and answer `no-store`; `restrictedClubOf` reads only the caller's tenant row (`packages/app/src/modules/club_core/services/access-state.ts:161`). The new table `club_core_access_states` is in `packages/app/src/modules/club_core/lib/club-tables.ts:15`. Notice e-mails are React elements (escaped).

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/club_core/commands/access-state.ts:160`

- **What:** The audit entry is `replayable: false` (no `__redoInput`, per the #1664 rule), but its `context.state` still holds the writer's input, including `contactEmail`.
- **Why:** That address is the operator's business contact (`VEREINO_OPERATOR_CONTACT_EMAIL`), not a club member's, so the exposure is negligible; worth keeping in mind if a writer ever passes a person's address.
- **Fix:** Optionally drop `contactEmail` from the logged state.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Who may write the state | covered | `system_job` only, scope from job |
| Tenant scope on reads | covered | session scope / tenant row only |
| Cross-club id → 404 | not applicable | no id input |
| Feature metadata per method | covered | `club_core.manage` |
| Raw input in audit `command_payload` | covered | `replayable: false` |
| New `tenant_id` table in club tables | covered | listed |
| HTML injection in notice e-mails | covered | React element templates |
| Row id before flush | covered | flushed before the id is used |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1613` — the guards built on this state (interceptor, API guard, page middleware, public intake).
- Audit `pilot_register.pilots.sync_access_state` and the daily job for a club whose register row moves between operator tenants (fail closed when the operator scope is missing).
- `om-auto-sec-report-pr pr:1539` — the other cross-club read added the same day.

## PR #1578 — feat(foundation): CLI migrations and isolation runner for modules of the overlaid Enterprise package (#1568)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A01 Broken Access Control — `packages/app/.ai/qa/tests/_fixtures/isolation/probe.ts`

- **What:** The cross-club isolation probe and seeds now also cover routes of overlaid Enterprise modules (fixture module `enterprise_demo` in CI), so a private module's routes get the same club-B-answers-404 check as public ones.

### [Info] A08 Software and Data Integrity Failures — `packages/app/scripts/vereino-cli-db-overlay.mjs:152`

- **What:** The new `db rollback --module <id> [--all]` command is shell-only, reads `DATABASE_URL` from the environment and touches only the named module's migrations; it is an operator tool covered by the "ask before migrations" rule, no request reaches it.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Isolation coverage for new modules | covered | overlay modules probed |
| Destructive CLI reachable from requests | not applicable | shell-only |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1586 — docs(runs): file the phase stories of the coach substitutions spec (#1542)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1586` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run log (docs only)`
- Run log filing phase stories of the coach substitutions spec; no sensitive content.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1579 — chore(enterprise): register equipment and grant_settlement in the Enterprise switch
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1579` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run logs for Enterprise switch`
- Despite the `chore` prefix the PR adds only two run logs (the code landed in #1569). The change it describes registers two Enterprise module ids behind `NEXT_PUBLIC_VEREINO_ENTERPRISE` with empty placeholders: no route, ACL or implementation in the public repo.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1564 — feat(groups): a coordinator enters a player's medical date on the phone roster (#1548)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A09. Deep vectors surfaced: none.
- Recommended next run: Audit `people.persons.medical.set` end to end (coordinator-of-section check, consent check, undo) — this PR adds a second, phone-first entry point to it.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/commands/medical.ts:54`

- **What:** The new bottom sheet (`groups/components/club/MedicalDateSheet.tsx`) only calls the existing `PUT /api/people/persons/{id}/medical`; the server decides by record scope — the command refuses a coach (`scope_denied`) and narrows a coordinator to members of their own sections (`medical.ts:56-58`), checks the `medical` consent (409) and the optimistic lock; the UI's `useHasFeature('people.medical.manage')` only hides the button.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/people/commands/medical.ts:116`

- **What:** The health-data write keeps `replayable: false`, so the date never lands in `action_logs.command_payload.__redoInput`; the route answers `private, no-store`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side club-grant check (coordinator of the person's section) | covered | command, not UI |
| Cross-club person id | covered | command reads the person in the trusted scope (404) |
| Health data in audit payload | covered | `replayable: false` |
| Consent gate for Art. 9 data | covered | 409 `medical_consent_missing` |
| Toast on 403 / refused reads | covered | `x-om-forbidden-redirect: 0`, status handled without throw |
| Caching of health data | covered | `private, no-store` |

**Next steps — go deeper**

- **[recommended]** Audit `people.persons.medical.set` and the medical read of `GET /api/people/persons/{id}` together — a coordinator reads people club-wide but may write only within their sections; confirm the `medical` block of the read follows the same narrowing.

## PR #1563 — feat(facilities): booking phone in the P-04 header and "No rates — ask by phone" (#1552)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A03. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1295` — the larger facilities change of the window.

### [Info] A03 Injection — `packages/app/src/modules/facilities/components/public/PublicScheduleView.tsx:516`

- Covered: the public place page moves the booking phone into its header. The `href` is built by `phoneHref` (`components/public/public-client.ts:108`), which keeps only digits and `+` behind a fixed `tel:` scheme, so a staff-entered value cannot become a script or another scheme. The public payload is unchanged. The phone was already published on the same page.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Link scheme injection on a public page | covered | `phoneHref` strips everything but digits and `+` |
| New public data | not applicable | same payload as before |
| Server surfaces | not applicable | component only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1295` — season rentals phase 1 carries the facilities access surface of this window.

## PR #1559 — feat(activities): one tap shows or hides a club event on the public Events page (#1549)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1618` — the public Events page this switch publishes to.

Client-only change on the member club event page: a button sends `PUT /api/activities/club-events` with `{ id, isPublic }` and the optimistic-lock header through `apiCallOrThrow` (with `OWN_FORBIDDEN_STATE` headers, so a 403 does not raise the platform toast). The button shows only when the detail says `mayManage` (`components/club/ClubEventDetailPage.tsx:146`); the server gate is unchanged and independent of the UI: `PUT` requires `activities.manage` and `activities.club_events.update` re-authorizes with `CLUB_EVENT_MANAGE_KINDS` (`commands/club-events.ts:384`), with the lock compared in the transaction.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/components/club/ClubEventDetailPage.tsx:163`

- **What:** Publishing a club event is now one tap from the phone; the decision stays server-side and is undoable and audited through the existing update command.
- **Why:** Covered; noted because publishing moves event data (title, dates, place) onto the sessionless public page.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| UI-only gate | covered | server re-authorizes with the manage kinds |
| Optimistic lock | covered | lock header sent; 409 surfaced |
| CSRF on the mutation | covered | platform API client and cross-site check (#744) |
| 403 toast leak | covered | `OWN_FORBIDDEN_STATE` headers |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1618` — what a published event exposes on P-06.
- Audit the public club event page for fields of an unpublished event reachable by a guessed slug.
- `om-auto-sec-report-pr pr:1461` — the public header framing.

## PR #1558 — feat(people): each ward card on the profile shows the medical certificate chip (#1546)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed — renders a field the profile response already carried.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/components/club/ClubProfilePage.tsx:421`

- **What:** The ward card renders the `medical` block that the guardian's own profile response already returned for each ward; no new API call or field, and the status is the same one the ward page shows.
- **Why:** Covered; the medical status reaches only the guardian who already reads it on the ward page.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New server surface | not applicable | client only |
| Health data exposure | covered | existing field, same audience |

**Next steps — go deeper**

- **[recommended]** Audit the `/api/people/me` ward block for consent gating of the medical status — health data on the profile.
- None further for this change.

## PR #1555 — docs(specs): coach substitutions between coaches and the monthly coach-hours summary (#1542)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1555` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `coach substitutions spec, Security section`
- Design reviewed: scope from the session, candidate status recomputed on every read and write, a non-candidate gets 404, `note` and `reason` encrypted and kept out of events, push and logs, monthly summary notices carry counts only. A coach reason may reveal health data; handled by the optional field and lawyer item L-CS01.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1543 — docs(specs): D-063 plan for moving the operator tools to vereino-enterprise (#1540)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1543` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `D-063 plan, operator tools to vereino-enterprise`
- The plan moves operator tools to a private package. Security-relevant design: the operator tool group is switched on by one licence key (see #1538) and a build-time module switch; the club list service for cross-club reads keeps the approved shell/tenant caller rule. At implementation, the licence check must not be the only barrier: operator routes keep their tenant guard and `pilot_register.*` features.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1569 — feat(enterprise-switch): register equipment and grant_settlement with overlay fixture stubs (#1567)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: audit of the private Enterprise module(s) `equipment`, `grant_settlement`: their routes, deny entries and isolation inventory.

### [Info] A01 Broken Access Control — `packages/app/src/modules.ts:156`

- Registers the Enterprise module id(s) `equipment`, `grant_settlement` inside the `enterprise-switch` block, plus a public CI fixture stub with no entities, routes, pages or features. A public build is unchanged. The real modules ship from the private `@vereino/enterprise` package, so their routes, scope handling, `lib/club-tables.ts` entries and cross-club probes are outside this public review.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New routes reachable in public build | not applicable | build-time switch off |
| New module code | inconclusive (next step) | private package |

**Next steps — go deeper**

- **[recommended]** Audit the private module(s) `equipment`, `grant_settlement` in the Enterprise repository (routes, scope, tenant deny, isolation inventory).
- `om-auto-sec-report-pr pr:1745`: the deny seam those modules rely on.
- Audit the overlay CI job to confirm it runs `route-isolation:check --modules-root` against the real package before an image is built.

## PR #1557 — feat(activities): M-03 calendar shows a cancel reason and "Declarations closed" (#1544)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1475` — the same member calendar list.

Client-only change in `components/club/club-client.ts`: a member card on the M-03 calendar shows "Declarations closed" for a started planned session and the cancel reason of a cancelled one, through the shared `todayEntryNotice` (already used by Today, M-02). The reason comes from the member calendar response the card already reads; staff cards are unchanged. Rendered through the translation with the reason as a variable, then as text.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/components/club/club-client.ts`

- **What:** The staff-typed cancel reason (3–200 characters) is shown to every member and guardian of the session on one more screen.
- **Why:** By design (Today already shows it); a reason that names a person or a health matter ("coach ill") reaches all families.
- **Fix:** Keep the cancel dialog's hint that the reason is shown to families; no code change needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New data in the member response | not applicable | client change only |
| XSS of the reason | covered | text node via translation variable |
| Staff/member perspective | covered | `isStaffPerspective` keeps staff cards unchanged |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1475` — the member calendar list rendering.
- Audit the member calendar route for fields of a cancelled session beyond the reason (coach name, substitution history).
- `om-auto-sec-report-pr pr:1587` — staff-only fields on the same session.

## PR #1554 — docs(analysis): gap analysis against the mockup and brief, 10 stories filed (#1541)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1554` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `gap analysis against the mockup`
- Ten stories filed; product text only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1539 — feat(club_core): club list service for cross-club callers (#1537)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: caller kind is self-declared.
- Recommended next run: `om-auto-sec-report-pr pr:<next PR that calls clubCoreClubList>` — each new caller must be shell-only or run in a tenant that holds no club.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/services/club-list.ts:71`

- **What:** `listClubs` returns ids, slugs and settings ids only, fails closed on a malformed caller, and refuses a tenant that holds a club (tombstones included, `packages/app/src/modules/club_core/data/queries.ts:125`); the SQL takes no input beyond a bound tenant id. The only caller on `main` is the shell command `training library-disciplines` (`packages/app/src/modules/training/services/library-disciplines.ts:24`).
- **Why:** Matches the approved D-063 point 2 contract in `AGENTS.md`.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/lib/club-list.ts:32`

- **What:** The `{ kind: 'shell' }` caller is a value any code can pass; nothing proves the call comes from the shell, so the rule "shell callers only" rests on review.
- **Why:** A future request handler passing `shell` would list every club's tenant and organization id to its caller (no personal data, but it breaks the club isolation of ids).
- **Fix:** Add a lint or `yarn verify` check that `kind: 'shell'` appears only in `cli.ts`-reached files, or require a capability object only the CLI entry can create.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Missing scope read as "all clubs" | covered | malformed caller refused |
| Club tenant asking for every club | covered | refused with `club_list_refused` |
| Data returned | covered | ids and slugs only |
| SQL injection | covered | bound parameter |
| Caller authenticity | risk surfaced | info: self-declared `shell` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:<next PR that calls clubCoreClubList>` — verify the caller kind.
- Audit which tenants "hold no club" in production (super-admin or platform tenants) — each could list every club from a request.
- `om-auto-sec-report-pr pr:1534` — the other cross-club contract added that day.

## PR #1530 — docs(specs): club access state in the core (#1529)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none beyond the listed entries.
- Recommended next run: `om-auto-sec-report-pr #1530` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `club access state spec, Security section`
- Design reviewed: the writer command needs a `system_job` grant for the club (a club administrator cannot set or clear it), the route needs `club_core.manage`, reads are keyed on the session tenant (the operator tenant is no longer read on club requests), no sensitive data. Code on `main` matches (approved entry in `AGENTS.md`).

### [Nit] A04 Insecure Design — `spec text, Abuse and failure modes`
- **What:** On a guard read failure the page middleware "keeps the page", while the API guard and interceptor fail closed with a 500.
- **Why it matters:** A lapsed (read-only) club could still see pages during a store outage; reads of its own data only, so this is defence in depth, not cross-club exposure. Writes stay refused by the API guard.
- **Fix:** Say explicitly in the spec that page rendering is a read of own data and that every mutation goes through the API guard; add a test that a failed read still refuses a write.
- **Apply elsewhere:** Other guards that fail open for page navigation (`/backend` and `/club` middleware).

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1538 — docs(decisions): D-063 note — operator tool group switched on by one licence key
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1538` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `D-063 note`
- Operator tool group switched on by one licence key. A licence key is a build or deploy setting, not an access control. Operator routes must keep their own tenant and feature checks; the spec states them.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1536 — fix(facilities): localised dates in the bans table and the rate, zone and closure labels (#1532)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1295` — the larger facilities change of the window.

Client-only: date labels in the bans, closures, incidents, rates and zones tables and one pure formatter in `lib/display-format.ts` with tests. `facilities-client.ts` only drops local formatting helpers; no request, route or access rule changed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS in rendered labels | covered | React text, no raw-HTML sink |
| Server surfaces | not applicable | components and a pure formatter only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1295` — season rentals phase 1 carries the facilities access surface of this window.

## PR #1535 — fix(payments): a one-off charge reads "One-off" on /club/payments (#1533)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — label logic only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side access and scope | not applicable | client page and a pure label function in `lib/charge-ledger.ts` |
| XSS in rendered values | covered | values rendered as React text, no raw HTML |

**Next steps — go deeper**

- **[recommended]** None needed for this unit; covered by the batch's course fee and charge-ledger units.

## PR #1519 — feat(payments): leaving mid-course — club rule, settlement proposal and treasurer confirm or waive (#1492)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 7 findings: 0 blocker, 0 major, 1 minor, 1 nit, 5 info; 0 withheld.
- Top OWASP categories: A09, A04, A01. Deep vectors surfaced: personal free text in the audit redo input.
- Recommended next run: audit every undoable `payments` command for raw free-text input reaching `action_logs` — the gap here is the same class #1664 tracks.

### [Minor] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/payments/commands/course-leaves.ts:295`

- **What:** `payments.course_leaves.confirm` and `payments.course_leaves.waive` are undoable but their `buildLog` sets neither `replayable: false` nor an ids-only `redoInput`, so the command bus stores the raw input — including the treasurer's free-text `reason` — as `action_logs.command_payload.__redoInput`.
- **Why:** the module itself treats that reason as free text about the person (encrypted column `decision_reason`, nulled by the departure contributor at `services/departure-contribution.ts:188`), but the copy in the audit log survives the person's erasure, breaking the erasure promise and the repository rule on command input with free text about a person.
- **Fix:** give both commands a `redoInput` of ids (plus `updatedAt`/`refundAmount`) with a `redo` that rebuilds the rest from `snapshotAfter`, as the sibling cash-handover decision does with `replayable: false` (#1664 pattern), and cover the stored redo input in a test through the real command bus.
- **Apply elsewhere:**
  - `packages/app/src/modules/payments/commands/cash-handovers.ts:422` — same pattern, different context — worth a look — the reference fix for a free-text reason; confirm the other payments decision commands follow it.
  - Already tracked as a class by #1664 (open: "anonymization leaves personal data in the audit log", sweep of other modules).

### [Nit] A01 Broken Access Control — `packages/app/src/modules/payments/subscribers/course-leave-on-membership-updated.ts:29`

- **What:** both new membership subscribers fall back to the event payload's `tenantId`/`organizationId` when the subscriber context carries none.
- **Why:** the events are internal and emitted from a trusted scope, so this is defence in depth only; the repository rule is never to trust payload scope, and the same fallback exists in about twenty other subscribers.
- **Fix:** fail closed (return) when the subscriber context has no scope, or assert the payload scope equals the context scope; treat it as one repo-wide sweep.
- **Apply elsewhere:**
  - `packages/app/src/modules/payments/subscribers/course-leave-on-membership-deleted.ts:29` — same pattern, same risk
  - `packages/app/src/modules/payments/subscribers/gateway-captured.ts` — same pattern, different context — worth a look
  - `packages/app/src/modules/facilities/subscribers/payment-recorded.ts` — same pattern, different context — worth a look

### [Info] A04 Insecure Design — `packages/app/src/modules/payments/commands/course-leaves.ts:181`

- **What:** confirm and waive load the settlement with a row lock (`authorizeScoped` always passes a pessimistic write lock to `loadTarget`), check `proposed` plus the client's `updatedAt`, and confirm also row-locks the leaver's course charges and recomputes the proposal before cancelling or issuing anything (stale → 409 `course_leave_stale`).
- **Why:** a double confirm, a confirm racing a waive, or a payment recorded meanwhile serialises and the loser gets a 409; the open-proposal partial unique index keeps one proposal per fee and person; covered.
- **Fix:** none needed.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — `packages/app/src/modules/payments/commands/course-leaves.ts:203`

- **What:** an edited refund is capped at what can be refunded (422 `course_leave_refund_exceeds_paid`) and needs a reason; the refund is only recorded "to refund" — no money moves automatically; undo is refused once anything was refunded since the decision or the settlement charge was paid or cancelled.
- **Why:** the settlement cannot be used to pay out more than was paid nor to undo away a refund; covered.
- **Fix:** none needed.
- **Apply elsewhere:** None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/api/course-leaves/[id]/confirm/route.ts:10`

- **What:** both routes require `payments.course_leaves.manage` per method and the command requires a `treasurer` or `club_admin` grant on the club-wide target loaded within the trusted tenant (another club's id: 404); families never read a proposal — their charge lists only gain a `settledByLeave` flag, and checkout refuses a settled course charge (409 `charge_not_open`).
- **Why:** no guardian or coach can see or decide another family's settlement; covered.
- **Fix:** none needed.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — `packages/app/src/modules/payments/lib/club-tables.ts:21`

- **What:** the new `payments_course_leaves` table joins the club tables list, the data export (section A5), the departure contributor (reason nulled, amounts kept as accounting records under R1), the retention and ROPA docs; the overview never sends the decrypted reason in the list.
- **Why:** club export/deletion and personal-data erasure reach the new rows; covered (except the audit copy above).
- **Fix:** none needed.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — `packages/app/src/modules/payments/commands/course-leaves.ts:219`

- **What:** confirm cancels open course charges with nothing recorded paid; an online checkout already started on such a charge is not looked at, so a provider capture arriving after the cancellation lands on a cancelled charge.
- **Why:** money is not lost (the existing capture path records it), but the treasurer may have a payment on a cancelled charge to reconcile; inconclusive without tracing the capture path.
- **Fix:** confirm that a capture on a cancelled charge is recorded as an overpayment to refund, or refuse the confirmation while an open checkout holds one of the charges.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| TOCTOU confirm/waive twice or concurrently | covered | row lock on the settlement + version + charge locks |
| Payment recorded during confirm | covered | charges locked, proposal recomputed, 409 |
| Refund above paid | covered | 422 cap, reason required |
| Undo after a refund | covered | `course_leave_not_undoable` |
| In-flight online checkout vs cancellation | inconclusive (next step) | capture path not traced |
| Treasurer grant on server | covered | `authorizeScoped` with `PAYMENTS_WRITE_KINDS` |
| Cross-club id | covered | trusted tenant + scope check, 404 |
| Guardian access to another family's settlement | not applicable | no family-facing settlement read |
| Payload scope in subscribers | risk surfaced | nit, defence in depth |
| Raw SQL | covered | parameterised `refundedSinceDecision` |
| New tenant table in club tables | covered | `payments_course_leaves` listed |
| Erasure reaching the new table | covered | reason nulled on departure |
| Personal data in audit `command_payload` | risk surfaced | minor, redo input holds the reason |
| Events ids-only and scoped | covered | ids + trusted scope |
| Email/HTML injection | covered | React email elements, params schema with length caps |

**Next steps — go deeper**

- **[recommended]** Audit every undoable command in `packages/app/src/modules/payments/commands/` for free-text or personal input without a redo projection — fold into #1664.
- Trace the provider capture path for a charge cancelled while its checkout was open (`payments/services/checkout.ts`, `payments/subscribers/gateway-captured.ts`).
- Repo-wide sweep of subscribers that fall back to payload scope — fail closed instead.
- `om-auto-sec-report-pr pr:1507` — the course overview this unit extends.

## PR #1531 — feat(activities,open_events): required fields in the add-entry sheet and the coach's phone forms (#1331)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1508` — the same required-field pattern on the club event forms.

Form UX change (required marks, `aria-required`, `ErrorSummary`, focus on the first problem) in `AbsenceNoticeFormPage`, `ClubEventFormParts`, `ClubEventPage`, `ClubSessionEditPage` and the open events `AddEntrySheet`. Client-side checks only add hints; every submit still goes to the unchanged API routes, whose schemas and commands decide. No new request, data or sink.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Client-only validation replacing server checks | covered | server schemas unchanged |
| XSS in error messages | covered | catalog texts, React text |
| New API surface | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1508` — the sibling forms of the same pattern.
- Audit `open_events` add-entry route for the server-side twin of every field this sheet marks required.
- `om-auto-sec-report-pr pr:1424` — the absence notice form's server side.

## PR #1518 — feat(groups): skill levels per discipline (#1502)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A03. Deep vectors surfaced: none.
- Recommended next run: Audit the new `groups.sectionLevels` seam once an Enterprise consumer exists — it reads in whatever scope the caller passes.

### [Info] A01 Broken Access Control — `packages/app/src/modules/groups/api/options/levels/route.ts:21`

- **What:** The new `GET /api/groups/options/levels` declares `requireFeatures: ['groups.view']`, takes the scope from `trustedScopeOf`, answers a section of another club with 404 (D-034) and has cross-club probes in `inventory/groups.json`; level dictionaries and entries are always read with the trusted scope (`services/levels.ts`).

### [Info] A01 Broken Access Control — `packages/app/src/modules/groups/commands/groups.ts:234`

- **What:** A group's `levelEntryId` is accepted only after `isLevelEntry` finds it in an active level dictionary of the club (and the section's discipline) in the command's scope, so a foreign or stale entry id cannot be attached; the new column `level_entry_id` lives on the existing `groups_groups` table (no new `tenant_id` table, club-tables unchanged).

### [Info] A03 Injection — `packages/app/src/modules/club_core/components/public/PublicClasses.tsx:1`

- **What:** The public club page now shows the level label, which a club administrator can edit on the platform dictionaries page; it is rendered as React text (escaped) and read only for groups the public catalogue already admitted (`isPublic`, active, live).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| ACL metadata per method on the new route | covered | `groups.view` |
| Cross-club section / entry ids | covered | 404 on section, entry validated in scope |
| Mass assignment on group write | covered | strict validators; entry id validated |
| Stored XSS via admin-edited labels on public page | covered | escaped rendering |
| New DI seam (`groups.sectionLevels`) | covered | no open-core consumer; reads in passed scope (contract comment requires trusted scope) |
| Migration scope | covered | additive column + index |

**Next steps — go deeper**

- **[recommended]** Review the first consumer of `groups.sectionLevels` (E47) for a scope taken from the request rather than the trusted session scope.

## PR #1527 — fix(foundation): pre-deploy map sync encrypts plain values under complete maps (#1523)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A02. Deep vectors surfaced: none.
- Recommended next run: audit of the `--reencrypt` behaviour on a large staging copy, the only path that rewrites every club's rows on each deploy.

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/foundation/lib/encryption-map-sync.ts:148`

- Rows are now selected in SQL by "value is not shaped like platform ciphertext" (`SEALED_VALUE_PATTERN`). A plain value that a user deliberately shapes like ciphertext stays in plain text. Only the author's own value is affected, and it carries no confidentiality loss for anyone else. The pattern is a fixed literal, not built from input, so there is no SQL injection.

### [Info] A02 Cryptographic Failures — `scripts/vereino-predeploy.sh:22`

- Every deploy now runs `sync-maps --all --reencrypt`, which closes plain values that code paths other than the sync left behind. An `incomplete` tenant (a row changed during the run, or no key) makes the command fail and the deploy stop while the previous release keeps serving. This fails closed, at an availability cost.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Double encryption / unreadable data | covered | sealed empty string and ciphertext skipped |
| SQL injection | covered | constant regex, quoted identifiers, bound tenant |
| Plaintext left at rest | covered | re-encrypt on every deploy |
| ReDoS | covered | anchored, linear PostgreSQL regex |

**Next steps — go deeper**

- **[recommended]** Run `sync-maps --dry-run --reencrypt` on a staging copy and compare its output with `encryption-keys verify`, to confirm that no declared column remains plain.
- `om-auto-sec-report-pr pr:1440`: the base sync.
- Audit non-text declared columns (`rowsUnsupported`) across modules.

## PR #1515 — fix(payments): course fee form follow-ups — required term end, course hint, course run name (#1513)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1500` — the course issue and public price this form feeds.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/services/generation.ts:234`

- The generation list adds each course run's term dates, read from fees in the same scope as the runs (`{ ...scope, id: { $in } }`); the route keeps its feature metadata. The required term end is a form hint; the server already refuses a course without one (`courseFeeProblem`). Covered.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope of the added read | covered | same scope as the generation rows |
| Client-only validation | covered | server-side `course_fee_invalid` unchanged |
| Response data exposure | covered | term dates of the club's own fees, staff route |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1500` — the server side of the course fee.
- `om-auto-sec-report-pr pr:1507` — instalment rules behind the same form.
- None further for this unit.

## PR #1528 — feat(activities): SZSP attendance lock from the session end and "Turniej" in the camp subtypes (#1526)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1316` — the write path of the dictionary defaults.

Changes the lock instant of the SZSP attendance reminder from a session's start to its end (`lib/szsp-attendance.ts`, falling back to the start when the end is missing or not after it), moves the reminder job's window to `end_at` (`services/szsp-deadline-reminders.ts`, still scoped by the club's tenant and organization), and adds one default dictionary entry. The lock is a reminder/display deadline mirrored from the external portal, not an access control in Vereino; no route, recipient rule or scope changed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Job scope | covered | query keeps the club scope; only the time column changed |
| Reminder recipients | covered | unchanged (`unstaffedWarningRecipients`) |
| Access control | not applicable | lock is informational |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1316` — the write path of the dictionary defaults.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md` — design look at who sees children's attendance in the copy view.
- None further for this unit.

## PR #1522 — ci(deploy): build the Enterprise overlay image for Railway staging in GitHub Actions (#1520)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A05, A08. Deep vectors surfaced: closed-source text in a public log on build failure.
- Recommended next run: none for this unit — the workflow is carefully fenced.

### [Nit] A05 Security Misconfiguration — `.github/workflows/enterprise-staging-image.yml:169`

- **What:** `BUILDKIT_PROGRESS: quiet` hides step output on success, but a failing `RUN` still prints that step's error output (for example a TypeScript or `next build` error quoting source lines of the private package) into a run log of this public repository; the workflow header acknowledges it.
- **Why:** Closed Enterprise source fragments can become readable by anyone who opens the failed run (no user data, but the confidentiality the workflow is built to protect).
- **Fix:** Run the build step with its log captured to a file and print only a fixed failure line (keeping the file out of artifacts), or build in the private repository's own Actions and only pull the image here.
- **Apply elsewhere:**
  - None found.

### [Info] A08 Software and Data Integrity Failures — `.github/workflows/enterprise-staging-image.yml:49`

- **What:** Trust is well fenced: no `pull_request` trigger, `workflow_run` only for a successful `push` to `main` of this repository, `ENTERPRISE_TOKEN` in a `main`-only environment and only in the SHA lookup and a `persist-credentials: false` checkout, the package source removed after the build, GHA cache read-only (`cache-from` only, line 184), private-visibility checks before and after the push, all actions pinned by SHA.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| `pull_request_target` / untrusted trigger reaching secrets | covered | no PR trigger; `workflow_run` filtered to push on `main` of this repo |
| Secrets in build args/layers | covered | named build context, no ARG/secret mount |
| Cache poisoning | covered | cache read from the `main` scope only, never written |
| Closed code in public logs | risk surfaced | `.github/workflows/enterprise-staging-image.yml:169` |
| Image provenance | covered | immutable tag `<public sha>-<enterprise sha>`; no attestation by design (private package) |

**Next steps — go deeper**

- **[recommended]** Audit the `enterprise-staging` environment's branch rule and reviewers in GitHub settings against `docs/ops/github-settings.md` 10a — the workflow's secret boundary depends on it.
- Audit the private package's own CI for the same token and log rules.

## PR #1525 — docs(specs): social sign-in real-provider gates on staging
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1525` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run log, social sign-in real-provider gates`
- Records staging evidence. It names the Facebook app id (a public identifier), the staging redirect and data-deletion callback URLs (public endpoints), and states that no secret is recorded; `yarn secrets:check` passed. Client id and secret live in service env, not in the repo. The data-deletion callback answering 400 to a bad signature is the expected check.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1524 — docs(ops): single-club restore drill of test-bramka (2026-12-12)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 1 nit, 0 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none beyond the listed entries.
- Recommended next run: `om-auto-sec-report-pr #1524` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Nit] A05 Security Misconfiguration — `.ai/runs/2026-12-12-single-club-restore-drill-test-bramka.md (steps 1, 6)`
- **What:** The log writes the maintainer's local home path (user name), the sha256 of a club export archive, a scratch container name and part of user and audit row ids.
- **Why it matters:** Not a secret; it names a person's machine path and fingerprints a staging export. Low value to an attacker but it is personal and operational detail in a public repo.
- **Fix:** Use `<drill dir>` instead of the home path and drop the archive checksum from public logs.
- **Apply elsewhere:** Other run logs and `docs/ops/restore-drills.md` for local paths and user names.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1521 — feat(activities): competitions with participant results and daily series (#1503)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A09, A01. Deep vectors surfaced: personal data kept in the audit log after erasure (tracked).
- Recommended next run: `om-auto-sec-report-pr pr:1521 --deep-scan` — sweep every undoable `activities` command that keeps a person-linked raw input as its redo input.

### [Nit] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/commands/results.ts:189`

- **What:** `activities.occurrences.record_results` is undoable and its `buildLog` sets neither `replayable: false` nor an ids-only `redoInput`, so the command bus keeps the raw input (person ids with each child's place and result value) as `command_payload.__redoInput`, next to the before/after snapshots that hold the same values.
- **Why:** a child's competition result is personal data; the departure erasure deletes `activities_competition_results` rows but not the audit copies, so the values outlive the erasure (readable only by the club's own audit viewers, hence nit).
- **Fix:** return a `redoInput` of `{ id }` with a `redo` that rebuilds the items from `snapshotAfter` (as `people.persons.update`), and let the #1664 work reach these snapshots.
- **Apply elsewhere:**
  - None found in this PR's surface; the erasure gap of audit snapshots in general is tracked as #1664.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/competition-results.ts:56`

- Results read and write are well scoped: the session is loaded with the trusted tenant and organization (another club's id is null → 404), the write goes through `authorizeScoped` with the check-off grants (assigned coach, coach of the group, section coordinator, club administrator), a member sees only their own and their wards' rows (`visibleToMember`) and only when concerned by the session, the body schema is `.strict()` with the URL id winning, items are capped, responses are `private, no-store`, and isolation probes exist in the inventory (`activities.json`, `/api/activities/occurrences/[id]/results`).

### [Info] A04 Insecure Design — `packages/core/src/recurrence.ts:199`

- `FREQ=DAILY` is opt-in per caller (only `activities`), requires an end, refuses `BYDAY`/`INTERVAL`, and caps the span at 31 days both for `COUNT` (parse) and `UNTIL` (`checkStart`, called by `foundation/services/recurrence.ts`), so a daily rule cannot expand into an unbounded number of sessions. New table `activities_competition_results` is in `lib/club-tables.ts`, the person data export and the departure erasure (`services/departure-contribution.ts:328`). The public schedule only gains a series' start and end dates; no result or personal data reaches a public page. The discipline seeder seam runs inside `club_core.sections` with that command's trusted scope.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cross-club id on results GET/PUT | covered | scoped load → 404; isolation probes present |
| Club grant on server (coach of group) | covered | `authorizeScoped` with `CHECK_OFF_KINDS` |
| Member reading other children's results | covered | `visibleToMember`, "concerned" check |
| Mass assignment | covered | strict schema, id from URL |
| Personal data in audit `command_payload` | risk surfaced | `commands/results.ts:189` (nit, #1664) |
| New `tenant_id` table in club tables / erasure / export | covered | `lib/club-tables.ts:21`, departure and export contributions |
| Public page exposure | covered | schedule adds dates only |
| Recurrence expansion DoS / ReDoS | covered | 31-day cap; no user regex |
| DI seam scope (discipline seeder) | covered | scope from the calling command |
| Event payload | covered | ids and counts only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1521 --deep-scan` — list every undoable `activities` command whose raw input holds person-linked values and still has no ids-only redo input.
- Audit the #1664 erasure path for `activities` audit snapshots (results, attendance, absence notices) — the departure contribution deletes rows but not their audit copies.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-11-vereino-any-discipline.md` — check that later phases keep results off public pages (N01).

## PR #1517 — fix(groups): notice when a section move removes a class group's age category (#1511)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit — see `om-auto-sec-report-pr pr:1505` for the server side of section disciplines.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Access control | not applicable | client-only notice in `SectionAgeCategoryField.tsx` and catalog strings |
| XSS | covered | i18n text rendered by React |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1505` — the section discipline change guard that this notice reflects is enforced server-side there.

## PR #1516 — fix(payments): show each course instalment problem at its instalment (#1512)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1507` — the server rules for instalments.

### [Info] A04 Insecure Design — `packages/app/src/modules/payments/lib/course-instalment-findings.ts:1`

- Client-side only: the form maps instalment problems to fields. The server keeps the authoritative check (`courseInstalmentsProblem` in `commands/fees.ts`: count 2–12, sum equals the amount, increasing dates on or before the term end), so a client bypass gains nothing. Rendered text comes from i18n catalogs, no raw HTML.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Client-only validation | covered | server check unchanged |
| XSS in rendered problems | covered | catalog strings via React |
| Server surface changed | not applicable | no route, command or entity |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1507` — instalment server rules and online payment of instalments.
- `om-auto-sec-report-pr pr:1500` — the course fee base.
- None further for this unit.

## PR #1509 — feat(foundation): trust the first Enterprise licence signing key (2026-1)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: audit of the image build to confirm that the CI trust file is never present in a deployed image.

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/foundation/lib/licence-public-keys.ts:9`

- Adds the first production Ed25519 public key (SPKI PEM, kid `2026-1`). Only the public half is committed, and the private half stays offline with the owner. Verification uses `node:crypto` `verify` with a per-kid key map, and an unknown kid is refused. Rotation by adding kids is documented, but there is no revocation list for a compromised kid other than a release that removes it.

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/foundation/lib/licence-verify.ts:51`

- `test-` kids are trusted only when `VEREINO_CI=true` and the CI trust file exists. A production instance started with `VEREINO_CI=true` and a stray `.mercato/enterprise-ci-trust.json` would accept licences signed with the committed test pair, though with a warning. This gates commercial features, not data access. A boot check that refuses `VEREINO_CI=true` in production would close it.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Key material from attacker input | covered | compiled key list; extra keys only `test-` and CI-gated |
| Algorithm confusion | covered | Ed25519 only, key object per kid |
| Private key in repo | covered | public SPKI only |

**Next steps — go deeper**

- **[recommended]** Audit `Dockerfile`/deploy env so that `VEREINO_CI` and the CI trust file can never reach a production image.
- Audit `enterpriseFeatures` gate call sites to confirm that a missing licence fails closed.

## PR #1510 — docs(compliance): production on the cyber_Folks VPS and Vereino sp. z o.o. as the host
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1510` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `compliance pack, production on cyber_Folks VPS`
- Names the hosting provider, region (Poland, data centre still to confirm) and the controller. Provider names are not secrets; no IP, account id or contract number. Processor register items P-0 and P-1c stay open, which blocks production, as intended.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1508 — feat(activities): mark required fields and focus the first missing one in the club event phone forms (#1331)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1521` — the club event and competition routes these forms post to.

Form UX change in `club-event-fields.tsx`, `ClubEventFormPage`, `ClubEventFormParts` and `ClubEventPartFormPage`: required marks, problem summary and focus handling from `@vereino/ui`. No change to requests, routes or validation on the server.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Client-only validation replacing server checks | covered | server unchanged |
| XSS | covered | catalog texts |
| New API surface | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1521` — the server side of the club event forms.
- `om-auto-sec-report-pr pr:1559` — the public switch on the same event page.
- `om-auto-sec-report-pr pr:1531` — the sibling required-field change.

## PR #1507 — feat(payments): course instalments and the treasurer's course overview (#1491)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1519` — the leave settlement built on this overview is where money state changes.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/api/fees/[id]/course-overview/route.ts:110`

- **What:** the new course overview loads the fee inside the session's tenant and organization first (another club's id answers 404) and then requires a `treasurer` or `club_admin` grant (`PAYMENTS_READ_KINDS`) on top of the `payments.view` feature; the backend page carries the same feature.
- **Why:** participants' names and payment state are visible only to the club's own finance staff; covered.
- **Fix:** none needed; the client read must keep wrapping the by-design 403 (`nullWhenForbidden`) for staff without the grant.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — `packages/app/src/modules/payments/lib/payments-rules.ts:225`

- **What:** instalments are bounded at the schema (at most 50 entries, strict objects, integer amounts) and the command enforces 2–12 parts, each above zero, summing exactly to the price, increasing due dates on or before the term end (422 `course_instalments_invalid`).
- **Why:** a crafted plan cannot issue negative, zero or over-sum instalment charges; late-joiner and discount spreads always add up to the totals (`spreadAmount`, `spreadDiscount`); covered.
- **Fix:** none needed.
- **Apply elsewhere:** None found

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/payments/commands/fees.ts:314`

- **What:** fee create and update take instalments only through the strict schema and the club-administrator-scoped command with the optimistic lock; the per-instalment charges stay idempotent through the existing partial unique index on (organization, fee, person, period label).
- **Why:** a repeated or concurrent issue cannot double-charge an instalment; covered.
- **Fix:** none needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant/organization scope on the new read | covered | fee lookup narrowed to the session scope, 404 for another club |
| Club-grant check on server | covered | `treasurer` / `club_admin` asserted after the feature check |
| Money in integers, one rounding rule | covered | grosz integers; floor split with remainder on the last part |
| Over-sum or negative instalments | covered | command-side rule, 422 |
| Double charge on repeated issue | covered | partial unique index per period label |
| Mass assignment on fee write | covered | strict schemas |
| Injection / XSS in the overview | not applicable | React rendering, no raw HTML, no export file |
| Pagination cap | covered | `pageSize` max 100 |
| New tenant table | not applicable | one new `jsonb` column on an existing table |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1519` — the leave settlement cancels and issues charges from this overview.
- Audit the course charge issue (`payments/services/course-charges.ts`) under concurrent manual and daily runs — the idempotency rests on one partial unique index.
- `om-auto-sec-report-pr pr:1500` — the course fee and its public price set the base this unit extends.

## PR #1506 — feat(enrolment): course price on the sign-up form and the pro rata preview in the accept sheet (#1490)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-12-11-vereino-course-fees-paid-upfront.md` — the charge itself is created elsewhere.

### [Info] A01 Broken Access Control — `packages/app/src/modules/enrolment/services/views.ts:698`

- **What:** The new staff route `GET /api/enrolment/applications/{id}/course-quote` requires `enrolment.applications.decide`, loads the application in the session scope, refuses (404) an application of a section the caller does not decide and (422) a group that is not a live group of that section, and has cross-club probes in the isolation inventory.
- **Why:** The pro rata preview cannot be used to read fees of another club or another section.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/enrolment/services/directory.ts:319`

- **What:** The sign-up form's course prices come from the section page's `payments.publicPrices` block, only while the club publishes `prices` and only for public groups; the quote is a read-only preview and no client-supplied amount is used anywhere.
- **Why:** No price manipulation path through the form or the accept sheet.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| IDOR on application id / group id | covered | scope + decider sections + live-group check |
| Cross-club id answers 404 | covered | isolation inventory probes added |
| Feature metadata per method | covered | `requireFeatures: ['enrolment.applications.decide']` |
| Price taken from client | not applicable | preview only, server computes |
| Public data minimisation | covered | public groups, published `prices` block only |
| Cache headers | covered | `no-store` on the quote; public form via `publicRoute` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-12-11-vereino-course-fees-paid-upfront.md` — where the accepted child's course charge is actually created.
- Audit `payments/services/directory.ts` `plannedSessionCount` callers for scope on the activities seam.
- `om-auto-sec-report-pr pr:1656` — the public instalment wording of the same block.

## PR #1505 — feat(club_core): discipline per section with own age categories (#1501)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A08. Deep vectors surfaced: none.
- Recommended next run: Audit the club_core to groups DI contracts (`groups.disciplineSeeder`, `groups.disciplineUsage`, `groups.sectionUsage`) for scope derivation — they write in the section command's transaction.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/commands/sections.ts:1`

- **What:** A section's discipline is set only by the existing club-administrator section commands; the seeder and the usage count it calls through DI (`club_core/services/discipline-contracts.ts`, registered by `groups/di.ts`) take tenant and organization from the stored section row, never from the payload, and run in the command's transaction (a failing seed rolls back); undo re-runs the same guard.

### [Info] A01 Broken Access Control — `packages/app/src/modules/groups/api/options/age-categories/route.ts:1`

- **What:** The age category picker gained `sectionId`; a section of another club answers 404 (D-034) and the isolation inventory was extended; `GET/POST /api/groups/age-categories` accept a `discipline` parameter validated against the catalogue (422 otherwise) and keep the club-administrator check on writes.

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/club_core/data/validators.ts:1`

- **What:** `discipline` is accepted as any short string (max 40) and the command maps an unknown id to 422 `section_discipline_unknown`, so no arbitrary value is stored; the event payload of section events gains only the discipline id.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope taken from session / stored row | covered | seeder and usage get the row's tenant and organization |
| Cross-club section id on new query params | covered | 404 + new isolation probes |
| Mass assignment | covered | strict schemas; discipline whitelisted in command |
| Personal data in events or audit | not applicable | discipline id only |
| Migration | covered | additive column with default |
| New `tenant_id` table | not applicable | column on existing table; seeded dictionaries are platform `dictionaries` rows |

**Next steps — go deeper**

- **[recommended]** Audit the `club_core` ↔ `groups` DI contracts (`discipline-contracts.ts`, `groups.sectionUsage`) together with club deletion — confirm the seeded per-discipline dictionaries are removed with the club (platform `dictionaries` rows are outside Vereino's `club-tables` lists).

## PR #1504 — docs(runs): issue #1497 is a duplicate of #1421 (absence notices phase 2)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1504` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run log (docs only)`
- Duplicate-issue note; nothing sensitive.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1500 — feat(payments): course fee with one upfront payment, late joiners pro rata and the public price (#1489)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 5 findings: 0 blocker, 0 major, 0 minor, 1 nit, 4 info; 0 withheld.
- Top OWASP categories: A04, A01. Deep vectors surfaced: unbounded course term in a day-by-day session count.
- Recommended next run: `om-auto-sec-report-pr pr:1519` — the leaving-mid-course settlement builds refunds and waivers on top of this course basis.

### [Nit] A04 Insecure Design — `packages/app/src/modules/payments/lib/payments-rules.ts:288`

- **What:** a course fee needs a term end but nothing caps how far it lies from the term start, and `activities.plannedSessionCount` expands each live series day by day up to that end (`packages/core/src/recurrence.ts:344`).
- **Why:** a staff user with `payments.manage` (treasurer or club admin of their own club) can save a course with a far-future end, and every fee list read (`plannedSessionsOfCourses`), course issue and the daily issue pass then spends CPU on the shared process for each such fee.
- **Fix:** cap the course term length in `courseFeeProblem` (for example one or two years) and, as defence in depth, bound the window `plannedSessionCount` accepts.
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/services/planned-session-count.ts:43` — same pattern, different context — worth a look — any caller passing a long window pays the same loop.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/api/fees/[id]/course-charges/route.ts:13`

- The new `POST` requires `payments.manage`; the command loads the fee by the session's trusted tenant, checks the `treasurer`/`club_admin` grant through `authorizeScoped` with `PAYMENTS_WRITE_KINDS`, takes the write scope from the fee row, and holds the club's generation lock; a cross-club probe is in the isolation inventory. Covered.

### [Info] A04 Insecure Design — `packages/app/src/modules/payments/lib/payments-rules.ts:337`

- Pro rata amounts are integer grosz, `Math.round` of `price × left / inTerm`, never above the price, null with no session left; instalment sums and counts stay server-checked in `commands/fees.ts` (`courseInstalmentsProblem`). Checkout amounts keep coming from stored charges, not the client. Covered.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/lib/public-prices.ts:78`

- The public section block now shows a course fee (amount, sessions, term) from the moment it is saved until its term ends; there is no draft state, so a half-prepared course is public at once on a club that publishes prices. Data stays guest-safe (no fee or rule names, no persons); a product decision, not a leak. Reached only through the existing `club_core` public-block seam inside the slug-found scope.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/payments/commands/generate.ts:281`

- `payments.course_charges.issue` logs only the run summary (counts) and its input is a fee id, so no personal data reaches `command_payload`; undo goes through `authorizeGenerationReplay`. The migration only adds columns to existing tables (no `lib/club-tables.ts` change needed).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side grant on the new route | covered | `authorizeScoped` + `PAYMENTS_WRITE_KINDS` |
| Cross-club id answers 404 | covered | fee loaded by trusted tenant; inventory probe `foreign-id` |
| Public endpoint scope | covered | existing `payments.publicPrices` block, slug-found scope only |
| Data shown to guests | covered | amount, period, sessions, term, instalment count |
| Money rounding / floats | covered | integer grosz, half-up, capped at price |
| TOCTOU / double issue | covered | generation advisory lock + skip of live course charges |
| DI seam `activities.plannedSessionCount` | covered | caller's scope on every query |
| Resource limits | risk surfaced | unbounded course term (nit above) |
| Audit payload personal data | covered | id-only input, counts-only log |
| New tenant table | not applicable | columns only |
| Stripe amount integrity | not applicable | checkout path unchanged |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1519` — leave settlements turn the course basis into refunds and waivers, the money-moving end of this feature.
- `om-auto-sec-report-pr pr:1507` — instalments change how course charges are split and paid online.
- Audit every `plannedSessionCount` and `occurrenceDates` caller for unbounded windows — one cap would cover all of them.

## PR #1499 — feat(enrolment): public sign-up form follows the required-field rule (#1487)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1486` — the server-side checks of the same form.

### [Info] A04 Insecure Design — `packages/app/src/modules/enrolment/components/public/ApplyForm.tsx:1`

- **What:** UI-only change (required marks, error summary, focus handling) on the public sign-up form; the server still validates every field (`applicationSubmitSchema`, `checkAnswers`) and the route keeps its honeypot and per-IP and per-address limits.
- **Why:** Client-side required checks are not a security control; no server behaviour changed.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side validation independent of UI | covered | unchanged server schema and command checks |
| XSS (raw HTML in error messages) | covered | messages from i18n, no raw-HTML sinks; external links keep `rel="noopener noreferrer"` |
| Account/child enumeration through error texts | covered | submit still answers 202 for every accepted input |
| New route / rate limit | not applicable | no route change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1486` — the contributed-question answers that this form submits.
- Audit the 422 `fieldErrors` of the public submit for any field name or message that reveals whether a person exists.
- `om-auto-sec-report-pr pr:1722` — the club documents linked from the form's questions.

## PR #1498 — docs(runs): issue #1496 is a duplicate of #1420 (absence notices phase 1)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1498` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run log (docs only)`
- Duplicate-issue note; nothing sensitive.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1488 — fix(club_core): class finder polish after QA (#1482)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1470` — the finder block this polish renders.

Client-only change to the public class finder: groups without ages get their own list, chips hide when no year matches, shared age labels. Data comes from the same `finder` block (already public and publish-gated); rendering is React text and same-site `Link`s only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Output escaping | covered | React text nodes |
| Data exposure | covered | no new fields; same block as PR #1470 |
| Access control / scope | not applicable | no server change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1470` — server side of the finder block.
- `om-auto-sec-report-pr pr:1495` — tile facts from the same block.
- Audit `ApplyButton.tsx` paths for same-site only targets.

## PR #1495 — feat(club_core): age, days, lowest fee and group count on the public section tiles (#1449)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1470` — the server block these tiles read.

Client-only: section tiles derive age span, weekdays and lowest fee from the already-delivered `finder` block (`lib/public-finder.ts` `sectionTileFacts`). A fact whose source the club does not publish is empty because the block itself omits it; no new request, field or sink.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Data exposure of unpublished fees or schedules | covered | block is publish-gated server side |
| Output escaping | covered | React text, `Intl` formatting |
| Access control / scope | not applicable | no server change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1470` — confirm the publish gates on the block's source providers.
- Audit `payments.publicPrices` for fee items of non-public groups.
- `om-auto-sec-report-pr pr:1626` — another tile on the same page.

## PR #1486 — feat(enrolment): let an optional module add questions to the section sign-up form (#1471)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A08, A04, A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1722` — the first real contributor (`enrolment.questions.club_documents`) and its `accepted` hook.

### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/enrolment/lib/questions.ts:166`

- **What:** Public answers are bounded at parse time (`questionAnswersSchema`: key lengths, at most 8 answers per module and 24 modules, strings capped) and then checked against the questions re-listed server-side in the narrowed scope (`checkAnswers`: type, known choice value, 200-character text, required); answers to unlisted questions are dropped, so a client cannot store anything a contributor did not ask for.
- **Why:** Prevents mass assignment and oversized free text through the sessionless submit.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/enrolment/services/questions.ts:67`

- **What:** Contributors are discovered by DI token prefix, run only with the scope the core narrowed to (slug lookup for the form and submit, the application's scope afterwards), their output is schema-checked (`sanitizeQuestions`; a `link` must be a same-site path, never `//host` or a scheme), listing failures drop the block, and store/clear/accept failures roll the transaction back.
- **Why:** A buggy or switched-off module cannot inject arbitrary links or break isolation; the same-site path rule blocks an open redirect through a question link.
- **Fix:** None needed; keep the "a contributor makes no lookup of its own" rule in review of each new contributor.
- **Apply elsewhere:**
  - None found

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/enrolment/commands/applications.ts:286`

- **What:** The public submit command, which now carries free-text answers, keeps `replayable: false`, so the answers never reach `action_logs.command_payload`.
- **Why:** Matches the AGENTS.md rule for personal data in command input (#1664 class).
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — `packages/app/src/modules/enrolment/services/retention.ts:58`

- **What:** Anonymisation, deletion of unconfirmed applications, the season close and a person's erasure (`createDepartureContribution`) all call `clearQuestionAnswers`, failing closed; the review answers are read only after the staff detail read succeeds.
- **Why:** Stored answers do not outlive their application or leak to callers who cannot see it.
- **Fix:** None needed; each contributor's own table must still join its module's `lib/club-tables.ts` (checked in the club documents unit).
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Mass assignment / unknown keys on the public submit | covered | answers re-checked against server-listed questions |
| Size caps on sessionless input | covered | per-module and total caps, text 200 chars |
| Prototype pollution via record keys | covered | only registered module ids and listed keys are read |
| Open redirect via contributed link | covered | same-site path regex |
| Scope of module seams | covered | contributors get the narrowed scope only |
| Personal data in audit payload | covered | `replayable: false` |
| Erasure reaching new data | covered | clear on anonymise, delete, departure |
| Rate limit on form read and submit | covered | 60/min form, 10/10 min submit plus 5/h per address |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1722` — the `club_documents` contributor's `store`/`accepted` and its table's erasure and club-tables entry.
- Audit every future `enrolment.questions.<module>` registration for its own lookups outside the passed scope.
- `om-auto-sec-report-pr pr:1486 --deep-scan` — other DI-prefix discovery seams (`clubUsageCounts.<module>`, `account_links.allClubs.<module>`) for the same fail-closed contract.

## PR #1494 — docs(specs): any-discipline spec ready for implementation (#1455)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1494` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `any-discipline spec Ready`
- Status and phase stories; the Security section of #1462 applies (results are personal data of minors, not public, not ranked, escaped plain text).

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1485 — feat(people): jump list on the phone profile and no red medical status for a guardian who does not train (#1468)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — client rendering only.

Client components only (`people/components/club/ProfileJumpList.tsx`, `MedicalSection.tsx`, `ClubProfilePage.tsx`, `OwnConsentsSection.tsx`, `web_push/components/ProfilePushSection.tsx`): in-page `#` anchors and a display tone; no route, read or field added.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New server surface | not applicable | client only |
| Link injection | covered | fixed in-page anchors |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1558` — the ward card data on the same profile page.
- None further for this change.

## PR #1483 — fix(activities): coach units and pilot indicators count a session on the day it ran (#1453)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1588` — the report this fix feeds.

Correctness fix: `services/coach-units.ts` and `services/pilot-indicators.ts` filter sessions by `start_at` within the month in the club's time zone instead of the series slot date. Every query keeps the caller's scope spread (`...scope`) and the report's month is still validated (`report_month_invalid`); the time zone comes from the club's own settings. No access, data or output change beyond which sessions are counted.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope on changed queries | covered | `...scope` kept |
| Input validation of the month | covered | unchanged |
| Parameterized queries | covered | ORM filters only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1588` — the report's gates and the monthly summary.
- `om-auto-sec-report-pr pr:1454` — the same filter change in the declaration share.
- Audit the pilot indicators' cross-club use (operator register reads) for counts only.

## PR #1493 — docs(specs): course fees spec Ready for implementation, phase stories filed (#1456)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1493` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `course fees spec Ready`
- Status and phase stories; the Security section of #1463 applies.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1484 — feat(communication): one compact ward switcher row on the phone, Messages follows it (#1467)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed — layout change plus a client-side ward filter source swap.

### [Info] A01 Broken Access Control — `packages/ui/src/member/member-context.ts:93`

- Messages now takes its `wardId` from the shared member-context selection (client state) instead of its own chips. The value stays untrusted input: the server still narrows to the reader's own wards and a forged id lists nothing (`communication/services/threads.ts:256`), so moving the source changes no trust boundary.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Forged filter ids (IDOR) | covered | server-side ward check unchanged |
| XSS | covered | no raw HTML |
| New routes / tables | not applicable | none |

**Next steps — go deeper**

- **[recommended]** None for this unit; the threads list ward rule is covered by `om-auto-sec-report-pr pr:1863`.

## PR #1481 — fix(activities): one notification for a teen's own notice, hint on the disabled "back from today" (#1438)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1431` — the notification service this fix narrows.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/services/absence-notice-notify.ts:156`

- The guardians' "reported by someone else" notice is now skipped for a ward's own notice only when at least one covered session already waits for (or has) the guardian's confirmation; the guardian is then told by the confirmation request, so the oversight of a minor's own notice is kept. The query stays in the club's scope and reads ids only. The form change is a hint text and `aria-describedby`; the server still refuses ending a notice that has not started.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Guardian oversight of a minor's own notice | covered | confirmation request or by-other notice, never neither |
| Scope of the new count | covered | `...scope` on the `Attendance` count |
| Server-side rule behind the disabled button | covered | end command's range check |
| Injection / XSS in the hint | not applicable | i18n text only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1431` — the notification and retention service this fix changes.
- `om-auto-sec-report-pr pr:1424` — the access model of absence notices.
- Audit guardian-confirmation expiry (`activities:expire-guardian-confirmations`) — confirm an expired confirmation still leaves the guardian informed of a ward's own notice.

## PR #1478 — fix(facilities): show localised dates in the rental quote, billing list and owner report (#1474)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1294` — the billing list whose display this PR formats.

Client-only date formatting in four report components plus tests; no route, query, CSV generation or access rule changed. The CSV export of the billing and owner reports is untouched.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS in rendered dates | covered | `Intl` formatting into React text |
| Server surfaces | not applicable | components only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1294` — the billing list's data and CSV live there.

## PR #1476 — fix(payments): one period, date and money format on the phone payment pages (#1466)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — formatting only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side access and scope | not applicable | client pages, widgets and pure formatters in `lib/` |
| XSS in rendered values | covered | values rendered as React text, no raw HTML |

**Next steps — go deeper**

- **[recommended]** None needed for this unit; covered by the batch's course fee and charge-ledger units.

## PR #1475 — fix(activities): session titles name the group once; 44 px calendar title link (#1465)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1557` — the same member calendar cards.

Presentation fix: a pure `lib/session-title.ts` builds the title from the activity and group names, used by the coordinator calendar, the sessions widget, the attendance page and the member calendar list (`packages/ui/src/member/calendar-list.tsx`, whose title link takes the item's existing internal `href`). Names render as text; no new request or data.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS of names | covered | text nodes |
| Href from data | covered | existing internal hrefs built by the client |
| New API surface | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1557` — member card content.
- `om-auto-sec-report-pr pr:1477` — the session page.
- Audit `packages/ui/src/member/calendar-list.tsx` callers for an `href` built from user data (defence in depth).

## PR #1473 — docs(runs): phone review of the parent and coach screens (#1458)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1473` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run log (docs only)`
- Phone review log of parent and coach screens; screenshots not included, no personal data in the text.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1461 — feat(club_core): scrollable chip navigation with a Contact chip on the public pages (#1450)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1618` — public text on the same pages.

Presentation change of the public club header (`packages/ui/src/public/public-header.tsx`, `public-nav.ts`) and the frames of five modules. Every chip href is built from the club's public slug and fixed paths (`#contact` on the club page); the Contact chip shows only while the club publishes its contact block (a boolean, no contact data passed to the nav). `scrollCurrentChipIntoView` only sets `scrollLeft`. No new request, header, frame or CSP change; no data beyond what the public responses already carry.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Open redirect / href injection | covered | hrefs from slug and constants |
| Framing / CSP headers | not applicable | unchanged |
| Data exposure | covered | boolean flag only |
| XSS | covered | labels from catalogs, React text |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1618` — staff free text published on P-06.
- Audit how the public slug reaches `publicClubHref` for characters outside the slug pattern (defence in depth).
- `om-auto-sec-report-pr pr:1559` — the public switch of club events.

## PR #1459 — fix(club_core): show one age instead of "9–9" for a single-year group (#1451)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1470` — the class finder that shares the public age labels.

Display-only change: age labels on the public class cards, the sign-up form and the move-children dialog (pure label helpers with i18n plural forms). No route, data read, scope or rendering sink changed; values are numbers rendered as React text.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Output escaping of public text | covered | React text nodes only |
| Access control / tenant scope | not applicable | no route or query changed |
| Data exposure on public pages | not applicable | same fields as before |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1470` — the public class finder exposes the same group data through a new block.
- `om-auto-sec-report-pr pr:1495` — section tile facts built from the same block.
- Audit `enrolment/services/directory.ts` `applicationTargets` for the public/active filter every public caller relies on.

## PR #1470 — feat(club_core): find classes by the child's birth year on the club page (#1448)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1470 --deep-scan` — verify the `activities.publicSchedule` and `payments.publicPrices` section providers gate on the published block the same way.

### [Info] A04 Insecure Design — `packages/app/src/modules/enrolment/services/public-finder.ts:105`

- **What:** the `finder` block runs, per public section, `applicationTargets` plus the schedule, prices (and later place-id) providers on every sessionless club-page render; each `?rocznik=` chip link is a full server render.
- **Why:** per-request cost scales with the club's sections; bounded by the club's own data, `prefetch={false}` on chips and the per-IP `PUBLIC_RATE_LIMIT` that the server render shares.
- **Fix:** none needed now; a short per-club cache of the block would cap cost if traffic grows.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/services/public-sign-up.ts` — same pattern, different context — worth a look.

### [Info] A01 Broken Access Control — `packages/app/src/modules/enrolment/services/public-finder.ts:106`

- Exposure checked: groups are filtered to `isPublic && isActive`, sections to the club's public ones, schedule and fees come only through `sectionBlockOf`, which requires the club to publish that provider's block; the sign-up path appears only when the section and group accept applications. No personal data (no coach or participant names). `?rocznik=` is parsed as four digits only (`lib/public-finder.ts` `birthYearParam`) and rendered as a number.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope narrowing after the public slug lookup | covered | scope from the block context, every read scoped |
| Data exposure of unpublished blocks / groups | covered | publish gates and public/active filter |
| Query-parameter injection (`?rocznik=`) | covered | strict four-digit parse |
| Rate limiting / render amplification | covered | per-IP limit, no chip prefetch; info above |
| Personal data on a public page | covered | group, schedule, fee data only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1470 --deep-scan` — confirm the two section providers enforce their publish gate internally, not only through the caller.
- Audit `GET /api/club_core/public/{clubSlug}` response size and cost for a club with many sections and groups.
- `om-auto-sec-report-pr pr:1495` — tile facts reuse this block.

## PR #1479 — feat(activities): compact coach attendance rows and one-row sticky bar on a phone (#1464)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1424` — the attendance list's absence notice data.

Layout change of `components/club/ClubAttendancePage.tsx` only (row density, sticky bar). No request, data or permission change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New data shown | not applicable | layout only |
| New API surface | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1424` — what the attendance list shows of an absence notice.
- `om-auto-sec-report-pr pr:1477` — absent names on the session page.
- `om-auto-sec-report-pr pr:1280` — the sticky bar placement.

## PR #1477 — feat(activities): coach block first and absent children named on the session page (#1469)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1424` — the absence notice categories this block shows.

Client change: the coach block on `/club/occurrences/[id]` names the absent children with their notice category (never the note), read from the coach's existing attendance list route (`GET /api/activities/occurrences/{id}/attendance`), only when the summary counts someone absent (`useAttendanceList(id, enabled)`). `SessionAbsentNames` renders inside `CoachSessionBlock` (`components/club/CoachSessionBlock.tsx:308`), which shows only to the session's staff; the server gate of the attendance list is unchanged. Names render as text nodes; the pure helper `lib/session-absences.ts` filters roster rows with a "no" expectation.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/components/club/SessionAbsentNames.tsx`

- **What:** A health-related category (illness, injury) of a named child now sits on the session's first screen for its staff.
- **Why:** By design (REQ-AN06 already shows it in the attendance list); a phone shown around a changing room shows it too.
- **Fix:** None needed; keep the note out of this view as it is.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server gate of the data | covered | existing attendance list route |
| Refused calls from a member view | covered | block renders only for staff; read gated by `enabled` |
| Note leaking | covered | category only |
| XSS | covered | text nodes |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1424` — who may read a notice's category and note.
- Audit `GET /api/activities/occurrences/{id}/attendance` for an assistant coach of another group of the same section.
- `om-auto-sec-report-pr pr:1431` — the coordinator list of the same notices.

## PR #1472 — feat(club_core): club rules and privacy links on the public page and the sign-up form (#1457)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A03. Deep vectors surfaced: none exploitable.
- Recommended next run: `om-auto-sec-report-pr pr:1472 --deep-scan` — list every public view that renders a club-entered URL and confirm each passes the read-side check.

### [Nit] A03 Injection — `packages/app/src/modules/enrolment/components/public/ApplyForm.tsx:459`

- **What:** the public sign-up form puts the stored `privacyPolicyUrl` (and `rulesUrl`, line 1347) straight into an `href`, taken from `enrolment/services/directory.ts` settings, without the read-side `isPublicLinkUrl` filter that `clubLinks` (`club_core/lib/public-page.ts`) applies on every other public page.
- **Why:** today the only writer is `PUT /api/club_core/settings`, whose `publicLinkUrlSchema` allows only absolute http(s) URLs, so there is no live path to a script URL; it is defence in depth against a future writer (CLI, seed, import, undo of a pre-validation value) that skips the route schema.
- **Fix:** have the enrolment form read `form.club.links` (already filtered) or pass the stored values through `isPublicLinkUrl` in `enrolment/services/views.ts`.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/services/views.ts` — same pattern, same risk — returns the raw values to the public form.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/club_core/components/public/PublicFrame.tsx:105`

- New-tab footer links (rules, privacy) on every public frame carry `rel="noopener noreferrer"`; the club page builds them through `clubLinks`, which drops any non-http(s) stored value. The admin hint lists only empty link fields.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| `javascript:`/`data:` URLs in club-entered links | covered | write schema http(s) only; read filter on frames; nit on the form |
| Reverse tabnabbing | covered | `rel="noopener noreferrer"` on every new-tab link |
| Data exposure on public pages | not applicable | links only |
| Access control on the settings write | covered | unchanged route features |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1472 --deep-scan` — sweep public components for `href` built from stored club values without a read-side scheme check.
- Audit `club_core` CLI and pilot seed writers of `rulesUrl`/`privacyPolicyUrl` for use of `publicLinkUrlSchema`.
- `om-auto-sec-report-pr pr:1807` — another club-entered value (phone) rendered as a link.

## PR #1463 — docs(specs): course fees paid upfront — a course of N sessions next to monthly fees (#1456)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1463` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `course fees spec, Security section`
- Design reviewed: new feature `payments.course_leaves.manage`, settlements need the treasurer or `club_admin` grant, never refund more than paid (422), confirm is idempotent by status and version, `decision_reason` encrypted, public price read unchanged. Sound; implement the refund bound inside the command transaction under a row lock so two parallel settlements cannot together exceed the payment.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1460 — feat(club_core): one sign-up button on the public club page, pinned on the phone (#1447)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1470` — the second new provider on the same sessionless club page.

### [Info] A04 Insecure Design — `packages/app/src/modules/enrolment/services/public-sign-up.ts:29`

- **What:** the new `enrolment.publicSignUp` seam runs one `applicationTargets` read per accepting public section on every sessionless club-page request.
- **Why:** request cost grows with the club's section count; it is bounded by the club's own data and the route's per-IP `PUBLIC_RATE_LIMIT` (shared with the server render through `loadPublicRoute`), so no realistic amplification.
- **Fix:** none needed now; if pages get slow, cache the club page block per club for a short time.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/services/public-finder.ts` — same pattern, different context — worth a look (also per-section reads, see PR #1470).

Checked and fine: `club_core` passes only the club's public sections with `acceptsApplications` (`services/public-site.ts:622`), the provider reads inside the tenant/organization the slug lookup found, returns only section slugs and paths (no personal data), and `signUpTarget` (`lib/public-page.ts`) accepts only a same-site path (`/` but not `//`), so a provider answer cannot become an off-site link. A provider failure is logged and shows no button (fail closed).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope narrowing after the public slug lookup | covered | context scope from `clubCorePublicSite` |
| Data exposure (unpublished sections/groups) | covered | only public sections passed; offered groups only |
| Open redirect via provider path | covered | `signUpTarget` refuses absolute and protocol-relative paths |
| Rate limiting of the sessionless route | covered | `PUBLIC_RATE_LIMIT` on the route and server render |
| Fail-closed on provider error | covered | logged, no action shown |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1470` — the class finder block exposes schedules and fees through the same seam.
- Audit the `PUBLIC_RATE_LIMIT` keying behind the edge proxy (client IP source) for all `club_core` public routes.
- `om-auto-sec-report-pr pr:1495` — tile facts derived from the finder block.

## PR #1480 — docs(runs): re-check #1437 — spec already merged (#1439)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1480` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run log (docs only)`
- Re-check log; nothing sensitive.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1462 — docs(specs): Vereino for any discipline — templates, own categories and levels, competitions, daily camps (#1455)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1462` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `any-discipline spec, Security section`
- Design reviewed: member reads limited to the person and wards, results are plain text rendered escaped with length limits, a coach cannot write results for people outside the roster, daily rules capped at 31 sessions. Results of minors are personal data; they are covered by export, departure and club deletion.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1454 — fix(activities): declaration share counts a session on the day it ran (#1423)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1617` — the declaration link page.

Correctness fix in `services/declaration-share.ts`: the period filter moves from the series slot date to `start_at` in the club's time zone. The query keeps its scope and every other filter; the change decides only which sessions of the same club fall in the period, not who may read them.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope on the changed query | covered | unchanged |
| Widening of readable sessions | covered | same club, same period semantics |
| New API surface | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1617` — the sessionless link that uses these sessions.
- `om-auto-sec-report-pr pr:1483` — the same filter fix in reports.
- Audit the declaration share route's gate for a coach of another group.

## PR #1431 — feat(activities): absence notices phase 2 — coordinator list, notifications, reminders, retention, All clubs (#1421)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 5 findings: 0 blocker, 0 major, 0 minor, 1 nit, 4 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: payload scope fallback in two subscribers (defence in depth); retention does not reach the pre-#1667 audit copies (see PR #1424, #1664).
- Recommended next run: `om-auto-sec-report-pr pr:1667` — the 30-day retention promise of the note only holds once the old audit rows are scrubbed.

### [Nit] A01 Broken Access Control — `packages/app/src/modules/activities/subscribers/notify-absence-notice-created.ts:30`

- **What:** the subscriber takes `tenantId`/`organizationId` from the subscriber context but falls back to the event payload when the context carries none (same in `notify-absence-notice-updated.ts:30`).
- **Why:** AGENTS.md says never trust payload scope; the events are emitted only post-commit by the module's own commands with ids from a scoped row, so this is not reachable by a user today, but a future emitter without context would steer the read and notification into the payload's club.
- **Fix:** fail closed (return) when the context has no scope, or require context and payload to agree.
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/subscribers/notify-absence-notice-updated.ts:30` — same pattern, different context — worth a look.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/services/absence-notices-daily.ts:99`

- Retention clears category, note and withdrawal reason 30 days after a notice ends, scoped to one club, idempotent (`category_cleared_at`). It cannot reach the redo-input copies in `action_logs` written before #1667 (finding in the PR #1424 fragment; clean-up tracked on #1664).

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/absence-notices.ts:369`

- The coordinator's group list (`groupId`) checks a coach/coordinator/club_admin grant on the group on the server and filters to the group's current participants; categories are visible (injury first), never the note; another club's group answers 404. The `family=true` filter only narrows the administrator's view.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/services/absence-notice-notify.ts:156`

- Notification content is minimal: the coach's notice and its push copy (`web_push/lib/push-copy.ts:40`) carry the first name and the session time only (no surname, category or note, no e-mail); the guardians' notice names the reporter and start date; recipients exclude the actor. The return check (`absence-notices-daily.ts:32`) goes to the original reporter even when that reporter is a coach who no longer runs the person's group; it names only the first name and date, and the linked notice re-checks access, so nothing more leaks.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/activities/widgets/injection/club-group-absences/widget.client.tsx:17`

- Both new `/club` widgets run `POST /api/auth/feature-check` (`activities.coach`, `activities.attendance.declare`) before their first read, and the group read resolves a 403 to nothing (`nullWhenForbidden` rule). The All clubs contributor (`services/all-clubs-contribution.ts`) computes each club's part with that club's own scope contract. The new daily club job runs as `system_job` in one club's scope; its CLI twin is shell-only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Group list limited to the group's staff | covered | `assertInScope(STAFF_KINDS, group)` |
| Health data in notifications / push | covered | first name and time only; no category, no note |
| Notification recipients | covered | session leaders, active guardians; actor excluded |
| Retention of free text | covered (row) / risk surfaced (audit copy) | see PR #1424, #1664 |
| Subscriber / worker scope | risk surfaced (nit) | payload fallback in two subscribers |
| Daily job scope and idempotency | covered | `system_job`, one club, `last_reminded_at` / `category_cleared_at` |
| Widgets making refused calls | covered | feature-check first |
| All clubs cross-club aggregation | covered | per-club scope contract |
| New club job key in the sweep tests | not applicable (process) | `lib/club-jobs.ts` entry added |
| SSRF / uploads / redirects | not applicable | none in the unit |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1667` — confirm the audit clean-up decided on #1664 reaches absence notice rows, so retention holds end to end.
- Audit every `activities` subscriber for the `ctx.tenantId ?? payload.tenantId` fallback — one sweep and one rule instead of per-file fixes.
- `om-auto-sec-report-pr pr:1424` — the phase 1 access model this phase builds on.

## PR #1443 — fix(facilities): name the clashing slot in the reader's locale (#1352)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1295` — the conflict labels come from the season series checks there.

Client-only: the clash detail of a rental conflict is formatted in the reader's locale. The conflict labels the server already returns are unchanged and are rendered as React text.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS in conflict labels | covered | React text |
| Server surfaces | not applicable | components only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1295` — where the conflict labels (which can name another renter) are produced.

## PR #1430 — docs(runs): re-check #1359 — spec already merged (#1373)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1430` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `run log (docs only)`
- Re-check log; nothing sensitive.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1442 — docs(privacy): name the absence categories injury and illness as health data (#1441)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: Out of scope (not OWASP). Deep vectors surfaced: none.
- Recommended next run: audit the absence-notice reads against the new DPIA claims (see next steps).

### [Info] Out of scope (not OWASP) — `docs/compliance/dpia.md:86`

- Compliance docs now classify the absence categories "injury"/"illness" as art. 9 health data (new ROPA activity A23, DPIA risk D-18, measure DP-7); the legal basis is still open (Q-AN05). This sets a design expectation that the absence category and note are visible only to the covered coach, section coordinator and club administrator, with logged reads and 30-day deletion — worth verifying in code.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Personal/health data handling claims | inconclusive (next step) | docs only; code check below |
| Secrets or personal data in docs | covered | none |

**Next steps — go deeper**

- **[recommended]** Audit the absence-notice reads (category and note visibility, read logging, 30-day erasure) against the new DPIA D-18 claims.
- Audit audit-log `command_payload` of absence-notice commands for the note text (`replayable: false` rule, cf. #1664).
- Track Q-AN05 (legal basis) before real club data.

## PR #1427 — test(qa): restore dark scans of the club-host integration tests (#1395)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — test-only: re-enables dark-scheme accessibility scans.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Weakened security assertion | covered | no refusal, isolation or leak assertion relaxed |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1413 — fix(dev): preload the CLI module hooks into the mercato processes yarn dev spawns (#1412)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — local dev runner only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dynamic code loading | covered | same repository hooks as PR #1383 |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1394 — fix(auth): password reset reaches only the requested club's account (#1384)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Top OWASP categories: A07, A01. Deep vectors surfaced: response-time account-existence oracle (pre-existing platform shape, widened by the per-club fan-out).
- Recommended next run: `om-auto-sec-report-pr pr:1394 --deep-scan` — compare every sessionless e-mail-sending route (reset, invitation, link request) for the same response-time shape.

The override keeps the platform's two rate limits, the #738 per-address limit (normalised e-mail, hashed key), schema validation, the `APP_URL`-only link origin (`toSecurityEmailUrl` throws in production without `APP_URL` and refuses foreign request origins) and the uniform `{ ok: true }`. The tenant hint (host club, form `tenantId`, `om_login_tenant` cookie) only selects which of the address's own accounts receives a mail; every mail goes to the account's stored address, and every token row is hashed, 60 minutes, tied to the user row.

### [Nit] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/services/password-reset.ts:160`

- **What:** The route awaits the token write, the club-name read, the e-mail send and the notification for every matching account before it answers, so the response time grows with the number of accounts the address holds (zero accounts answers fastest).
- **Why:** The uniform `{ ok: true }` body hides account existence, but a timing comparison can still tell "no account" from "one or more accounts" (and roughly how many clubs), within the per-address limit of 3 per hour.
- **Fix:** Queue the per-account work post-response (event or job) or pad the answer to a constant floor, as the platform route should upstream too.
- **Apply elsewhere:**
  - `packages/app/src/app/api/auth/reset/route.ts:105` — same pattern, same risk — the caller awaits the whole fan-out.
  - None found beyond the reset path in this unit's area.

### [Info] A01 Broken Access Control — `packages/app/src/app/api/auth/reset/route.ts:59`

- The host club comes from the approved D-024 slug lookup `clubCorePublicSite.clubForHost` and only its `tenantId` is used, as a hint; no further cross-tenant read. Covered.

### [Info] A01 Broken Access Control — `packages/app/src/app/(frontend)/reset/page.tsx:24`

- `/reset` on a club address redirects to `APP_URL/reset?tenant=<uuid>`: the redirect target is built from `APP_URL` and a UUID-validated value (no open redirect), but the club's tenant id now appears in a public URL. Tenant ids are not secrets (scope is always taken from the session), so this is informational only.

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/components/ResetTenantHint.tsx:15`

- Any `?tenant=<uuid>` link plants the 14-day `om_login_tenant` cookie and `localStorage` key, exactly as the platform sign-in page already does with its own `?tenant=`. A crafted link can therefore preselect a club on the sign-in page of a person with accounts in several clubs; it never authenticates anything and the reset e-mail still goes only to the account's own address.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Public endpoint derives scope from URL/query, not a signed token | covered | tenant hint only routes mail to the account's own address; never authorization |
| Account enumeration through the answer body | covered | uniform `{ ok: true }`, 422 only on malformed e-mail |
| Account enumeration through timing | risk surfaced | `packages/app/src/modules/foundation/services/password-reset.ts:160` (nit) |
| Rate limiting identifier tuple | covered | platform per-IP and per-IP+address limits plus per-address hourly limit (#738) |
| Host header builds the e-mail link | covered | `toSecurityEmailUrl` uses `APP_URL`, asserts the request origin |
| Open redirect | covered | `clubResetRedirect` builds from `APP_URL` and a UUID |
| Token storage and lifetime | covered | `hashAuthToken`, 60-minute expiry, per user row |
| Approved system-scope lookup narrows at once | covered | `clubForHost` → `tenantId` only |
| Mail fan-out amplification | covered | bounded by the per-address limit; one mail per own account |
| Logging of personal data | covered | logs carry error objects only, no e-mail address |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1394 --deep-scan` — compare every sessionless e-mail-sending route for the same response-time account-existence shape.
- Audit the platform reset-confirm path (`/reset/<token>` and its API) for how a used or superseded token is refused across tenants — this unit relies on it unchanged.
- Audit `om_login_tenant` consumers (sign-in, reset, social sign-in) for any place the hint is treated as more than a preselection.

## PR #1379 — feat(web_push): shell command web_push status for one club (#1367)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit.

### [Info] A01 Broken Access Control — `packages/app/src/modules/web_push/services/status.ts:26`

- Shell-only operator command; the scope is both `--tenant` and `--org` (UUID-validated, nothing else accepted on the line, `lib/status.ts:30`), every count is filtered by that pair, the raw delivery query is parameterized, and only counts leave (no endpoint, key, user id or payload). It needs and uses no system-scope read.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope on every read | covered | tenant + organization on every count |
| SQL injection in raw query | covered | bound parameters |
| Personal data / secrets in output | covered | counts only |
| Request reachability | not applicable | shell CLI only |

**Next steps — go deeper**

- **[recommended]** None specific; include `web_push` CLI commands in any future audit of operator shell access on the VPS.
- Audit the cleanup job that the `unconfirmed` count reports on (60-day rule) for scope narrowing per club.
- No further run of this skill needed for this unit.

## PR #1371 — fix(facilities): billing list links a season series only for staff who can open it (#1350)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1327` — the server-side scope behind the series page.

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/components/BillingListReport.tsx:143`

- UI-only change: the series heading is a link only after `POST /api/auth/feature-check` confirms `facilities.rentals.manage`; access was already enforced server-side by the series page and API, so this removes a 403 path, not a hole. No API, ACL or migration change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature gate in UI and API | covered | API guard unchanged; UI mirrors it |
| 403 reaching the platform toast | covered | feature-check, no refused read |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1327` — the server-side place scope of the series routes.

## PR #1363 — docs(brief): answer Q05 with the owner's stop criterion (D-061)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1363` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `brief, D-061 stop criterion`
- Product decision (9 files, brief and research notes); no security-relevant design.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1341 — docs(specs): stall prevention ST-AC-02 met, Phase 2 steps 2.1–2.2 done (#711)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1341` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `stall prevention progress`
- Criteria ticked and phase steps recorded; docs only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1339 — test(activities): scope TEST-SZ04's series create form locators to main (#1338)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — test-only: narrows locators to `main`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Weakened security assertion | covered | no refusal, isolation or leak assertion relaxed |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1332 — fix(facilities): 44 px touch target for the rules consent of the public request dialog (#1325)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1294` — the public request form gained billing fields there.

CSS-only change to the rules-consent checkbox of the public rental request dialog, plus a test. The consent is still sent and checked on the server as before.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Consent enforced on the server | covered | unchanged request validation |
| Server surfaces | not applicable | styling only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1294` — the public request form's new billing fields and their retention.

## PR #1440 — fix(foundation): sync declared encryption maps into existing clubs on deploy (#1433)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A02. Deep vectors surfaced: none (closes a plaintext-at-rest gap).
- Recommended next run: `om-auto-sec-report-pr pr:1527`, the follow-up that changed which rows the deploy sync reads and re-encrypts.

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/foundation/lib/encryption-map-sync.ts:82`

- This is a positive change: new declared maps and fields now reach existing tenants before the new release takes traffic (`scripts/vereino-predeploy.sh`, `set -e`). Before it, columns added by a later module version were written in plain text in every existing club. One gap remains by design: a tenant with no active map of its own (encryption off when it was created) gets no map and keeps writing plain text. `sync-maps` reports nothing for it, so check that `foundation encryption-keys verify`/`status` flags such tenants.

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/foundation/services/encryption-map-sync.ts:153`

- Values in an added field that are not text (for example a jsonb column) are counted as `rowsUnsupported` and left in plain text until an operator runs the platform's `entities rotate-encryption-key --tenant`. They are reported in the pre-deploy output but do not fail the deploy. Consider failing or alerting when `rowsUnsupported` is non-zero.

### [Info] A01 Broken Access Control — `packages/app/src/modules/foundation/data/queries.ts:734`

- The raw SQL takes table and column identifiers from ORM metadata only, quotes them, binds the tenant id, and narrows every update to `tenant_id` with an optimistic `is not distinct from` check. Each tenant runs in its own transaction, so a failed tenant rolls back its added maps. The tenants come from the approved shell-only DD-K11 listing. Output carries tenant labels, entity ids and counts only, never values or keys.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Plaintext window between map declaration and use | covered | sync runs in pre-deploy before the new slot starts |
| SQL injection via dynamic identifiers | covered | metadata-only identifiers, quoted |
| Cross-tenant read/write | covered | every statement binds `tenant_id`; listing approved, shell only |
| Lost update / TOCTOU on re-encryption | covered | conditional update, incomplete tenant rolls back |
| Secrets in logs | covered | counts and ids only |
| Key handling | covered | platform `tenantEncryptionService`; missing key = `not_encrypted`, fails the tenant |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1527`: check the narrowed plain-value SQL filter.
- Audit `foundation encryption-keys verify` for tenants that have no active map (encryption silently off).
- Audit the club restore path (`club_core/services/club-offboarding.ts`) for rows inserted before the `encryption_maps` table is restored.

## PR #1439 — docs(decisions): D-064 skill assessment (Enterprise), brief row D64 and N01 (#1437)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1439` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `decision D-064 skill assessment (Enterprise)`
- Decision and brief rows; skill assessments of children are personal data and must be specified with the same non-ranking, guardian-only visibility rules as D-068. No design yet.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1323 — fix(platform): bootstrap every page before it reaches the DI container (#1314)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none.
- Recommended next run: audit the page middleware (`club_core.access-restriction`) to confirm that it fails closed when DI registration is missing.

### [Info] A05 Security Misconfiguration — `packages/app/src/app/(frontend)/[...slug]/page.tsx:84`

- `ensureServerBootstrap()` now runs unconditionally in the frontend catch-all, `generateMetadata`, both layouts and the `/backend` index page. Before this fix, a cold first request to a sessionless token page (`/club/i/<token>`, `/p/<slug>`) failed with a 500 (fail closed). The layouts silently skipped club reads, and the staff idle timer was missing on that request, which was a small session-hardening gap. Positive change. No guard now depends on request order.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Guard registered only on some entry points (fail-open on cold start) | covered | bootstrap is idempotent and unconditional |
| Error detail leak on 500 | covered | platform error page |

**Next steps — go deeper**

- **[recommended]** Audit `resolvePageMiddlewareRedirect` entries (access-restriction, session policy) for behaviour when a DI service is unresolvable: they should deny, not allow.
- Audit `src/app/**/route.ts` handlers outside the catch-all for a missing `@/bootstrap-api` call.

## PR #1322 — fix(i18n): decline club names with "w klubie" and fix lift status gender (#1315)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — Polish catalogue text only.

Catalogue strings only (`account_links`, `foundation`, `lifts` `i18n/pl.json`) and a run log; placeholders unchanged, no code.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Template / placeholder injection | covered | same `{club}` placeholders, rendered as text |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1232` — the account-linked e-mail whose catalogue text changed here.
- None further for this change.

## PR #1321 — fix(account_links): keep "All clubs" agenda titles whole at 375 px (#1312)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1291` — the "All clubs" reads' server side.

Layout-only change in `AllClubsPage.tsx`; titles still render as React text (escaped); no data flow or authorization change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Access control / data flow | not applicable | layout only |
| XSS via markup change | covered | text nodes only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1291` — "All clubs" per-club read refusal.

## PR #1320 — fix(facilities): show rental dates with weekday and amounts with currency (#1310)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1294` — the billing fields these rental responses carry were added there.

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/api/rental-facts.ts:44`

- Covered: the only server changes add the club currency to the rental list, the series quote and the series detail. It is read through `clubRequestSettings` in the caller's trusted scope after the existing feature and place checks. The billing-detail blanking and the scope filters are unchanged. The rest is display formatting (`lib/display-format.ts`) rendered as React text, with no raw-HTML sink.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant and organization from the session | covered | currency read in the trusted scope |
| Response schema leaks | covered | only `currency` added (ISO 4217 code) |
| XSS in formatted dates/amounts | covered | `Intl` formatting into React text |
| New routes / methods | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1294` — the rental responses this PR touches carry the billing details. Their blanking for the facility attendant is the access rule to keep watching.

## PR #1317 — fix(foundation): keep account-locked and new-device notices off e-mail (#1307)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A09. Deep vectors surfaced: none.
- Recommended next run: Audit Vereino's own account-change notices (see next steps).

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/foundation/lib/platform-notification-channels.ts:21`

- `auth.account.locked` and `auth.login.new_device` (non-opt-out security alerts) are pre-emptively kept off e-mail. No installed code creates them yet, so nothing is silenced today; but a platform upgrade that starts sending them would deliver these alerts in-app only, which an attacker who already holds the session can dismiss. The lesson `platform-notification-types-email-members` records the rule that a member-facing channel must come first; keep it on the upgrade checklist.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Silenced security alerts | risk surfaced (info) | latent; no producer today |
| Scope / data | not applicable | registry filter only |

**Next steps — go deeper**

- **[recommended]** Add the two alert types to the platform-upgrade checklist so a release that starts producing them gets a Vereino e-mail channel before go-live.
- Audit Vereino's own new-device and lockout handling (#1055 second-factor caps) for an out-of-band notice to the account owner.
- No further run of this skill needed for this unit.

## PR #1301 — fix(web_push): name the app's settings in the denied text inside the Android app (#1300)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed for this unit.

### [Info] A01 Broken Access Control — `packages/ui/src/member/store-app.ts:9`

- New client context `MemberStoreAppContext` (the Trusted Web Activity flag) only picks a different i18n key for the denied-notifications text. It is documented and used as presentation only, never access; no server path reads it. No new route, data or scope.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Client flag used for authorization | covered | text choice only |
| XSS through new text | covered | catalog keys rendered as text |
| New routes / data | not applicable | none |

**Next steps — go deeper**

- **[recommended]** Keep `useInStoreApp` out of any feature or access decision; a grep in future reviews is enough.
- Audit the TWA detection in `club_core/components/WebAppClient.tsx` for any server trust of the client-sent flag.
- No further run of this skill needed for this unit.

## PR #1432 — docs(decisions): D-063 source-available core and private operator tools
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1432` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `D-063 source-available core, private operator tools`
- Licensing and repo-split decision. Security-relevant: the public core must not carry operator secrets or private tool names beyond ids; the decision states the private package holds the real modules. No secret in the text.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1299 — feat(ops): show the date of the Android club origins list at release (#1296)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — adds the list's date and age to the run summary; the origins themselves still never reach a log (`scripts/android-origins.mjs` prints counts, date and age only).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets in logs | covered | no origin value printed |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1425 — ci(merge-train): age old PRs ahead of priority-medium (#1422)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A04 Insecure Design — `scripts/merge-train-plan.mjs:117`

- **What:** Aging only reorders the queue (`MERGE_TRAIN_AGING_HOURS`, bounded 1 h–30 days); fork PRs are still excluded, the required checks and `merge-train/verified` still gate every merge, and the env value is parsed with bounds.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Untrusted PR reaching the train | covered | forks excluded |
| Config input validation | covered | bounded hours |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1424 — feat(activities): report an absence notice and see it in attendance — phase 1 (#1420)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 1 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A09, A01. Deep vectors surfaced: personal free text in the audit log's redo input (fixed for new rows by #1667; old rows remain, #1664).
- Recommended next run: `om-auto-sec-report-pr pr:1667` — confirm the redo-input fix covers every absence notice command and decide the clean-up of rows written 2026-12-11..16.

### [Minor] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/commands/absence-notices.ts:427`

- **What:** as merged, `noticeLog` (create, update, end, withdraw) returned no `replayable: false`, so the command bus stored the raw input, including the free-text note and withdrawal reason that may hold health data, in `action_logs.command_payload.__redoInput`.
- **Why:** the note is encrypted on the notice row and cleared 30 days after the notice ends (phase 2) or deleted on departure, but the audit copy written between the merge (2026-12-11) and #1667 (2026-12-16) outlives both; on `main` new rows are clean (`replayable: false` at line 442).
- **Fix:** already fixed for new rows by #1667; the scrub of the existing rows is the open owner decision on #1664 — include `activities.absence_notice.*` rows in it.
- **Apply elsewhere:**
  - None found beyond the modules #1667 already swept (cover requests in #1591 were checked separately in this batch).

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/absence-notices.ts:364`

- Access model checked and covered: every route (`GET/POST /absence-notices`, `GET/PUT /{id}`, `POST /{id}/end`, `POST /{id}/withdraw`, `GET /preview`) declares `requireAuth` + `activities.attendance.declare` per method; scope comes from `trustedScopeOf`; person, group, session and notice ids are loaded in the session's tenant and organization first, so another club's id answers 404 (D-034); the grant check (`noticeAccess` → `assertInScope` with self, guardian, coach, coordinator, club_admin) runs on the server for list, read, preview and every write, and staff writes also need `activities.coach` (`assertStaffMayDeclare`). A ward's own notice follows the club's declaration policy per session. Data-minimisation note: with `personId` a coach of any current group of the person lists all of that person's notices (categories, no note), including ones from before the coach's group; by spec design.

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/activities/encryption.ts:16`

- The note and the withdrawal reason are encrypted at rest (`absenceNoticeNote`, `absenceNoticeCloseReason`); list views and the coach's attendance rows expose only `hasNote` and the category; a staff read of the note is written to `activities_contact_access_log` before the text is returned (`auditedRead`), and refused when there is nothing to log against.

### [Info] A04 Insecure Design — `packages/app/src/modules/activities/commands/absence-notices.ts:475`

- Abuse limits present: at most 20 notices per person per day (429), range at most 180 days, no backdating of a started session; `activities_absence_notices` joined `lib/club-tables.ts`; the departure contributor deletes the person's notices and unlinks the attendance rows (`services/departure-contribution.ts:316`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant/org scope on every read and write | covered | `trustedScopeOf` + scoped `findOne`/`find` throughout `services/absence-notices.ts` |
| Cross-club id answers 404 | covered | person/notice/session loaded in scope before the grant check |
| IDOR on read/update/end/withdraw | covered | `noticeAccess` / `authorizeNotice` per notice's person |
| Guardian only for own ward, teen for self | covered | grant kinds `guardian` / `self` via scope contract |
| Optimistic lock on writes | covered | `expectedUpdatedAt` on update/end/withdraw |
| Health free text encrypted at rest | covered | `encryption.ts:16-17` |
| Personal data in audit `command_payload` | risk surfaced | fixed for new rows by #1667; old rows #1664 |
| New `tenant_id` table in `lib/club-tables.ts` | covered | `activities_absence_notices` |
| Erasure reaching the new table | covered | departure contributor deletes notices |
| Rate limit on writes | covered | 20 per person per day |
| Subscribers' scope | covered | events carry ids; scope from the emitter context |
| Cache headers on reads with health data | covered | `private, no-store` on list and read |
| SSRF / uploads / redirects | not applicable | none in the unit |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1667` — verify the redo-input sweep covers all absence notice commands and that the planned clean-up reaches rows written 2026-12-11..16.
- Audit `activities_contact_access_log` consumers — confirm the note-read log is visible to the person/guardian or the club as the spec promises, and is itself covered by departure.
- `om-auto-sec-report-pr pr:1431` — phase 2 adds notifications and retention on the same data.

## PR #1419 — docs(specs): operator CRM spec, D-062 and brief update (#1418)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1419` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `operator CRM spec, Security section`
- Design reviewed: two independent barriers (route guard by path prefix and a deny list of upstream `customers.*` features), operator tenant only, TEST-CR01 on two clubs, a unit test that fails when an upstream page is outside a guarded prefix, encrypted columns under the operator tenant key, erasure by `resource_kind` and id (never a search of encrypted columns), unset operator scope fails closed, CRM kept on production only so a staging copy carries no contacts. Controller role and art. 14 duties are on the lawyer list (Q-CR12). Sound.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1416 — feat(people): let an optional module take part in a person's departure (#1410)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1702` — the optional module that first registers an extra departure contributor.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/departure.ts:170`

- Extra departure contributors run after the listed ones, sorted by module id, with the same scope and transaction the command passes to the listed ones (`commands/departures.ts:234`, `:342`, `:562`); tokens whose suffix is no module id are ignored. Contributors are trusted in-process module code; erasure completeness for a new module's tables now depends on that module registering `people.departure.<module>`, which the departure spec already states.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope passed to contributors | covered | same trusted scope as listed contributors |
| DI token spoofing | covered | module-id regex in `lib/departure-contributors.ts:11` |
| Erasure reaching new tables | covered | by contract; per-module duty |
| Untrusted input | not applicable | no new route or payload |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1702` — check the first extra contributor's erasure and scope.
- Audit that every module with a `tenant_id` table holding personal data registers a departure contributor or states why not.

## PR #1415 — feat(people): let an optional module add its data to a person's data export (#1409)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A02. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1702` — the Enterprise seams that register the first extra contributors.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/data-export.ts:376`

- Every extra contributor gets the subject built from the person row (tenant, organization, person, user), never from a request; contributors are in-process module code registered from an enabled module's `di.ts`, so the seam adds no untrusted input. The contract comment requires each contributor to filter by the subject's scope; that duty stays with each contributor's own review.

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/people/lib/data-export.ts:153`

- Extra parts are relabelled with the contributing module's id (`partOfModule`), so a module cannot write a section in another module's name, and the whole document still passes `withoutSecrets` (token, hash and dispatch-parameter keys dropped at any depth).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope from trusted source | covered | subject from the person row |
| DI token spoofing | covered | module-id regex, own-module labelling |
| Secrets in export | covered | `withoutSecrets` safety net |
| Contributor failure handling | covered | a throwing contributor aborts the export (fail closed) |
| Untrusted input | not applicable | no new route or payload |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1702` — review the first extra contributors that use this seam.
- Audit every registered `people.dataExport.*` contributor for a scope filter on each query.

## PR #1404 — feat(club_core): full clickable public addresses with copy and share (#1403)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A05, A01. Deep vectors surfaced: none (one reflected-origin fallback noted as info).
- Recommended next run: `om-auto-sec-report-pr pr:1404 --deep-scan` — confirm every caller of the new address builder passes a server-side origin.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/activities/api/club-events/[id]/route.ts:151`

- **What:** the admin club-event read builds `publicUrl` with the request's own origin as the last fallback, used only when neither `VEREINO_CLUB_DOMAIN` nor `APP_URL` is set.
- **Why:** on such an instance the shown and copied address follows the `Host` the request arrived with; the answer goes only to the signed-in staff caller and is not stored, so there is no cross-user effect.
- **Fix:** keep `APP_URL` required in production profiles (it is in `.env.example`); optionally drop the request-origin fallback on server routes.
- **Apply elsewhere:**
  - None found (the `open_events` caller in `services/views.ts` passes no fallback origin).

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/api/settings/route.ts:97`

- The settings read now returns `addressBase` (`VEREINO_CLUB_DOMAIN` and `APP_URL`) to the admin panel; both are public facts of the instance already visible in every club link, so no exposure. `ShareableAddress` opens links with `rel="noopener noreferrer"`; the slug in `clubPageAddress` is URL-encoded and the origin comes from the server environment.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Host-header reflection building URLs | covered | fallback only without `APP_URL`; info above |
| Open redirect / href injection | covered | addresses built from env + encoded slug |
| Reverse tabnabbing on new-tab links | covered | `rel="noopener noreferrer"` in `packages/ui/src/admin/shareable-address.tsx` |
| Tenant scope of new reads | covered | admin routes keep their session scope |
| Clipboard / Web Share API misuse | covered | only the built URL is copied or shared |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1404 --deep-scan` — sweep every `clubPathAddress`/`clubPageAddress` caller for a request-derived origin.
- Audit production env checks for `APP_URL` being mandatory at boot — removes the only fallback to a request-derived origin.
- `om-auto-sec-report-pr pr:1382` — the related club-address change for invitation links (batch A sibling).

## PR #1399 — feat(pilot_register): daily usage counts, staging pilots and the operator usage list (#1396)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01 (info only). Deep vectors surfaced: none.
- Recommended next run: audit the Enterprise `usage_statistics` module — the usage list route of this PR moved there in #1753.

### [Info] A01 Broken Access Control — `packages/app/src/modules/pilot_register/api/pilots/[id]/staging-pilot/route.ts:9`

- **What:** The new staging-pilot route declares `requireAuth` + `pilot_register.manage`, refuses any session outside the operator tenant (`api/shared.ts` `operatorContext`, 403 `operator_only`), validates the id as a UUID, and the command re-checks the operator session and refuses on production (`commands/pilots.ts:833`).
- **Why:** Club sessions and a platform superadmin of another tenant cannot mark rows.
- **Fix:** None needed.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/usage-contributor.ts:37`

- **What:** The `clubUsageCounts.<module>` contributors (people, activities, payments, communication, groups' directory) count in the club scope passed by the club's own daily job, with parameterized SQL, and return integers only; `activeAccountSignIns` (`foundation/services/accounts.ts:407`) filters users by the club's tenant and organization.
- **Why:** No id, name or date leaves a club; no cross-club read.
- **Fix:** None needed.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/pilot_register/commands/pilots.ts:827`

- **What:** The staging-pilot mark is audited with the operator's reason in the operator tenant; the new usage table joined `lib/club-tables.ts`; the operator usage list route and page were removed again in #1753.
- **Why:** The operator change is traceable; the free-text reason is about a club, not a person.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Operator-only sessions | covered | `operatorContext` + command `operatorSession` |
| ACL metadata per method | covered | POST declares features |
| Cross-club reads in contributors | covered | club scope only, integers out |
| SQL injection | covered | `em.execute` with bound parameters |
| New tenant table in club-tables | covered | `pilot_register_usage_days` |
| Personal data in audit payload | covered | reason about a club, ids only |
| Production guard on staging mark | covered | `isProductionInstance` refusal |

**Next steps — go deeper**

- **[recommended]** Audit the Enterprise `usage_statistics` routes and daily usage step — the code that replaced this PR's usage list is outside this repository.
- `om-auto-sec-report-pr pr:1631` — a staging pilot club listed for the nightly refresh would receive fictional data.
- Audit `isProductionInstance` and `registerMayAct` inputs for a staging copy of production data.

## PR #1426 — fix(ci): restore Ubuntu apt sources before playwright install --with-deps (#1414)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `scripts/ci-apt-sources.sh:53`

- **What:** The restored sources use `http://` mirrors, which is normal for apt because packages are verified against the Ubuntu archive keyring (`Signed-By`, or the default trusted keyrings when the file is absent); the script runs only on GitHub-hosted runners (passwordless sudo) and changes nothing on a healthy image.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Package integrity on CI runners | covered | apt signature verification |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1407 — ci: scoped integration tests on PRs, full suite on every push (#1405)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A04 Insecure Design — `scripts/ci-scope.mjs:47`

- **What:** A PR now runs only its modules' tests, but the smoke set always includes the cross-club isolation probe (`ISSUE-628`) and the sign-in tests, shared code/migrations/ACL/setup changes force the full suite, and nothing merges before the batch on top of `main` passes the full suite (`merge-train/verified`); a single-PR train mode also runs the full suite.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Security regression tests skipped | covered | isolation probe in every scoped run; full suite before merge |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1411 — ci: run image-smoke, vps-smoke, enterprise-overlay and perf on PRs only when their files change (#1408)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A05 Security Misconfiguration — `scripts/ci-heavy-jobs.mjs:52`

- **What:** `image-smoke` holds the production security-header and `no-store` checks (`scripts/smoke.mjs`); on a PR it now runs only when image-related paths change (including `packages/app/next.config.ts`), so a header change made elsewhere (for example in a page middleware) is first checked on the batch push, which runs every heavy job before merge.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Security-header regression detection | covered | always on push/batch; on PRs by path |

**Next steps — go deeper**

- **[recommended]** Add the middleware/proxy files that set response headers to `image_smoke`'s path list.

## PR #1393 — feat(foundation): light theme by default everywhere (#1392)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none.
- Recommended next run: none needed — inline script reviewed below.

### [Info] A05 Security Misconfiguration — `packages/core/src/theme-default.ts:15`

- **What:** The root layout's inline theme script is replaced by a Vereino one that still carries the CSP `nonce` (`packages/app/src/app/layout.tsx:67`); its only inputs are constants, each encoded through a helper that escapes `<`, `>`, `/` and line separators, and it reads one `localStorage` value against a closed list.
- **Why:** Covered; no request data reaches the inline script and the CSP stays nonce-based.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| CSP / inline script | covered | nonce kept, constants only |
| XSS through script literal | covered | escaped literals |

**Next steps — go deeper**

- **[recommended]** Audit every `dangerouslySetInnerHTML` in `packages/app/src/app` for a nonce and constant-only input.
- None further for this change.

## PR #1391 — feat(facilities): mark required fields and focus the first missing one in the facilities dialogs (#1331)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1295` — the season rental commands behind these dialogs.

Client-side required-field marking and focus in the slot, rental action and maintenance dialogs; no route, command, schema or permission change. Errors render as React text.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side checks unchanged | covered | no API diff |
| XSS in field messages | covered | no raw HTML |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1295` — the season rental create and cancel commands.

## PR #1380 — fix(people): send a member without dashboards.view from /backend to /club (#1375)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none needed beyond the batch's access-heavy units.

### [Info] A01 Broken Access Control — `packages/app/src/modules/people/backend/middleware.ts:40`

- The new page middleware redirects only to the fixed constant `MEMBER_HOME` (no open redirect), decides on features (`dashboards.view`, `people.self`), never role names, reads the person in the session's own tenant and organization, and on any error keeps the dashboard page, whose API still answers 403. It is navigation only, not an access control.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Open redirect | covered | fixed target only |
| Role-name guard | covered | features only |
| Scope | covered | session tenant and organization |
| Fail mode | covered | fails to the existing page; API still guarded |

**Next steps — go deeper**

- **[recommended]** Audit the other `mode: 'backend'` page middlewares for redirect targets built from request input — none was seen here, but the pattern is spreading.

## PR #1373 — docs(specs): absence and injury notices spec, D-059 and brief update (#1359)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1373` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `absence and injury notices spec, Security section`
- Design reviewed: existing features plus record grants, club B ids answer 404, health data (art. 9) minimised to three codes and a 200-character encrypted note, category and note cleared after retention, staff note reads logged, other guardians never see a notice, rate limit 20 per person per day, no backdating. At implementation, the note and category must stay out of events, notifications text and the audit `command_payload` (`replayable: false` or ids only, #1664).

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1378 — test(account_links): TEST-GA04 B-session idle timeout and every route method in TEST-GA05 (#1366)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A01 Broken Access Control — `packages/app/.ai/qa/tests/account_links/TEST-GA05-isolation.spec.ts`

- **What:** Isolation coverage now reaches every `account_links` route method, and GA04 checks the stricter idle timeout of the B-club session; strengthens the guardian-across-clubs boundary tests.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cross-club route coverage | covered | every method probed |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1377 — test(web_push): integration test for POST /api/web_push/clicks (#1365)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A01 Broken Access Control — `packages/app/.ai/qa/tests/web_push/ISSUE-1365-web-push-clicks.spec.ts`

- **What:** Adds integration coverage for the click-recording route; test-only, no app change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Route coverage | covered | new integration test |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1372 — docs(specs): close-out of released epics E32, E36–E39 (#1360)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1372` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `close-out of released epics`
- Status tables for E32 and E36-E39; docs only. A CI log excerpt names run ids only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1370 — docs(ops): record GitHub hardening, alert triage and ENG-TEST-02 (#741)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A05, A04. Deep vectors surfaced: none beyond the listed entries.
- Recommended next run: `om-auto-sec-report-pr #1370` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Nit] A05 Security Misconfiguration — `docs/ops/github-settings.md section 2 (live ruleset state)`
- **What:** The main-branch ruleset holds status checks, no force push and no deletion, but no pull-request requirement or linear history; the repository relies on the merge train and the owner for review.
- **Why it matters:** A repository administrator with write access could push a commit that passes the required checks without review; the empty bypass list and the required checks limit this, so it is defence in depth.
- **Fix:** Add a "require a pull request" rule (zero or one approval) to the ruleset when the merge train allows it; the doc already marks it the owner's call.
- **Apply elsewhere:** Other repositories or environments protected only by status checks.

### [Info] A04 Insecure Design — `alert triage`
- Two high Dependabot alerts (`tar` 7.5.24, async extract DoS) dismissed as tolerable risk: reached only through `node-gyp` unpacking the Node headers tarball from nodejs.org at build time. Six CodeQL alerts dismissed as dev/test tooling (clear-text logging of a local URL and a seeded test e-mail, `Math.random` for a free port, test-only regexes). Reasoning checks out; re-read the `tar` item when `node-gyp` 13.2 passes the age gate.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1369 — docs(specs): decision record D-058 equipment and kit handover (#1357)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1369` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `decision D-058 equipment and kit handover`
- Decision only; handover records name a child and an item. Spec must keep the list behind a feature and the grant scope; no design yet.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1362 — feat(scripts): yarn verify --overlay for the private Enterprise CI (#853)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `scripts/verify.mjs:5`

- **What:** `--overlay` only passes `--overlay` to `forbidden-packages:check` so the overlay's own package is accepted; every other gate step (guard, secrets, isolation inventory) runs unchanged.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Gate weakening by flag | covered | one step relaxed for one known package |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1343 — feat(activities): SZSP default dictionary with PZPN's official subtypes (#1342)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1316` — the route that applies this default to a club.

Pure data change to `packages/app/src/modules/activities/lib/szsp-dictionary.ts` (default entries and version history) plus tests, spec and run logs; no route, scope, persistence or rendering change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Access control / scope | not applicable | no route or query changed |
| Injection | not applicable | static labels, rendered through React |
| Data integrity of the default | covered | versioned history keeps old defaults for the update plan |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1316` — the write path that applies the default.
- `om-auto-sec-report-pr pr:1528` — the following default revision.
- None further for this unit.

## PR #1340 — fix(ops): build the backup job image from its own directory so Railway can use a Root Directory (#1328)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `scripts/check-dockerfiles.mjs`

- **What:** The backup scripts are mirrored byte for byte into `docker/backup/`; `dockerfiles:check` fails on a stale or missing mirror (verified: all five mirrors equal their sources on `main`), so a security fix to a backup script cannot silently miss the image.

### [Info] A08 Software and Data Integrity Failures — `docker/backup/Dockerfile:15`

- **What:** `apk add --no-cache postgresql17-client age rclone ca-certificates` takes whatever versions the Alpine repository serves at build time (signed packages, but not reproducible); the base image is digest-pinned and the image is attested in `deploy.yml`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Source/image drift | covered | mirror check in `yarn verify` |
| Image provenance | covered | build provenance attestation |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1333 — fix(people): send the invitation again from a club's own address (#1329)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A05, A10. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1906` — the later rework of the same invitation path.

The resend route keeps `requireAuth` + `people.accounts.manage`, the `club_admin` grant in the command, session-derived scope and the per-account / per-administrator re-send limits. The link base is never taken from the request: it is the club's stored public slug through `clubOrigin` (else `APP_URL`); the request host is only checked, not used.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/foundation/lib/email-link-origin.ts:14`

- `originCheckEnv` adds exactly one origin — the club's own, derived from its stored slug — to the platform's exact-match allow-list; no wildcard or suffix match, so another club's address or a foreign host is still refused (403 `origin_rejected` instead of a 500). With `APP_URL` unset it returns null and checks nothing, matching the platform's development behaviour; production requires `APP_URL`. Covered.

### [Info] A10 Server-Side Request Forgery — `packages/app/src/modules/people/api/persons/[id]/account/invitation/route.ts:32`

- No reflected Host header builds the e-mail link (the base comes from the club record), so a spoofed `Host`/`X-Forwarded-Host` can at most be refused by the origin check, never redirect the link. Covered.

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/lib/error-codes.ts:93`

- The new `origin_rejected` (403) answers before any link is created, so a refused host leaves no usable token behind. Covered.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Reflected Host header builds an outbound URL | covered | link base from stored slug |
| Origin allow-list (exact match, no suffix) | covered | `originCheckEnv` |
| Cross-club id on the route | covered | `authorizeScoped` under `club_admin`, unknown id answers 404 |
| Feature/ACL metadata per method | covered | `POST` `people.accounts.manage` |
| Rate limiting of re-sends | covered | per account and per administrator (`limitResend`) |
| Audit payload with personal data | covered | log context carries flags only |
| Error shape | covered | fixed code, no internal detail |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1906` — the later rework of the same invitation path.
- Audit the first-invitation and platform password-reset paths on a club host (the PR's own follow-up list) once they are moved off the platform origin check.
- `om-auto-sec-report-pr pr:1333 --deep-scan` — list every other caller of the platform security-e-mail origin check from a club host.

## PR #1383 — fix(cli): load the generated bootstrap registry in every yarn mercato process (#1374)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `packages/app/scripts/vereino-cli-module-hooks.mjs`

- **What:** Node module hooks resolve the app's own generated registry and `.tsx` pages for CLI processes; they load repository files only (no network, no user-controlled path), shell-only tooling.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dynamic code loading from untrusted paths | covered | repository paths only |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1390 — docs(specs): operator usage statistics spec, D-060 and brief update (#1389)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1390` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `operator usage statistics spec, Security section`
- Design reviewed: `pilot_register.view` and `.manage` held only by the operator role, a contributor returns a validated map of known metric keys to integers, no person, name or text column, an unset operator scope fails closed (503), a forged job payload is refused by the scope guard. The small-numbers note (a count of 1 could point to a person) is accepted per Q-US14 and noted; counts are per club only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1387 — fix(club_core): club export download works when the worker stores the archive on another disk (#1381)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01, A05. Deep vectors surfaced: none (scope, storage path and cache headers covered).
- Recommended next run: `om-auto-sec-report-pr pr:1387 --deep-scan` — sweep every other worker-written file served by an app route for the same shared-storage and scope assumptions.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/api/offboarding/export/route.ts:47`

- **What:** The download stays scoped to the session's trusted tenant and organization (`trustedScopeOf`), and the archive's storage path is built only from the progress job's own UUIDs (`storagePathOf`, `packages/app/src/modules/club_core/lib/club-export.ts:68`), never from request input; the new storage-id marker is UUID-validated (`parseStorageId`).
- **Why:** No path traversal and no cross-club archive read; `club_core.manage` is held only by `club_admin` in the role catalogue (`packages/core/src/roles.ts:55`), so the GET needs no extra grant check today.
- **Fix:** None needed; if `club_core.manage` is ever granted to another role, add the `club_admin` grant check the POST command already does to the GET as well.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/club_core/api/offboarding/export/route.ts:54`

- **What:** The archive (members' personal data) is still answered with `Cache-Control: no-store`, `nosniff` and an attachment disposition with a sanitized file name; the new `export_unreachable` 404 carries an error code only, no path or storage id.

### [Info] A05 Security Misconfiguration — `deploy/vps/compose.yml:125`

- **What:** The worker now mounts the same `attachments` volume as the app containers so worker-written private files are readable by the app; this widens no access (the same image and user already held it) and the compose comment forbids a separate worker volume.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant scope on the download | covered | session scope only; jobs read by tenant + organization |
| Storage path from input / traversal | covered | path from job UUIDs; marker UUID-checked |
| Background job scope replay | covered | worker re-reads the job in the payload's scope; payload written by the server |
| Cache and referrer on personal-data download | covered | `no-store`, `nosniff` |
| Error shape leaks (paths, storage ids) | covered | codes only |
| Shared volume permissions | covered | same container user as before |
| Rate limiting | not applicable | authenticated administrator route, one export at a time |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1387 --deep-scan` — check every other worker-written file (attachments, exports) that an app route serves for the same scope and storage assumptions.
- Audit the `delete-club` removal of club export archives — confirm every archive of a deleted club, including ones stored under another storage id, is removed.
- Audit role catalogue changes for any future grant of `club_core.manage` beyond `club_admin` — the export GET relies on that.

## PR #1382 — fix(club_core): create-club invites the administrator on the club's own address (#1376)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A07, A10. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1382 --deep-scan` — confirm every other caller of the account invitation sender passes a server-derived link base only.

### [Info] A10 Server-Side Request Forgery — `packages/app/src/modules/club_core/services/club-onboarding.ts:286`

- **What:** The invitation's link base is `clubOrigin(slug, env)` — the configured club domain plus the shell-validated slug — never a request `Host` header; the account invitation sender falls back to the platform base URL when it is absent (the `foundation` account service).
- **Why:** No host-header injection into the set-password link and no open redirect; the sender display name is stripped of control characters and quoted (`senderWithDisplayName`), so a club name cannot inject mail headers.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/club_core/lib/club-host.ts:75`

- **What:** The password-setup page `/reset/<token>` now stays on the club's address (only `/reset` moves to `APP_URL`); the platform's validation and confirmation of the token check no origin, as the PR states, and the answer is a relative `/login?tenant=…`.
- **Why:** The token itself is unchanged (hashed at rest, expiring); the page keeps the global `strict-origin-when-cross-origin` referrer policy, so the token path is not sent to third parties, but unlike the Vereino token pages it has no `no-referrer` / `no-store` header of its own.
- **Fix:** Consider adding `/reset/:token*` to the `no-referrer` + `no-store` header list in `packages/app/next.config.ts` alongside the other token pages (defence in depth).

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/club_core/lib/club-host.ts:81`

- **What:** The redirect target of `instancePageRedirect` is built from `APP_URL` plus the request's own path and query; the match is now exact, so `/reset/<token>` is no longer forwarded. No user-controlled host reaches the redirect.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Reflected Host header builds an outbound URL | covered | link base from env + slug only |
| Open redirect | covered | target is `APP_URL` + own path |
| Magic link expiry / single use | covered | unchanged platform reset token |
| Token page referrer and cache headers | covered | global strict-origin policy; no own `no-referrer` (info) |
| Mail header injection through club name | covered | control characters stripped, quoted |
| Tenant hint in link | covered | hint only; the token decides the user |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1382 --deep-scan` — confirm every caller of the account invitation sender and the re-send of #1329 pass only a server-derived link base.
- Audit the platform `/reset/<token>` page headers on club hosts — align with the Vereino token pages' `no-referrer` / `no-store`.
- Audit sessions across hosts after password setup (#1375 notes an older session of another club on `APP_URL`).

## PR #1349 — chore(deps): bump undici, domutils and Snyk-flagged patches (#1348)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: dependency drift (exact resolutions freeze patches).
- Recommended next run: none for this unit — the nit is maintenance hygiene.

### [Nit] A06 Vulnerable and Outdated Components — `package.json:94`

- **What:** The range-keyed `resolutions` (`undici@npm:^7.19.0`/`^7.29.0` → 7.30.4, `undici@npm:^8.4.1`/`^8.11.2`/`^8.12.2` → 8.14.1, `domutils@npm:^4.0.2` → 4.1.2, `sanitize-html@npm:2.18.1` → 2.18.2) pin exact versions, so a later patch of `undici` (the outbound HTTP client behind `safeOutboundFetch`) or `sanitize-html` is never picked up by a lockfile refresh while the platform still asks for those ranges.
- **Why:** The next advisory in these packages needs a manual edit of every key, and lockfile maintenance silently keeps the old patch.
- **Fix:** Note each resolution's reason and removal condition next to it (or in `docs/ops`), and let the weekly audit job flag a resolution older than the newest patch of its line.
- **Apply elsewhere:**
  - `package.json` (the older `lodash`, `zod`, `handlebars`, `node-forge` resolutions) — same pattern, different context — worth a look.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** Closes #1348 (undici via Open Mercato, domutils via sanitize-html, `react-email`, `vite`); all resolutions are registry entries with checksums, and the PR body records a smoke of `safeOutboundFetch` (private address refused, expired certificate refused) and of `sanitizeHtml` after the bump.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Bot-driven / manual update drift | risk surfaced | `package.json:94` exact resolutions |
| SSRF client behaviour after bump | covered | PR smoke of `safeOutboundFetch` |
| HTML sanitiser behaviour after bump | covered | PR smoke of `sanitizeHtml` |

**Next steps — go deeper**

- **[recommended]** Audit every `resolutions` entry in `package.json` for a still-needed reason and a newer patch in its line.
- Audit `safeOutboundFetch` callers for redirect handling and DNS rebinding after the undici 8 move.

## PR #1386 — feat(ci): split every CI run between cezar-ws and GitHub-hosted runners (#1385)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `.github/workflows/ci.yml:161`

- **What:** `gate`, `browser-smoke`, `image-smoke` and `perf` moved back to `ubuntu-latest`; only `integration-shard` may use the self-hosted expression, and `scripts/check-ci-runners.mjs` now refuses it on any other job — a smaller self-hosted surface (`gate` reads PR labels with `pull-requests: read` and no longer runs on the shared host).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Self-hosted runner trust | covered | one job, trusted events only, lint-enforced |
| Secrets on self-hosted jobs | covered | integration shards use no repository secret |

**Next steps — go deeper**

- **[recommended]** None beyond the PR #1337 fragment.

## PR #1368 — docs(specs): decision record D-057, staff criminal record checks in Enterprise (#1355)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1368` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `decision D-057 staff criminal record checks (Enterprise)`
- Decision text. Criminal-record data is art. 10 GDPR data: it must be Enterprise only, minimal (a yes/no and a date, never the certificate), encrypted and access-logged. The decision records this direction; confirm it in the spec.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1334 — feat(facilities): mark required fields and focus the first missing one in the season rental form (#1331)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1295` — the server-side validation this client check mirrors.

Client-side form UX (`RentalSeriesForm`, `@vereino/ui` `ErrorSummary` model) plus one AGENTS.md rule; the server validators are unchanged and remain the authority. The summary links are in-page fragment anchors built from field ids, rendered as React text.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side validation unchanged | covered | strict zod validators |
| XSS in error summary | covered | no raw HTML |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1295` — the season rental create command and its validators.

## PR #1305 — feat(facilities): billing list names the season series of a rental (#1302)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A03, A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1294` — the billing list route and CSV this PR extends.

### [Info] A03 Injection — `packages/app/src/modules/facilities/lib/billing.ts:261`

- The new series columns are ids and `YYYY-MM-DD` dates; every free text in the CSV still goes through `csvField` (formula prefixes neutralized), and the route answers `private, no-store`.

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/api/reports/billing/route.ts:16`

- The extra series read is scoped to the caller's tenant and organization; the route stays behind `facilities.reports.view`. The link to a series page that a treasurer cannot open was a UI-only gap (the page and API refuse server-side), filed as #1350 and fixed by #1371.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| CSV / formula injection | covered | `csvField` on free text |
| Scope of the added series read | covered | scoped by tenant and organization |
| Cache headers on personal data | covered | `private, no-store` |
| Access to linked series page | covered | server guard; UI fix in #1371 |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1294` — the billing details write path and the CSV list itself.
- Audit `facilities.reports.view` holders (treasurer roles granted per club) — they read every renter's billing details.

## PR #1353 — fix(ci): survive taken host ports and private /tmp on the self-hosted slots (#1351)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A05 Security Misconfiguration — `packages/app/scripts/vereino-container-start.mjs`

- **What:** Test containers retry on a taken random host port and bind mounts no longer come from a private `/tmp`; test-harness only, with fixed test credentials that never leave the ephemeral containers.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets in test harness | covered | per-run random app secrets; fixed DB password only inside the container |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1337 — fix(ci): start every runner slot on a fresh install (#1336)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08, A05. Deep vectors surfaced: none.
- Recommended next run: a scoped audit of the self-hosted runner host.

### [Info] A08 Software and Data Integrity Failures — `scripts/ci-runner-setup.sh:604`

- **What:** Each job gets a fresh slot directory, an empty HOME, a root-owned Node/runner copy and JIT single-use registration (the admin token stays root-only, `0600`), under systemd hardening (`ProtectHome=tmpfs`, `ProtectSystem=full`, line 627); all slots still run as one Unix user against one rootless Docker daemon, so a concurrent job can read another slot's files, processes and containers, and a job can leave images a later job reuses. This is acceptable only because the job-started hook admits pushes and same-repository PRs (people and agents with write access) and no self-hosted job holds a repository secret.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Runner registration token handling | covered | root-only token file, JIT config readable by the runner user once |
| Job isolation on shared host | covered | fresh slot per job; shared user/daemon accepted (trusted code only) |
| Hook tampering by a job | covered | hooks root-owned outside any checkout, fixed PATH |

**Next steps — go deeper**

- **[recommended]** Audit the runner host as a whole: who else uses the account that runs the autonomous agents on the same machine, and whether the CI user can reach that account's files or its Docker socket.
- Consider one Unix user (or one rootless daemon) per slot if a self-hosted job ever needs a secret.

## PR #1335 — fix(ci): drop the merge train's pull_request_target trigger
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `.github/workflows/merge-train.yml:11`

- **What:** Removing `pull_request_target` takes away the one trigger that would have run with `MERGE_TRAIN_TOKEN` on a fork PR event; the remaining triggers (`workflow_run`, push to `main`, schedule, dispatch) run `main`'s sparse checkout of `scripts/` only, never PR code, and fork PRs never enter the queue (`scripts/merge-train.mjs:156`). No workflow in the repository uses `pull_request_target` now.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| `pull_request_target` with secrets | covered | trigger removed repository-wide |
| Fork PR reaching the train | covered | forks skipped by the plan |

**Next steps — go deeper**

- **[recommended]** Add a `ci-runners:check`-style lint that fails on any `pull_request_target` in `.github/workflows/` (today only the standards forbid it).

## PR #1330 — fix(ops): build the Vault image from its own directory so Railway can use a Root Directory (#1326)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A05 Security Misconfiguration — `docker/vault/Dockerfile:9`

- **What:** The key-store image now builds from `docker/vault` only (smaller context, no repository files can slip in); the base stays digest-pinned, the unseal shares remain runtime variables (never in the image), and the root final stage is the documented drop-to-`vault` exception enforced in PR #1273.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Build context leakage | covered | directory-scoped context |
| Secrets in image | covered | unseal keys only at runtime |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1327 — fix(facilities): season series for the facility attendant on their places (#1313)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1294` — the billing details the attendant must not read.

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/lib/place-scope.ts:55`

- Before this PR the series list filtered only by the optional `placeId` query, so any holder of `facilities.rentals.manage` listed every place's series; `seriesPlaceIds` now limits list, detail and quote to the attendant's `facility_operator` places and answers 403 `scope_denied` with neither grant (`api/rental-series/route.ts:28`, `api/rental-series/[id]/route.ts:137`). Fixed on main; no longer live.

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/api/rental-series/[id]/route.ts:141`

- The attendant reads a series without billing details (`billingDetailsAllowed`), and the create command refuses billing input from a caller who is not the club administrator (`commands/rental-series.ts:125`); cancel_from authorizes against the loaded series' place (`existingPlaceSpec`, `commands/rental-series.ts:266`).

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/api/rental-series/[id]/route.ts:144`

- A series of another place in the same club answers 403, not 404, which tells an attendant that the id exists in their own club; this is the module's documented in-club behaviour and never crosses clubs (another club's id is 404).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Place scope on list/detail/quote/cancel | covered | `seriesPlaceIds`, `PLACE_KINDS` |
| Billing details hidden from attendant | covered | `billingDetailsAllowed` |
| Page guard of `/club/facility/rentals/series/[id]` | covered | `requireFeatures: ['facilities.rentals.manage']`; data guarded server-side |
| Cross-club id | covered | scoped loader, 404 |
| Role-name guards | covered | grant kinds from the scope contract, not role names |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1294` — the billing details and CSV list the attendant scope protects.
- Audit `assertInScope` for `facility_operator` grants against `seriesPlaceIds` — confirm both treat a descendant place of a granted place the same way.
- `om-auto-sec-report-pr pr:1295 --deep-scan` — the series create and cancel commands as a whole.

## PR #1324 — fix(ui): 44 px touch targets on open-event consents, delete account, SZSP marks and the attendant's rental page (#1311)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1316` — the SZSP area touched here.

Touch-target sizes only (`globals.css`, `ClubSzspList`, `RentalRecord`, the public `SignupForm` consents, `ClubDeleteAccountPage`). The consent checkboxes keep their labels and required state; the delete-account flow keeps its confirmation. No logic, request or data change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Consent capture changed | covered | styling only |
| Account deletion confirmation | covered | unchanged |
| New API surface | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1316` — the SZSP dictionary route.
- Audit the public open event sign-up for consent recorded server-side, not only ticked client-side.
- `om-auto-sec-report-pr pr:1280` — the sibling UI fix.

## PR #1319 — fix(facilities): season series and billing list as cards on a phone (#1309)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1327` — the scope of the data these cards render.

UI-only: a `PhoneCards` component renders the same rows the list and billing APIs already return; links are built from internal ids through `next/link`, no raw HTML, no new request.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS in rendered rows | covered | React text nodes only |
| New data or endpoints | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1327` — what the series list returns to the attendant.

## PR #1346 — docs(specs): grant settlement module spec, D-056 and brief update (#1345)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1346` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `grant settlement spec, Security section`
- Design reviewed: feature gates only, treasurer reads no person records, participant names need the grants feature and the grant switch and the read is logged, issuer name, tax id and cost text encrypted with a keyed-hash duplicate guard, files in the private attachments partition readable only with `grant_settlement.view`, CSV formula injection escaped, upload types and 10 MB limit, no public route. Sound.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1318 — fix(lifts): stop lift sheets with empty required fields and never show "Validation failed" (#1308)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: Audit the lifts offer/request command schemas — the server remains the only real check.

### [Info] A04 Insecure Design — `packages/app/src/modules/lifts/lib/sheet-fields.ts:1`

- **What:** Required-field checks on the lift sheets are client-side UX only (the server schemas are unchanged), and `refusalText` shows the server message only for a coded refusal, replacing raw platform text such as "Validation failed" or a 500 body with a catalog text.
- **Why:** No trust moved to the client; uncoded server error text is no longer echoed to members.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Client validation as security control | covered | server zod schemas unchanged |
| Error detail leakage | covered | uncoded errors mapped to catalog text |
| XSS in error rendering | covered | React text nodes only |

**Next steps — go deeper**

- **[recommended]** Audit `packages/app/src/modules/lifts/commands/offers.ts` and `requests.ts` — free-text place fields are personal data; check `replayable: false` or a redo-by-ids in their audit log.
- `om-auto-sec-report-pr pr:1915` — the other lifts change in the window.

## PR #1316 — feat(activities): SZSP dictionary update to the new default with preview (#1306)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1316 --deep-scan` — low value; only to confirm no other SZSP write runs outside the club administrator grant.

### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/api/szsp/event-types/default-update/route.ts:24`

- `GET` and `POST` require `activities.manage`; `GET` also asserts the `club_admin` grant on the session's own organization and `POST` runs `activities.szsp_event_types.update_default` through `authorizeScoped` with `ADMIN_KINDS` (`commands/szsp-dictionary.ts:319`). Scope comes only from the trusted context, the rows are locked and the plan recomputed in one transaction, the version and fingerprint (sha256 over the club's own row ids and versions) only guard concurrency (409 stale), nothing is written outside the caller's club, the audit entry holds codes and dictionary snapshots (no personal data), the preview answers `private, no-store`, and the inventory carries probes for both methods.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature + club grant on server | covered | `activities.manage` + `club_admin` |
| Cross-club write | covered | trusted scope only; no ids in the body |
| TOCTOU between preview and apply | covered | pessimistic lock + fingerprint recheck |
| Mass assignment | covered | body is version + fingerprint only |
| Audit content | covered | codes and dictionary entries, no personal data |
| Outbound calls to SZSP | not applicable | nothing reads from or writes to SZSP |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1316 --deep-scan` — confirm every other SZSP dictionary write keeps the `club_admin` grant on the server.
- Audit the QA probe `szsp-dictionary-probe` stays test-only and never ships in the production image.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md` — the copy view exposes children's attendance to coordinators; worth a design look.

## PR #1304 — test(tooling): ephemeral runner sets AUTH_TOKEN_SECRET for app and Playwright (#1303)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — the test harness sets the token-hash secret to its per-run random value (`randomBytes(32)`, `packages/app/scripts/vereino-ephemeral.mjs:182`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Default secrets | covered | random per run, test harness only |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1285 — chore(deps): update dependency @tanstack/react-virtual to v3.14.31
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A06, A04. Deep vectors surfaced: none.
- Recommended next run: none specific — a patch-level lockfile bump and a client-side guard.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** Renovate patch bump of `@tanstack/react-virtual` 3.14.28 → 3.14.31, pinned by resolution and checksum in the lockfile; no new transitive packages.
- **Why:** No supply-chain change beyond a patch release of a client-side UI library.
- **Fix:** None needed.
- **Apply elsewhere:** None found

### [Info] A04 Insecure Design — `packages/app/src/modules/people/components/ErasurePanel.tsx:158`

- **What:** The anonymise dialog's confirm button now stays disabled while the recorded erasure requests load; the server already refused a submit without a recorded request (`request_missing`).
- **Why:** The erasure precondition is enforced server-side; the change only removes a user-facing race.
- **Fix:** None needed.
- **Apply elsewhere:** None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependency pinned in lockfile | covered | resolution + checksum |
| Install-time scripts | covered | none added |
| Erasure precondition | covered | server refuses without a request |

**Next steps — go deeper**

- **[recommended]** Keep `@tanstack/*` in the monthly dependency advisory audit — routine coverage.
- `om-auto-sec-report-pr pr:1667` — the erasure/audit redo change in the same batch.
- `om-auto-sec-report-pr pr:1203` — self-service account deletion in the same batch.

## PR #1284 — chore(deps): update dependency @ai-sdk/openai to v4.0.128
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/openai` that only removes a superseded lockfile entry (13 lines). Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1279 — fix(payments): one word for an expected child and locale due dates on coach and cash screens (#1269)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed — wording and date formatting only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side access and scope | not applicable | client components, a glossary check script and pure formatters |
| XSS in rendered values | covered | values rendered as React text, no raw HTML |

**Next steps — go deeper**

- **[recommended]** None needed for this unit; covered by the batch's course fee and charge-ledger units.

## PR #1278 — fix(payments): rate-limit saving the club's Stripe keys (#1265)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A07. Deep vectors surfaced: none (the PR closes security report finding D-6, #1265).
- Recommended next run: `om-auto-sec-report-pr pr:1278 --deep-scan` — confirm every other authenticated route that calls an outside provider with a user-supplied credential carries a per-user limit.

### [Info] A04 Insecure Design — `packages/app/src/modules/payments/api/stripe-keys/route.ts:63`

- **What:** `PUT /api/payments/stripe-keys` now counts 10 saves per hour per (tenant, user) before the command runs, plus 30 per hour per client address in `metadata.rateLimit` (line 29); over either it answers 429 `stripe_keys_rate_limited` and never calls Stripe.
- **Why:** the instance is no longer a free checker of stolen Stripe secret keys; scope comes from `trustedScopeOf` on the session; feature `gateway_stripe.configure` per method; closes #1265.
- **Fix:** none needed.

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/services/sessionless-limits.ts:111`

- **What:** the per-user layer calls `enforceSessionlessLimits` without `failClosed`, so when the limiter store is unavailable the save goes through unlimited (the address layer is the platform's own).
- **Why:** a deliberate availability choice shared by the other callers; only an authenticated club administrator or treasurer reaches it, so the gap is defence-in-depth.
- **Fix:** consider `failClosed: true` for this caller, since a key save is rare and a 503 costs little.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Rate limit identifier tuple | covered | (tenant, user) per user plus client address per route |
| Fail-closed limiter | inconclusive (next step) | fails open when the store is down; see info entry |
| Scope from session | covered | `trustedScopeOf(ctx)`; payload never names a scope |
| Feature metadata per method | covered | GET `gateway_stripe.view`, PUT `gateway_stripe.configure` |
| Secrets in responses | covered | read returns last four characters only |
| Secrets in tests | covered | short fake test-mode keys, never real length |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1278 --deep-scan` — sweep the repo for other authenticated routes that forward a user-supplied credential to a provider without a per-user limit.
- Audit `foundation/services/sessionless-limits.ts` callers for which ones should fail closed — money and credential paths benefit most.
- Audit the `payments.stripe_keys.save` command's audit log entry for key material (expected: `replayable: false`, already covered by #1147).

## PR #1275 — chore(deps): update dependency @ai-sdk/anthropic to v4.0.113
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/anthropic` that only removes a superseded lockfile entry (13 lines). Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1295 — feat(facilities): season rentals for a regular renter — phase 1 (#1243)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 6 findings: 0 blocker, 0 major, 1 minor, 0 nit, 5 info; 0 withheld.
- Top OWASP categories: A09, A01. Deep vectors surfaced: personal free text in the replayable audit input.
- Recommended next run: `om-auto-sec-report-pr pr:1327` — the follow-up that set the facility attendant's scope on the same routes.

### [Minor] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/facilities/commands/rental-series.ts:343`

- **What:** `facilities.rental_series.cancel_from` builds its audit log without `replayable: false`, so its raw input, including the optional free-text `reason` (up to 500 characters, stored encrypted on each rental as `decision_reason`), is kept as `action_logs.command_payload.__redoInput`.
- **Why:** A cancellation reason about the renter is copied into the audit payload, outside the reach of the person erasure and departure clean-up, which is exactly the AGENTS.md "command input with free text about a person is not replayable" rule; the sibling one-off cancel (`commands/rentals.ts:394`) and the series create (`commands/rental-series.ts:236`) already set it.
- **Fix:** Return `replayable: false` from the cancel_from `buildLog` (the command is not undoable), as the one-off rental cancel does.
- **Apply elsewhere:**
  - `packages/app/src/modules/facilities/commands/rentals.ts:756` — same pattern, same risk — `facilities.rentals.update` (undoable) logs without `redoInput`/`replayable: false` while its input carries the renter's contact, notes and (since #1294) billing name, address and tax id; needs the ids-only `redoInput` + `redo` from `snapshotAfter` that the rule names.
  - The one-off cancel at `packages/app/src/modules/facilities/commands/rentals.ts:394` already sets it (reference to copy).
  - The wider gap is tracked in #1664 (anonymization leaves personal data in the audit log).

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/api/rental-series/route.ts:17`

- Every new route (`rental-series` GET/POST, `[id]` GET, `[id]/cancel-from` POST, `quote` POST) declares `requireAuth` plus `facilities.rentals.manage` per method; the scope comes from `trustedScopeOf(ctx)`, the commands authorize through `authorizeScoped` with `PLACE_KINDS` under the occupancy lock, and every read narrows by tenant and organization (`services/rental-series.ts:254`, `:309`), so another club's id answers 404.

### [Info] A04 Insecure Design — `packages/app/src/modules/facilities/commands/rental-series.ts:103`

- Money-moving TOCTOU covered: create and cancel_from both take `lockForOccupancy` before judging the dates again, cancel_from row-locks the rentals (`PESSIMISTIC_WRITE`) against a renter cancelling one date through its link, a second cancel finds nothing (409), and the pattern is capped (300 days, 150 dates).

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/facilities/encryption.ts:32`

- The new `facilities_rental_series` table encrypts the renter name, contact, notes and billing details; the audit snapshot (`rentalSeriesSnapshot`) carries ids and the pattern only, and events carry ids only.

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/lib/club-tables.ts:17`

- `facilities_rental_series` joins the club tables list in the same PR; person erasure (`services/person-erasure.ts:24`), the departure contribution (`services/departure-contribution.ts:143`) and the data export (`lib/data-export.ts:14`) reach the new table.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/facilities/services/rental-series-mail.ts:52`

- The series e-mail re-issues one P-10 cancellation link per date through the existing `reissueCancelLink` (approved D-R13 token-hash lookup, expiry bounded by the rental start); the raw tokens travel only as dispatch secrets inside the e-mail transaction and roll back with it. No new token lookup was added.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side auth per method | covered | `facilities.rentals.manage` on every new route |
| Tenant/org scope on reads and writes | covered | `trustedScopeOf`, scoped `findWithDecryption` |
| Cross-club id answers 404 | covered | scoped loaders in detail and cancel_from |
| Place scope (attendant) | covered | added by #1327 (see that fragment) |
| TOCTOU on money-moving flows | covered | occupancy lock + row lock |
| Personal data in audit `command_payload` | risk surfaced | cancel_from without `replayable: false` |
| New `tenant_id` table in club tables | covered | `lib/club-tables.ts` |
| Erasure / departure reach new table | covered | person erasure, departure contribution |
| Magic links (expiry, single use, scope) | covered | existing P-10 links, per rental |
| HTML injection in e-mails | covered | React element templates, no raw HTML |
| Mass assignment | covered | `.strict()` validators |
| SSRF / redirects / uploads | not applicable | no outbound fetch, redirect or file |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1327` — sets the attendant's place scope on these routes; confirms the billing details stay with the club administrator.
- `om-auto-sec-report-pr pr:1294` — the renter billing details and the CSV billing list this table feeds.
- Audit every `buildLog` in `packages/app/src/modules/facilities/commands/` for a free-text input without `replayable: false` — one miss was found here.

## PR #1277 — chore(deps): update dependency @ai-sdk/google to v4.0.130
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/google` with the shared provider entries. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1276 — chore(deps): update dependency @ai-sdk/cohere to v4.0.90
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/cohere` with the shared provider entries. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1291 — fix(account_links): keep a lapsed club out of reach from a linked club (#1262)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: optional-hook fail-open when the provider module is absent.
- Recommended next run: `om-auto-sec-report-pr pr:1291 --deep-scan` — confirm no other job-context write of `account_links` reaches a restricted club.

Fix of #1262 (owner decision, option 1). Since #1529 the hook moved from `pilot_register` to `club_core` (`account_links.clubAccess`, `packages/app/src/modules/account_links/services/club-access.ts`); the call sites added here are unchanged on main.

### [Nit] A04 Insecure Design — `packages/app/src/modules/account_links/services/club-access.ts:21`

- **What:** when the hook `account_links.clubAccess` is not registered, `clubReadRefused` answers false and `assertClubsWritable` returns, so "All clubs" reads and link/merge/unlink writes proceed into a restricted club.
- **Why:** fail-open by design (the restriction lives in another module), but a future change that drops or renames the `club_core` registration would silently remove the guard with no typecheck noticing.
- **Fix:** a unit or verify check that the token `club_core` registers equals the one `account_links` reads (both strings live in two files today: `club_core/services/access-guards.ts:48` and `club-access.ts:12`).
- **Apply elsewhere:** None found.

### [Info] A01 Broken Access Control — `packages/app/src/modules/account_links/services/all-clubs.ts:137`

- **What:** "All clubs" reads each linked club through `readClub`; a restricted club whose user holds no `club_admin` there is answered `unavailable` before any contributor runs, and a hook error falls into `perClub`'s catch, so the read fails closed. Link (`commands/memberships.ts:123`), merge (`:317`, `services/merges.ts:83`, `:126`), unlink (`:465`) and link confirmation (`services/links.ts:191`) ask the hook for every club they write; a refusal inside the link command rolls back the spent handoff with the transaction. Covered.

### [Info] A01 Broken Access Control — `packages/app/src/modules/account_links/services/password-sync.ts:56`

- **What:** the password sync (`account_links.password.copy`) still writes the new hash into a linked user of a restricted club; it is not in the PR's list. This keeps the person's credentials consistent and is account security, not club data, so it is a reasonable exception — recorded so the exception is deliberate (no `assertClubsWritable` there).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Every cross-club read path guarded | covered | `all/actions`, `all/calendar` via `readClub` |
| Every cross-club write path guarded | covered | link, confirm, merge (start/open/confirm), unlink |
| Fail closed on hook error | covered | read → unavailable; write → throws, transaction rolls back |
| Fail closed without hook | risk surfaced | nit above (by design) |
| Scope from trusted context | covered | each question names one club's own scope |
| Switch-off behaviour | covered | inert while restrictions are off (by design) |
| Password sync into restricted club | not applicable | deliberate exception, info above |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1291 --deep-scan` — sweep every job-context command of `account_links` and `people` that writes into another club's tenant.
- `om-auto-sec-report-pr pr:1728` — the member pages' handling of the same restriction on the client.
- Audit the handoff switch path (`handoffs/redeem` with a switch code) for a session landing in a restricted club before the page middleware runs.

## PR #1274 — chore(deps): update dependency @ai-sdk/amazon-bedrock to v5.0.153
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** A patch bump of `@ai-sdk/amazon-bedrock` with the shared `@ai-sdk/provider`/`provider-utils` entries; transitive dependency of the platform's AI assistant packages, not imported by Vereino modules. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1273 — fix(ops): dockerfiles:check covers the Vault image; Enterprise fetch keeps the token off the command line (#1264)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A02, A05. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A02 Cryptographic Failures — `docs/ops/deploy.md:708`

- **What:** Closes #1264: the documented Enterprise fetch passes the token header through `GIT_CONFIG_*` environment variables instead of a `-c` argument visible in `ps`; the base64 of the token still exists in that shell's environment, which is the intended boundary.

### [Info] A05 Security Misconfiguration — `scripts/check-dockerfiles.mjs:47`

- **What:** The Vault Dockerfile joins the gate with a single named exception (`ROOT_FINAL_STAGES`: final stage may start as root because the entrypoint drops to `vault`); an explicit `USER root` still fails and no other file gets the exception.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets on command lines | covered | env-based header |
| Root containers | covered | one documented exception |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1245 — fix(activities): align the SZSP default event types with the portal legend (#1016)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1316` — the route that applies the default to a club.

Pure data change to `packages/app/src/modules/activities/lib/szsp-dictionary.ts` (default event types) plus tests, spec and run log; no security-relevant surface.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Access control / scope | not applicable | no route or query changed |
| Injection | not applicable | static labels |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1316` — the write path that applies the default.
- `om-auto-sec-report-pr pr:1343` — the next default revision.
- None further for this unit.

## PR #1298 — fix(club_core): cache the club-host lookup of requestClub() per slug (#1297)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: 15-second staleness window.
- Recommended next run: `om-auto-sec-report-pr pr:1298 --deep-scan` — every reader of `requestClub().hostClub` and what it grants.

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/services/request-club.ts:134`

- **What:** The host's club (tenant, organization, published flag) is kept per slug for 15 s in its own process store, separate from the public identity cache, so tenant ids never reach the public store; a failed lookup is not kept and answers "no club", which grants nothing. The session redirect (`packages/app/src/modules/club_core/services/request-club.ts:207`) still compares the session tenant with the host club.
- **Why:** For up to 15 s after a club is unpublished, made read-only or deleted, page renders on its address still see the old club; the API guards read the live state, so no data is granted by the stale entry.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/services/request-club.ts:131`

- **What:** No per-client limit applies to this cache's misses (deliberately, so a refusal never changes session redirects); unknown labels are kept in their own bucket of 100.
- **Why:** A stream of made-up club labels costs one bootstrap and lookup per page render; residual cost only, behind the edge limits.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cache key includes scope | covered | globally unique slug |
| Tenant ids in a public cache | covered | separate store |
| Stale entry after deletion | risk surfaced | info: 15 s, pages only |
| Client-sent club header trusted | covered | only `Host` read |
| Failure grants access | covered | failure = no club |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1298 --deep-scan` — check no page grants data on `hostClub` alone without a live re-read.
- `om-auto-sec-report-pr pr:1249` — sibling cache with a per-client limit.
- Audit `sessionHostRedirect` (`packages/app/src/modules/club_core/lib/club-host.ts`) for redirect target building.

## PR #1294 — feat(facilities): renter billing details and the monthly billing list (#1244)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 6 findings: 0 blocker, 0 major, 1 minor, 0 nit, 5 info; 0 withheld.
- Top OWASP categories: A09, A01. Deep vectors surfaced: personal data kept in the audit log of an undoable command.
- Recommended next run: `om-auto-sec-report-pr pr:1295` — the season series (phase 1) copies the same billing details to every date and to its own table; check its commands and erasure path the same way.

### [Minor] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/facilities/commands/rentals.ts:756`

- **What:** `facilities.rentals.update` is undoable and its `buildLog` names neither a `redoInput` projection nor `replayable: false`. Since #1294 its input carries the renter's billing name, address and NIP, next to the contact fields it already carried. The command bus keeps that raw input in `action_logs.command_payload.__redoInput`. The before and after snapshots (`rentalCorrectionSnapshot`, `commands/rentals.ts:625`) also copy the billing details.
- **Why:** person anonymisation and departure erasure clear the rental row (`services/person-erasure.ts:32`) but not these audit rows. A person renter's name, address and tax id outlive the erasure, against the AGENTS.md rule on command input with personal data. Only the club's own staff can read audit rows, so no other club or guest can reach them.
- **Fix:** give the command a `redoInput` of ids with a `redo` that rebuilds the input from `snapshotAfter` (the `people.persons.update` pattern), and have the erasure reach the rental's audit snapshots too. Tracked under the module sweep of #1664 (point 3).
- **Apply elsewhere:**
  - `packages/app/src/modules/facilities/commands/closures.ts:216` — same pattern, different context — worth a look: undoable, no projection; a closure reason is free text, but it is rarely about a person.
  - None found among the other facilities commands that carry personal data: `rentals.create`, `submit_request`, `approve`, `reject` and `rental_series.create` set `replayable: false`.

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/api/renters/billing/route.ts:144`

- Covered: billing details are limited to the club-wide grant on every path. The prefill route answers `scope_denied` to the place-scoped facility attendant. The rental list blanks the fields in `afterList` (`api/rental-facts.ts:29`), and the list's built-in export is turned off so it cannot skip the scope filter (`api/rentals/route.ts:92`). The series detail blanks them too (`services/rental-series.ts:339`), and the write paths refuse them (`commands/rentals.ts:205`). A renter of another club answers `billing: null`, the same as an unknown renter. Cross-club probes for both new routes are in `_fixtures/isolation/inventory/facilities.json`.

### [Info] A01 Broken Access Control — `packages/app/src/modules/facilities/api/reports/billing/route.ts:17`

- Design note: the billing list (names, addresses and NIPs of every renter in the month) needs only `facilities.reports.view`. The file comment says the treasurer holds that feature, but no Vereino role grants it today: only the club administrator gets it, through `facilities.*`. A later grant to a place-scoped or treasurer role would expose every renter's billing details club-wide, because the report applies no place filter. Re-check this route whenever that feature is granted to another role.

### [Info] A03 Injection — `packages/app/src/modules/facilities/lib/billing.ts:261`

- Covered: every free-text CSV column goes through `csvField`, which neutralizes leading `= + - @`, tab and CR and quotes delimiters. The tax id is unquoted, but every write path stores it as the ten digits `normalizePolishTaxId` returns (`lib/billing.ts:64`, `packages/core/src/tax-id.ts`). The file name uses only the validated `YYYY-MM` month, and both responses send `private, no-store`.

### [Info] A02 Cryptographic Failures — `packages/app/src/modules/facilities/migrations/Migration20261207131430_facilities.ts:14`

- Covered: `billing_name`, `billing_address` and `billing_tax_id` are in the rental encryption map (`encryption.ts:25`). The migration backfills the stored tenant maps, so existing clubs encrypt the new columns instead of keeping them in plaintext. Reads use `findWithDecryption`, and the only filters on these columns are `IS NULL` tests, which stay safe on ciphertext.

### [Info] A04 Insecure Design — `packages/app/src/modules/facilities/commands/requests.ts:531`

- Covered: the guest's billing details from the public request form are size-limited by the schema and checked by the same resolver. They are cleared when the request is rejected, expires or is superseded, and also by anonymisation and departure erasure. The person's data export includes them. No new `tenant_id` table, so `lib/club-tables.ts` needs no new entry. Event payloads carry ids only.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tenant and organization from the session | covered | `trustedScopeOf` on both routes; the services spread the trusted scope into every query |
| Cross-club id answers 404 / null | covered | `renterBilling` reads only in scope; isolation inventory has probes |
| Feature metadata per method | covered | `GET` only, `requireFeatures` set on both routes |
| Club-grant check on server, not UI | covered | `billingDetailsAllowed` in the route, `afterList`, the series detail and the commands |
| Personal data in audit `command_payload` | risk surfaced | undoable `rentals.update` without a projection (#1664) |
| Encryption at rest of new personal columns | covered | map plus backfill migration |
| Erasure reaches the new columns | covered | person erasure, departure, request reject/expire |
| CSV / formula injection | covered | `csvField`; tax id normalized to digits |
| Cache of personal data | covered | `private, no-store`; CRUD list cache disabled |
| Mass assignment on write | covered | zod `billingShape` fields only, resolved by `resolveBillingDetails` |
| Rate limiting of the public request path | not applicable | only two lines of the public route changed; its existing limits stay |
| SSRF / redirects / uploads | not applicable | no outbound fetch, redirect or file |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1295` — the season series stores the same billing and contact snapshot in `facilities_rental_series` and copies it to every date; check its undo log, erasure and attendant blanking.
- Audit the undoable commands across modules for raw personal input in `command_payload` — the #1664 sweep, extended to facilities (`rentals.update`) and to the audit snapshots erasure leaves.
- `om-auto-sec-report-pr pr:1327` — gives the facility attendant series access on their places, so check that billing stays blanked on that new path.

## PR #1290 — fix(duties): instance switch VEREINO_DUTIES keeps duties off until Q-VD04 (#1263)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Top OWASP categories: A04, A05. Deep vectors surfaced: none (feature-flag bypass checked across routes, commands, jobs, subscribers and the `people` seam).
- Recommended next run: `om-auto-sec-report-pr pr:1229` — the daily job that shares the switch-aware `systemCommand` wrapper.

### [Info] A04 Insecure Design — `packages/app/src/modules/duties/lib/rules.ts:18`

- **What:** The instance switch fails closed: only `1`/`true`/`yes`/`on` turn duties on; unset, empty or any other value is off, and `readSettings` (`packages/app/src/modules/duties/services/session.ts:45`) returns `enabled = stored && available`, so every route guarded by `assertDutiesOn` (`services/session.ts:69`, called by `api/shared.ts:63`, `runCommand` at `api/shared.ts:118` and `prepareWrite` at `commands/shared.ts:92`) answers 404 `duties_disabled` while the switch is off.
- **Why:** The legal gate Q-VD04 (volunteer names shown to other families) is enforced on the server, not only by hiding the settings switch in the panel.
- **Fix:** None needed; keep new duties routes on `assertDutiesOn`/`runCommand`.

### [Info] A04 Insecure Design — `packages/app/src/modules/duties/commands/maintenance.ts:130`

- **What:** System reactions (subscribers, tick, daily job) go through `systemCommand`, which skips the run and sends no notice while the switch is off; only the retention purge (`runsWithoutSwitch`) runs, and the club's own off-reconciliation keys on the stored setting (`services/reconcile.ts`), so nothing is closed or e-mailed while the instance is off.
- **Why:** No reminder or notice naming a volunteer leaves the instance while duties are legally parked, and retention still deletes old rows.
- **Fix:** None needed.

### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/api/impact/route.ts:15`

- **What:** `GET /api/duties/impact` and `GET`/`PUT /api/duties/settings` deliberately answer while the switch is off; both require `duties.settings.manage` and return counts or the club's own settings only; the person data export and departure contributors (`di.ts`) also run regardless, which keeps GDPR access and erasure working.
- **Why:** Intentional; no volunteer identity is exposed through these paths.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature-flag bypass (UI vs API) | covered | every route but `status`/`settings`/`impact` checks `assertDutiesOn`; writes check it twice (route and command) |
| Background jobs honour the flag | covered | `systemCommand` wrapper, purge-only exception |
| Cross-module seam (`people.dutiesSwitch`) | covered | `di.ts` reads `readClubSettings().enabled` (switch-aware) |
| Tenant scope on settings | covered | `trustedScopeOf(ctx)`; no payload scope |
| Secrets in env examples | covered | `VEREINO_DUTIES` is a non-secret toggle, commented out |
| Rate limiting | not applicable | authenticated admin routes |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1229` — the daily eligibility report runs inside the same wrapper and sends notices to coordinators.
- Audit `packages/app/src/modules/duties/widgets/injection` for any read that skips `status` while the switch is off — the `/club` spot rule (ISSUE-483) is the only guard against refused reads there.
- `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-12-02-vereino-volunteer-duty-sign-up.md` — re-check Q-VD04's visibility rules once the lawyer answers and the switch turns on in production.

## PR #1289 — fix(foundation): keep platform password and role notices off e-mail (#1267)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A09. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1317` — the follow-up that adds the two security alerts.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/foundation/lib/platform-notification-channels.ts:16`

- Owner decision (#1267, option 2): the platform's `auth.password_reset.requested`/`completed` and `auth.role.assigned`/`revoked` notices lose the e-mail channel (they were English, "Open Mercato"-branded, with `/backend` links members cannot use). Security effect: a completed password reset no longer sends an out-of-band e-mail from the platform; the owner keeps only Vereino's own localized reset e-mail (before the reset) and the in-app notice (after). A takeover through a reset therefore leaves no e-mail trace for the account owner; acceptable as a decided trade-off, worth a Vereino-owned "your password was changed" e-mail later.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Phishing-like foreign-branded links to members | covered | removed by this PR |
| Loss of out-of-band security alert | risk surfaced (info) | entry above, owner decision |
| Registry change affecting other types | covered | only listed type ids touched, never an empty channel set |

**Next steps — go deeper**

- **[recommended]** Audit whether Vereino sends its own localized notice after a password change, e-mail change or second-factor change (ASVS V6.3 notification of account changes).
- `om-auto-sec-report-pr pr:1317` — the alert types added later.
- Audit `bootstrap-common.ts` registration order so a platform upgrade cannot re-register the types with e-mail after this filter.

## PR #1288 — fix(web_push): one-off clean-up of endpoints and keys in old audit entries (#1287)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A09. Deep vectors surfaced: none.
- Recommended next run: confirm on staging and production that `web_push audit-cleanup --apply` was run once (operator task, not code).

### [Info] A01 Broken Access Control — `packages/app/src/modules/web_push/services/audit-cleanup.ts:27`

- A shell-only, cross-tenant statement (approved exception, owner decision on #1260, listed in AGENTS.md): it matches `action_logs` rows by the unencrypted `resource_kind = 'web_push.subscription'` only, reads no row content, sets `command_payload` to null with `--apply`, and prints counts. Not reachable from a request; dry run by default; idempotent. Matching on the unencrypted column follows the lesson `action-log-columns-encrypted-at-rest`.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/web_push/cli.ts:52`

- The clean-up is effective only once an operator runs it per environment, and nothing records that it ran (it writes no action-log entry of its own). Until it runs, pre-#1271 entries keep endpoints and keys in encrypted-at-rest columns readable through the audit API by holders of audit access in that club. Consider recording the run in the deploy notes.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| System-scope read outside the approved list | covered | listed in AGENTS.md; counts only |
| SQL injection | covered | ORM `nativeUpdate` with fixed filter |
| Encrypted-column filtering | covered | filters on unencrypted `resource_kind` |
| Over-broad match deleting other audit data | covered | only `command_payload` nulled, only for the web_push resource kind |
| Request reachability | not applicable | shell CLI only |

**Next steps — go deeper**

- **[recommended]** Operator check: confirm the clean-up ran with `--apply` on every environment that held pre-#1271 entries (a dry run must report `withPayload: 0`).
- Audit backups taken before the clean-up: they still hold the old payloads until their retention ends.
- `om-auto-sec-report-pr pr:1271` — the forward fix.

## PR #1286 — fix(payments): order links place no order in a club made read-only by a lapsed pilot (#1282)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none (closes #1282, a gap left by #1233/#1255).
- Recommended next run: `om-auto-sec-report-pr pr:1286 --deep-scan` — list every other sessionless write (token links) and confirm each calls the public intake check.

### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/commands/orders.ts:149`

- **What:** place, change and cancel through a payment order link now inspect the link on a forked connection and call `assertClubTakesPublicData` for its tenant and organization before the write transaction (403 `club_unavailable`); an unknown, expired or used link falls through to the redemption's 404/410.
- **Why:** a sessionless credential no longer writes into a read-only or due-for-deletion club; the scope comes from the link row found by the approved token-hash lookup (D-024/D-026 "order links"), never from the payload; closes #1282.
- **Fix:** none needed.

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/lib/public-intake.ts:32`

- **What:** the check returns without refusing when the access-state service is not registered, and the inspect runs outside the write transaction, so a club that turns read-only between the check and the commit still takes that one write.
- **Why:** intended (the guard exists only while the lapse rule is on; the window is milliseconds and the actor is the family the link was sent to); no security impact beyond one late order.
- **Fix:** none needed; keep the fail-open documented next to the helper.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Public endpoint derives scope from token | covered | scope from the link row, approved lookup |
| Token spent only on redemption | covered | `inspect` spends nothing; redeem inside the transaction |
| TOCTOU check vs commit | covered | sub-second window, no money or data impact |
| 403 surfaced to the page | covered | `OWN_FORBIDDEN_HEADERS` on the link client |
| Raw token in audit log | covered | header comment and unchanged command log say no |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1286 --deep-scan` — enumerate every sessionless write path (personal links, public intakes) and confirm each calls `assertClubTakesPublicData` after narrowing.
- Audit `payments/services/order-links.ts` for expiry, single-use and revocation of order link tokens on campaign close.
- Audit the order-link routes for a per-token and per-address rate limit.

## PR #1283 — fix(ui): 44 px touch targets on sign-in, public sign-up consents and charge cards (#1268)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1472` — the sign-up form's consent links.

CSS and class-name changes on the sign-in page, the public sign-up consents, the TWA other-club link and the member charge cards. No logic, route, data or link target changed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Clickjacking / UI redress of consents | not applicable | sizes only |
| Link targets | covered | unchanged hrefs |
| Access control | not applicable | no server change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1472` — consent links on the public sign-up form.
- Audit the sign-in page's other-club link for an open redirect through `?club=`.
- `om-auto-sec-report-pr pr:1925` — framing seam (batch A sibling) relevant to UI redress on public forms.

## PR #1281 — fix(training): list outlines by session date and page through them on the phone (#1270)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1734` — the next change to this list (the `files` field) and the new file routes carry the real access surface of the outline area.

### [Info] A01 Broken Access Control — `packages/app/src/modules/training/api/shared.ts:112`

- **What:** the `sessionDate` order re-queries keys in `afterList` with the same `outlineListFilters` (record scope through `scopeWhere`) plus the factory's `ids` merge, the session's tenant and selected organization, and session dates through `activities.occurrenceFacts` in the trusted scope; the page is loaded with the same filters. No widening against the factory's own query. Covered.

### [Info] A04 Insecure Design — `packages/app/src/modules/training/api/shared.ts:138`

- **What:** each `sortField=sessionDate` request reads up to 5000 keys and their session facts before slicing one page (feature-gated `training.outlines.write`, own club only); a cost bound, not a data exposure.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Record scope on the re-ordered query | covered | same filters as the factory |
| Cross-module read (sessions) | covered | DI service in trusted scope |
| Injection through sort field | covered | enum in the list schema; mapped field |
| Pagination caps | covered | schema page size; 5000-key ceiling |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1734` — file routes added on top of this list.
- Audit other `afterList` hooks that re-query outside the factory for filter parity (`grep -rn afterList packages/app/src/modules`).

## PR #1272 — fix(club_core): cache and limit the club-slug lookup of assetlinks.json (#1261)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A01. Deep vectors surfaced: single cache bucket.
- Recommended next run: `om-auto-sec-report-pr pr:1249` — the two-bucket cache this route could reuse.

### [Info] A01 Broken Access Control — `packages/app/src/app/.well-known/assetlinks.json/route.ts:27`

- **What:** The route answers only the fixed statement or an empty 404/503 (`no-store`), runs the approved Q-GP04 `isKnownHost` yes/no lookup only on a cache miss and only while the client is under its limit (`packages/app/src/modules/club_core/services/asset-links-host.ts:186`), and narrows to no tenant.
- **Why:** Matches the AGENTS.md approval; the remaining oracle is "does this label name a live club", which the club's public page already reveals.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/services/asset-links-host.ts:149`

- **What:** Unlike the web app cache (#1249), this store uses one bucket for known and unknown labels (`maxEntries` only), so distinct made-up labels from many clients can push real clubs out of the cache.
- **Why:** Only extra lookups follow (each counted per client); no data exposure.
- **Fix:** Pass `maxUnknownEntries` as the web app cache does.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Per-client limit on lookups | covered | miss counted before the lookup |
| Cache poisoning across hosts | covered | key is the public slug, value yes/no |
| Unknown labels evicting known clubs | risk surfaced | info |
| Error answers leak detail | covered | empty body, error name logged only |
| Club enumeration oracle | covered | same information as the public page |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1249` — align this cache with the two-bucket design.
- `om-auto-sec-report-pr pr:1250` — what the statement trusts.
- Audit other `src/app` routes outside the proxy matcher (`.json`, `.txt` paths) for sessionless lookups without a limit.

## PR #1271 — fix(web_push): keep push endpoints and keys out of the audit log (#1260)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A09. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1288` — the clean-up of entries written before this fix.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/web_push/commands/subscriptions.ts:171`

- Fixes #1260: the subscribe and remove commands return `replayable: false`, so the command bus no longer stores their raw input (push endpoint, `p256dh`, `auth`) as `__redoInput` in `action_logs.command_payload`. Snapshots carry ids and booleans only. The preferences command keeps a redo input, but its input holds only categories and quiet hours (no personal data or secret). Old entries are handled by #1288.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets / capability URLs in audit payloads | covered | `replayable: false` on both commands |
| Personal data in snapshots | covered | user id, flags and device ids only |
| Other web_push commands with secret input | covered | preferences input carries no secret |

**Next steps — go deeper**

- **[recommended]** Repository-wide audit of command handlers whose input holds a token, key or free text about a person and that still keep a redo input (the AGENTS.md `replayable: false` rule; #1664 is the open people case).
- `om-auto-sec-report-pr pr:1288` — confirm the one-off clean-up reaches every pre-fix entry.

## PR #1254 — fix(ops): keep the Android club origins out of the public repository (#1241)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A01 Broken Access Control — `.github/workflows/android.yml:153`

- **What:** Closes #1241 (M-17): the club list moved to the `ANDROID_TRUSTED_ORIGINS` environment secret, written to a `umask 077` file and logged only as counts and a date; the signed bundle that embeds the origins is an artifact of a public repository readable by any signed-in GitHub user for one day (owner decision on the PR), and the published app carries the same list.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets in logs | covered | counts only; GitHub masks the secret |
| Keystore handling | covered | decoded into the work dir, removed on exit |
| Release trigger trust | covered | `workflow_dispatch` on `main` + environment |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1280 — fix(ui): sticky action bars sit on the member bottom navigation (#1266)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1559` — a member action on one of the touched pages.

Layout fix of sticky action bars across member pages (activities, enrolment, open events, payments, people, `packages/ui/src/member/member-shell.tsx`, `vereino-tokens.css`). No change to the actions, requests or data; the password and leave pages keep their flows.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Hidden or overlapping security controls | covered | bars move above the nav, no control removed |
| New API surface | not applicable | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1559` — the public switch added on the club event page.
- `om-auto-sec-report-pr pr:1479` — the attendance sticky bar.
- `om-auto-sec-report-pr pr:1324` — the sibling UI fix.

## PR #1258 — fix(deps): bump cross-spawn to 7.1.2 inside the range (#1257)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** Closes #1257 (`cross-spawn`, Windows-only advisory) with an in-range lockfile bump to 7.1.2; no Windows host runs Vereino, so it was not exploitable. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1256 — fix(deps): patch websocket-driver 0.8.1 to 0.8.3 inside the range (#1214)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A06. Deep vectors surfaced: none.
- Recommended next run: none for this unit — a lockfile-only bump with registry resolutions and checksums.

### [Info] A06 Vulnerable and Outdated Components — `yarn.lock`

- **What:** Closes the advisory tracked in #1214 (`websocket-driver` via `firebase-admin`, push notifications channel) with an in-range lockfile bump to 0.8.3. Every changed entry resolves from the npm registry (`@npm:`), carries a `checksum` where the entry is new, and adds no workspace, git or URL source; Renovate's 5-day `minimumReleaseAge` (`renovate.json:16`) and Yarn's `npmMinimalAgeGate: 5d` (`.yarnrc.yml`) apply and `automerge` is off (`renovate.json:19`).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dependencies pinned in lockfiles | covered | registry resolutions with checksums |
| Untrusted install-time scripts | covered | no new build script or source type in the diff |
| Dependency confusion | covered | public `@ai-sdk`/registry packages only; no internal scope |
| Bot-driven update drift reviewed | covered | no automerge; merge train runs the full suite on the batch |

**Next steps — go deeper**

- **[recommended]** Audit which runtime path loads the AI SDK provider packages (platform `ai_assistant`) and whether a provider key is configured on any host — an unused provider package is attack surface with no benefit.

## PR #1255 — fix(pilot_register): a lapsed club keeps GDPR rights open and refuses public intake (#1233)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A01. Deep vectors surfaced: none live.
- Recommended next run: `om-auto-sec-report-pr pr:1613 --deep-scan` — the guards now live in `club_core` and cover only the "new person's data" intakes.

### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/lib/public-intake.ts:28`

- **What:** Fix of security report M-1/M-2 (#1233): the public intakes that take a new person's data (section applications, open event entries, facility requests and their confirmations; order links since #1282, `packages/app/src/modules/payments/commands/orders.ts:154`) call `assertClubTakesPublicData` after they have narrowed to the slug's or token's club, and the optional service (now `clubCore.publicIntake`) refuses a restricted club with 403 `club_unavailable`, reading only that club's row. The seam is inert while restrictions are off.
- **Why:** The fix addresses the reported weakness; it is live on `main` (moved to `club_core` in #1613).

### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/lib/access-guards.ts:17`

- **What:** The data-subject-rights allow-list opens, during a restriction, the person update (`people.persons.update`) and erasure commands alongside the member's own rights; each command keeps its own feature, grant and scope checks, and the API guard still refuses users without `club_admin` outside the member rights routes.
- **Why:** In a read-only club the administrator can still edit any person record, not only rectify on request; this is the intended GDPR trade-off, inside the club's own scope.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Public intake into a restricted club | covered | all four new-person intakes call the guard |
| Scope of the intake check | covered | narrowed club only |
| GDPR rights blocked by the lapse | covered | rights commands, routes and pages open |
| Over-broad rights allow-list | risk surfaced | info: full person update for the administrator |
| Error code leaks club state | covered | generic `club_unavailable` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1613 --deep-scan` — other sessionless writes (token links) into a read-only club.
- `om-auto-sec-report-pr pr:1534` — the state the guard reads.
- Audit new public intakes added after #1255 (for example declarations, lifts offers) for a missing `assertClubTakesPublicData` call.

## PR #1253 — fix(ci): clean Docker state after bot-branch jobs and pin integration images (#1238)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A08. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A08 Software and Data Integrity Failures — `packages/app/scripts/vereino-ephemeral.mjs:33`

- **What:** Closes #1238 (security M-12): the integration PostgreSQL and Ryuk images are pinned by digest, and a root-owned job-completed hook removes what a dependency-bot job left in the shared daemon; since PR #1603 bot jobs no longer reach the self-hosted runners, so the hook is defence in depth.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Image provenance (test images) | covered | digest pins |
| Cross-job cache/image poisoning | covered | bot jobs cleaned, now kept off the host |

**Next steps — go deeper**

- **[recommended]** None beyond the PR #1337 fragment.

## PR #1252 — fix(enrolment): confirm a reused guardian of a new child (#1234)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04, A07. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1252 --deep-scan` — the other paths that attach a person to an existing guardian (invitation links, account links).

### [Info] A04 Insecure Design — `packages/app/src/modules/enrolment/lib/accept.ts:83`

- **What:** Fixes security finding M-4 (#1234, closed): a new child attached to a reused guardian now needs the decider's explicit confirmation (`confirmNewGuardian`, 409 `guardian_confirmation_required`) unless the typed guardian e-mail equals the address the club holds; the check is on the server in the accept command, not only in the sheet.
- **Why:** Stops an applicant who knows an adult's name and phone from making a stranger a child's guardian and payer with one click.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/enrolment/commands/accept.ts:237`

- **What:** The e-mail-match exemption is sound only because an application is decidable only after its confirmation link, sent to the typed address, was redeemed (`isDecidableState` excludes `unconfirmed`); the holder of the stored address therefore proved control of it.
- **Why:** If a future flow made unconfirmed applications decidable (e.g. staff entry on the phone), the exemption would no longer prove anything.
- **Fix:** Keep the dependency explicit: a comment or a test that a staff-created application without confirmation still asks for the guardian confirmation.
- **Apply elsewhere:**
  - None found

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Account takeover by attaching a child to someone else's account | covered | server-side confirmation unless the confirmed address matches |
| Server vs UI enforcement | covered | 409 from the command |
| Invitation at the stored address (#1053) | covered | stored e-mail reused for the invitee |
| Account existence disclosure to the applicant | covered | decision is staff-side only |
| Audit of the decision | covered | unchanged accept command log |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1252 --deep-scan` — look for other guardian-attaching paths (people invitation links, account_links merges) with the same name-and-phone match.
- Audit the duplicate-candidate reasons (`email`, `phone`, name/birth date) the accept sheet shows, for what a section coordinator learns about adults outside their section.
- `om-auto-sec-report-pr pr:1716` — staff entering declarations on the phone for reused persons.

## PR #1251 — docs(open_events): record M-6 accepted risk in the spec's Abuse section (#1242)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1251` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `accepted risk M-6 (open_events)`
- Records the owner's accepted risk that unconfirmed public sign-up entries count against the 300-entry cap (fill-up denial of service for one event; honeypot, per-IP and per-e-mail limits make it slow, the cap frees itself in 24 hours). Already tracked (#1242, #1223); the mitigation direction (count only confirmed entries, separate smaller cap) is stated. Publishing an accepted low-severity abuse path is acceptable here as it is an availability nuisance, not a data exposure.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1250 — fix(club_core): asset links trust only the Play app signing certificate (#1239)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A05. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1272` — the code path that serves this statement on club hosts.

### [Info] A05 Security Misconfiguration — `packages/app/src/modules/club_core/lib/store-app.ts:133`

- **What:** Fix of security report M-14 (#1239): the env examples, runbook, key inventory and DD-GP03 now tell production to list only the Play app signing fingerprint; the code still accepts a comma-separated list (staging needs its own key) and nothing checks the production value.
- **Why:** If the live production variable still carries the upload key's fingerprint, an APK signed with a leaked upload key would be a verified handler of every club origin; the PR's run log leaves the live check to the operator.
- **Fix:** Confirm the production value once; optionally warn at boot when production lists more than one fingerprint.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Signing-key trust scope | covered | docs and examples fixed |
| Fingerprint format validation | covered | strict SHA-256 hex pairs |
| Production value enforced | inconclusive (next step) | operator check, outside the repository |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1272` — the sessionless route that serves the statement.
- Operator check: verify the live `VEREINO_ANDROID_CERT_SHA256` lists one fingerprint (no repository change needed).
- Audit `docs/ops/android-release.md` for upload-key storage and rotation.

## PR #1249 — fix(club_core): per-client limit and own bucket for unknown club-slug lookups (#1235)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: limiter fails open by design.
- Recommended next run: `om-auto-sec-report-pr pr:1298` — the host-club cache added later deliberately has no per-client limit.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/lib/slug-cache.ts:93`

- **What:** Fix of security report M-5 (#1235): slugs that name no club live in their own bucket of 100, so a flood of made-up labels can only evict other unknown labels, never a real club; every cache miss of the web app identity counts against 60 lookups per minute per client (`packages/app/src/modules/club_core/services/web-app-club.ts:44`). Only public values (name, colour, logo id of a publishing club) are cached under the globally unique slug.
- **Why:** The fix addresses the reported weakness; it is live on `main`.

### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/services/web-app-club.ts:72`

- **What:** The limiter fails open (an error counting the client lets the lookup run), and the client key is the proxy-derived IP, so many addresses still cause many lookups.
- **Why:** Consistent with every other sessionless route and backed by the edge limits of #739; residual cost only, no data.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cache eviction of real clubs by unknown slugs | covered | separate unknown bucket |
| Per-client limit on lookups | covered | 60/min on misses only |
| Cache key includes scope | covered | globally unique public slug, public values only |
| Rate-limit identifier behind a proxy | covered | `trustProxyDepth` as the API dispatcher |
| Limiter failure | risk surfaced | info: fails open |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1298` — the host-club cache holds tenant ids and has no per-client limit.
- `om-auto-sec-report-pr pr:1272` — the asset-links cache uses one bucket for known and unknown slugs.
- Audit every sessionless route outside `/api` for a slug lookup without the cache (lesson `sessionless-reads-outside-api-cache-the-slug-lookup`).

## PR #1247 — fix(web_push): cap push devices per user and drop dead keys sooner (#1236)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 3 findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: none needed; this PR closes the M-7 finding of the 2026-11-29 report (#1236).

### [Nit] A04 Insecure Design — `packages/app/src/modules/web_push/commands/subscriptions.ts:79`

- **What:** the device cap is enforced by a read-then-delete after the insert, outside any lock on the user's rows, so two concurrent subscribes of the same user can each count the other's row as not yet present and leave the user one or two devices above `MAX_DEVICES_PER_USER` until their next subscribe.
- **Why:** the overshoot is bounded by the number of parallel requests a signed-in user sends and is corrected on the next subscribe; it only slightly raises the per-notification fan-out the cap is meant to bound.
- **Fix:** acceptable as is; if a hard bound is wanted, take a per-user advisory lock (or `select … for update` on the preference row) around insert and trim.
- **Apply elsewhere:**
  - None found

### [Info] A04 Insecure Design — `packages/app/src/modules/web_push/lib/delivery-rules.ts:104`

- Fixes #1236 (security report M-7): at most 10 devices per user per club, the longest-unconfirmed dropped first, never the new one; each drop emits `web_push.subscription.removed` and the action log records ids only. Unusable P-256 keys are refused at subscribe (`isUsablePublicKey`, `lib/subscription-input.ts`) and a stored one settles `gone` and is deleted at send; every other send refusal now counts toward the daily failure cleanup instead of waiting 60 days. An instance-wide refusal (VAPID keys) is deliberately not treated as a dead device, so a misconfiguration cannot wipe every subscription.

### [Info] A01 Broken Access Control — `packages/app/src/modules/web_push/commands/subscriptions.ts:131`

- Design note (pre-existing, unchanged): a subscribe whose endpoint already belongs to another user of the same club moves that row to the caller (shared device). Scope is the session's (`trustedScopeOf`), the lookup is by endpoint hash inside that scope, and an endpoint is an unguessable capability URL, so a member cannot take over another member's device without already holding its endpoint and keys.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Resource exhaustion through unbounded subscriptions | covered | cap of 10, dropped rows deleted in scope |
| Concurrency on the cap | risk surfaced | nit above, bounded overshoot |
| Scope on subscription reads/writes | covered | `trustedScopeOf` + `auth.sub` on every query |
| Secrets in audit log | covered | ids only; `replayable: false` since #1271 |
| Fail-closed on instance-wide send faults | covered | `request_invalid` never deletes devices |
| SSRF through endpoint | covered | unchanged push-service allow-list (`lib/endpoint-allow-list.ts`) |

**Next steps — go deeper**

- **[recommended]** Audit the daily cleanup job's failure rule (5 failures over 3 days) for a push-service outage that could count every device as failed and delete them all.
- Audit `POST /api/web_push/subscriptions` for a per-user rate limit: each call runs an ECDH key generation (`isUsablePublicKey`).
- `om-auto-sec-report-pr pr:1271` — the audit-log half of the same report.

## PR #1248 — fix(ops): keep the staging backup key out of the agents' account (#1240)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 1 .ai/tmp/om-auto-sec-report-pr/withheld/pr-1248-2026-12-25.md -->

- 2 findings: 0 blocker, 0 major, 1 minor, 0 nit, 1 info; 1 withheld.
- Top OWASP categories: A02. Deep vectors surfaced: withheld.
- Recommended next run: a private follow-up with the owner on the withheld item.

### [Minor] A02 Cryptographic Failures — withheld

Details withheld for private disclosure: this weakness is live on the base branch. No location is published until it is fixed.

### [Info] A02 Cryptographic Failures — `scripts/backup-restore.mjs:216`

- **What:** The restore refuses an identity file with any group or other permission bit before it contacts the bucket, and the drill tests run the restore as the file's owner.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Withheld vector | risk surfaced | withheld |
| Key file permissions | covered | refusal of group/other-readable identity |

**Next steps — go deeper**

- **[recommended]** Owner follow-up on the withheld item (private).

## PR #1246 — fix(duties): an unknown birth date never counts as an adult (#1237)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: fail-open minor rule elsewhere (different context).
- Recommended next run: Audit the remaining minor rules (`packages/core/src/audience.ts`, `people/lib/departure-rules.ts`) — they still treat an unknown birth date as an adult.

### [Nit] A04 Insecure Design — `packages/core/src/audience.ts:94`

- **What:** The shared audience composer still treats a contact with no birth date as an adult (`isMinor` returns false without a birth date), so a minor whose birth date the club never recorded is addressed directly instead of through the guardian rule; #1237 moved duties, lifts and activities to the fail-closed `countsAsMinorOn` but left this one, documented as "the club records it for every minor".
- **Why:** Inconsistent minors protection: the one rule the PR introduces ("an unknown age never counts as an adult") does not hold for club messaging; consequence limited to a club's own data-entry gap, no outside actor.
- **Fix:** Decide per context and either switch to `countsAsMinorOn` or record the deliberate exception next to the rule in the spec.
- **Apply elsewhere:**
  - `packages/app/src/modules/people/lib/departure-rules.ts:201` — same pattern, different context — worth a look — a person without a birth date may file their own departure request.

### [Info] A04 Insecure Design — `packages/core/src/account-policy.ts:30`

- **What:** New `countsAsMinorOn` makes an unknown birth date fail closed for duties eligibility, lift offers and activities policy/cancellation audiences (`duties/services/session.ts:81`, `lifts/services/session.ts`, `activities/lib/policy.ts`, `activities/lib/activities-rules.ts`), with unit tests for null, undefined and empty.
- **Why:** Closes Security M-8 (#1237): a minor without a recorded birth date can no longer act as an adult volunteer or driver.
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Fail-closed age decision | covered | duties, lifts, activities use `countsAsMinorOn` |
| Same rule elsewhere | risk surfaced | audience composer and departure requests still fail open (nit) |
| Tenant scope | not applicable | pure functions only |

**Next steps — go deeper**

- **[recommended]** Audit the remaining minor rules (`packages/core/src/audience.ts`, `packages/app/src/modules/people/lib/departure-rules.ts`, `packages/app/src/modules/payments/lib/charge-plan.ts`) — one written rule per context for an unknown birth date.
- `om-auto-sec-report-pr pr:1229` — the eligibility report now reports adult participants without a birth date as ineligible; check the notice wording does not name them.

## PR #1293 — fix(account_links): require the target club's e-mail code on every cross-club step
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Top OWASP categories: A07. Deep vectors surfaced: none open; the PR closes the high finding tracked as #1222 (W-3).
- Recommended next run: `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md` — re-walk every cross-club step (link, switch, merge, unlink, social sign-in, password sync) against the "proof per cross-club step" rule now in the spec.

This unit is the fix of #1222. Every path that issues a session into a linked club's user from another club now goes through the staff second-factor gate with `stepUp`: the platform session created by the handler is never returned; the gate ends it on every refusal (fail closed), e-mails a one-time code to the target club user's own login address, and answers only a provisional token (HttpOnly, `no-store`). A grep of `issueUserSession`/`setSessionCookies` callers on `main` shows no other cross-club issuer.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/account_links/services/redeem.ts:136`

- The `link` and `switch` redeem always asks the target club's e-mail code (`{ stepUp: true }`), whatever the person's roles; the existing failure cap, challenge limit and resend rules of the staff gate apply unchanged. Fixes #1222.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/api/identity/round-trip.ts:108`

- A social sign-in that matched another linked club's identity link (`viaLinkedClub`) is no longer accepted as a proof for this club: it goes through the same step-up code, and a user holding the second-factor requirement keeps the Google rule (`second_factor_use_google`). Covered.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/services/second-factor/gate.ts:155`

- `stepUp` only widens who is challenged (`!required && !options.stepUp`); the Google-only rule stays limited to required users (`required && googleEnabled()`, line 167), so a step-up never weakens a staff user's path. Covered.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/account_links/commands/password.ts:58`

- The password sync to a linked club now also requires equal login e-mail hashes on both users (`sameLoginEmail`), so after either side changes its login e-mail a password change no longer propagates — the comparison the link made (BR-GA5) holds for the whole life of the link. Covered.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Step-up / sudo challenge tied to the right scope | covered | challenge marker carries user, session, tenant and organization of the target club |
| Replayable challenge | covered | hashed code, attempt counter, 24 h failure cap, provisional token TTL |
| Session fixation and rotation | covered | handler's platform session ended on refusal; final session issued only by `verify` |
| Provider sign-in through another club's link counted as proof | covered | `viaLinkedClub` always steps up |
| Magic link (handoff code) single use and host binding | covered | unchanged: hashed lookup, host club only, spent on redeem |
| Password sync after an e-mail change | covered | `sameLoginEmail` |
| Other cross-club session issuers | covered | grep of `issueUserSession` / `withSecondFactor` callers |
| Error shape leaks | covered | refusals use fixed codes; redirect to generic outcome paths |
| Code page query parameter | covered | `?step=club` only switches copy; no state from the query |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md` — re-walk every cross-club step against the per-step proof rule.
- Audit the merge and unlink commands (`account_links` phase 4) for whether a merge request across clubs needs the receiving club's own code as well.
- `om-auto-sec-report-pr pr:1293 --deep-scan` — check that every future session issuer must pass through the gate (a lint or a single entry point would make the rule structural).

## PR #1292 — fix(people): tighten who may take a guardian's invitation link
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 1 .ai/tmp/om-auto-sec-report-pr/withheld/pr-1292-2026-12-25.md -->

- 3 findings: 0 blocker, 0 major, 1 minor, 0 nit, 2 info; 1 withheld.
- Top OWASP categories: A04, A01, A07. Deep vectors surfaced: risk surfaced | withheld.
- Recommended next run: `om-auto-sec-report-pr pr:1292 --deep-scan` — the share-scope rule is reused by the bulk invitation paths of the same batch.

This PR is the fix of the high finding tracked in #1259 (W-4): a coach or coordinator now takes a guardian's personal link only when every active ward is in a live group within their reach, the guardian holds no participant membership and no staff role. The fix closes the reported case.

### [Minor] A04 Insecure Design — withheld

Details withheld for private disclosure: this weakness is live on the base branch. No location is published until it is fixed.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/people/api/invitations/[token]/start/route.ts:18`

- **What:** the sessionless start route keeps its per-IP limit (line 18) and per-token limit (line 30), answers one 410 for every invalid cause and sends `no-store`; the page `/club/i/:token*` gets `no-referrer` + `no-store` from `packages/app/next.config.ts:242` (#1064). The token is found by hash lookup (no secret comparison in code) and earlier links are revoked on reissue (`issueInvitationLink`, REQ-IL05). Unchanged by this PR; recorded as covered.

### [Info] A01 Broken Access Control — the `people` account commands

- **What:** the list of pending families, the single share command and (since #1856/#1865) the bulk paths all call the same share-scope decision, so list and link cannot disagree; a coach or coordinator refused answers 404 like an unknown id (D-034). Covered; the club administrator path is unchanged by design.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Server-side role/reach check on share | covered | command and list share one decision |
| Cross-club id answers 404 | covered | refused share answers 404 (IL-D04) |
| Token hash, expiry, revocation | covered | hash lookup, 7-day TTL, reissue revokes earlier links and started setup links (#1054) |
| Rate limit on sessionless start | covered | per IP and per token |
| no-store / no-referrer on token page | covered | `next.config.ts` (#1064) |
| Withheld vector | risk surfaced | withheld |
| Fail closed without `groups` module | covered | no groups → coach/coordinator refused |
| Personal data in audit `command_payload` | not applicable | input is a person id |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1292 --deep-scan` — re-check the share-scope decision end to end once the withheld finding is fixed.
- `om-auto-sec-report-pr pr:1865` — the coordinator's bulk invitation reuses the same decision at scale.
- Audit the guardian activation flow end to end (share → start → password setup) for what a staff member who activates a guardian's account keeps afterwards — the design accepts that a coach can open the link.

## PR #1232 — feat(account_links): "account linked" e-mail and export-club check in TEST-GA11 (#1220)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A07, A03. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1291` — the same redeem path gained the lapsed-club refusal.

### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/account_links/commands/memberships.ts:111`

- **What:** the new "account linked" e-mail is sent after the link command commits; the handoff is spent by one conditional update (`usedAt: null`, not expired, exactly one row) inside the command's transaction, so concurrent redeems cannot both succeed and the mail goes out once. The mail is a useful detection signal ("if you did not link these accounts, change your password"). Covered.

### [Info] A03 Injection — `packages/app/src/modules/account_links/services/mails.ts:132`

- **What:** `sendLinked` puts two club names (set by each club's administrator) in the subject and body; the body is React-rendered (escaped) and the mail goes to the joined club user's own address read in that club's scope; no code or token in it. A failed read for the mail is logged without the address and never fails the committed link. Covered.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Handoff single use / race | covered | conditional update in transaction |
| Mail recipient scope | covered | address read in the host club's scope |
| Mail content injection | covered | React body; names only |
| Secrets / personal data in logs | covered | warn logs carry no address or code |
| export-club coverage | covered | TEST-GA11 asserts the club tables export |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1291` — the lapsed-club guard added to the same link command.
- Audit the `account_links` mail sender for per-recipient rate limits on code e-mails (merge codes are sent synchronously on request).
- `om-auto-sec-report-pr pr:1667` — whether link/merge commands keep personal data out of `command_payload`.

## PR #1231 — test(open_events): back-office entries table and organiser_invalid (#1218)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — test-only: adds back-office table and refusal-code coverage for open events.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Weakened security assertion | covered | no refusal, isolation or leak assertion relaxed |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1230 — fix(ui): phone review of E36–E39 at 375 px — 44 px targets and switcher contrast (#1210)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1291` — the club switcher's server side.

CSS and class-name changes only (`globals.css`, club switcher, "All clubs" page, public header, public event view); no data flow, route, or authorization change.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Access control / data flow | not applicable | styling only |
| XSS via markup change | covered | no raw HTML introduced |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1291` — server-side reach of the club switcher's linked clubs.

## PR #1229 — feat(duties): daily job reports volunteers who lost eligibility (#1217)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 2 findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Top OWASP categories: A01, A09. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1290` — the switch wrapper this job runs in.

### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/services/reconcile.ts:265`

- **What:** `reportIneligibleVolunteers` runs in the daily club job with the sweep's trusted scope; every read (`DutySignup` by `scope`, `loadSession`/`loadClubEvent`, `slotCoordinators`) carries that scope, it reads only, changes no sign-up, returns early while duties are off, and notices go only to the slot's coordinators.
- **Why:** No cross-club reach and no automatic withdrawal a member could trigger by leaving a group.
- **Fix:** None needed.

### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/duties/i18n/en.json`

- **What:** The new `volunteer_ineligible` e-mail and notification name the duty and the slot, not the volunteer or the child, and are keyed once per sign-up (`sourceId` + `createdAt`) so the daily job does not repeat them.
- **Why:** Minimises personal data in outbound mail (the volunteer's name is seen only on the slot page by staff).
- **Fix:** None needed.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Background job scope | covered | trusted scope from `clubJobWorker`; no payload scope |
| Personal data in notices | covered | no person name in templates |
| Notification flooding | covered | one notice per sign-up |
| Tenant table list | not applicable | no new table |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1290` — confirm the daily job and its notices stay silent while the instance switch is off.
- Audit `packages/app/src/modules/duties/services/circle.ts` (`slotCoordinators`) — the recipient list decides who learns that a guardianship ended.

## PR #1228 — feat(web_push): club name in front of linked people's push titles (#1219)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: none (privacy design note). Deep vectors surfaced: none.
- Recommended next run: none needed for this unit; the push copy allow-list is covered by the web push spec review.

### [Info] Out of scope (not OWASP) — `packages/app/src/modules/web_push/lib/push-copy.ts:103`

- The club's short name now shows on the lock screen for people with linked accounts (D-054 §3). It is read only from the server-built `titleVariables.club` and only when the title key is the `WithClub` variant, then cleaned of control characters and capped at 24 characters (`cleanText`, `push-copy.ts:64`); the payload stays end-to-end encrypted. The residual effect is a deliberate privacy trade-off: a glance at the lock screen tells which club a person belongs to. No new route, table or scope path.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Free text or personal data reaching the lock screen | covered | closed per-type parameter list; club name only from the server-set variable |
| Control-character / log forging in push payload | covered | `cleanText` strips C0 controls |
| Cross-club data in a push | covered | `titleVariables` written by the recipient's own club notice |
| New routes / tables / scope | not applicable | none |

**Next steps — go deeper**

- **[recommended]** Audit every producer that sets `titleVariables.club` (guardian account spec phase 5) to confirm it is the recipient's own club's short name and never staff-typed text.
- Audit the push payload size cap (1 kB) against the longest catalog title with a club prefix in both locales.
- `om-auto-sec-report-pr pr:1660` — the next allow-list change in the window.

## PR #1227 — docs(specs): facility season rentals and renter billing (#1212)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1227` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `facility season rentals spec, Security section`
- Design reviewed: billing name, address, tax id and contact encrypted, the billing CSV generated on demand and never stored, a series bounded to 150 rentals in one transaction under the occupancy lock, the public form gains optional text fields under its existing rate limit, 404 for another club's ids. At implementation, escape CSV formula characters in the billing list.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1221 — feat(ops): notifications in the Android app, store listing and demo club runbook (#1194)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A07. Deep vectors surfaced: none.
- Recommended next run: none for this unit.

### [Info] A07 Identification and Authentication Failures — `docs/ops/demo-club.md:14`

- **What:** The Play review account is a guardian/coach of a fictional demo club on production with password-only sign-in (no staff second factor by design, no `club_admin`/treasurer); its password is kept only in password managers and Play Console, and the data-safety answers (`docs/store/google-play/data-safety.md`) match the documented controls (HTTPS, in-app and web account deletion, no sharing).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Shared review credentials | covered | lowest-privilege account in a fictional club |
| Privacy declarations vs implementation | covered | deletion routes exist (#1192) |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1203 — feat(people): self-service "Delete account" for the store app (#1192)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 4 findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Top OWASP categories: A07, A01. Deep vectors surfaced: no step-up before an irreversible self-service action.
- Recommended next run: `om-auto-sec-report-pr pr:1203 --deep-scan` — compare every irreversible self-service route for the same step-up rule.

### [Nit] A07 Identification and Authentication Failures — `packages/app/src/modules/people/api/me/account/route.ts:53`

- **What:** `DELETE /api/people/me/account` deletes the member's login after a typed confirmation phrase only; it asks for no password or second factor (no step-up).
- **Why:** an unattended or stolen session can delete the login (sessions, API tokens, social links and push subscriptions end); the damage is bounded because the person record stays with the club and the club can invite the person again, and the optional erasure request still goes to the club for a decision.
- **Fix:** consider the same recent-authentication check the e-mail change uses (ENG-Q-12, #737) before the deletion, or document the accepted risk in the Google Play spec.
- **Apply elsewhere:**
  - None found

### [Info] A01 Broken Access Control — the `people` account commands

- Scope is sound: tenant, organization, user and person come only from the session (`trustedScopeOf`, `loadOwnPersonLocked`); the body carries only the phrase and the tick; `authorizeScoped` allows the `self` kind only; blockers (last club administrator, cash held) are checked in the same transaction before the deletion.

### [Info] A04 Insecure Design — `packages/app/src/modules/people/services/account-limits.ts:1`

- Abuse controls present: 3 attempts per hour per tenant and person (`accountDeletionLimits`), `private, no-store` on both methods, session cookies cleared in the response; the cleanup reaches identity links, push subscriptions, `account_links` rows and calendar feeds through the `auth.user.deleted` / `people.person.account_closed` subscribers.

### [Info] A09 Security Logging and Monitoring Failures — the `people` account commands

- The audit entry carries ids and flags only (acting role, minor, erasure batch id); the raw input holds no personal data, and the command is not undoable.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope from session, not payload | covered | `api/me/account/route.ts:26` |
| Step-up before destructive action | risk surfaced | nit above |
| Rate limiting | covered | 3/hour per tenant and person |
| Session revocation after deletion | covered | `auth.users.delete` ends sessions and tokens; cookies cleared |
| CSRF on cookie-authenticated DELETE | covered | platform cross-site request check (#744) |
| Personal data in audit `command_payload` | covered | input is phrase and tick only |
| Cleanup of linked data | covered | identity, web push, account links, calendar feeds subscribers |
| Cache headers | covered | `private, no-store` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1203 --deep-scan` — check every irreversible self-service command for a consistent step-up rule.
- Audit the `account_links` cleanup after a self-deletion — confirm a lone membership row in another club is removed and no handoff code stays redeemable.
- Audit the `people.departure_request.created` path filed by a self-deletion — confirm the club's erasure decision cannot be bypassed by repeated deletions after re-invitation.

## PR #1225 — docs(qa): manual QA scenarios for everything merged since 2 December (#1211)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 0 findings: 0 blocker, 0 major, 0 minor, 0 nit, 0 info; 0 withheld.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none — QA scenarios document; it contains no credentials or real addresses (`.example` domains only) and its cross-club tries describe checks, not exploits.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets/personal data in docs | covered | none found |

**Next steps — go deeper**

- **[recommended]** None.

## PR #1224 — docs(specs): close out the E36–E40 specs against main (#1209)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1224` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `close-out of E36-E40 specs (14 files)`
- Status and criteria updates against main; docs only.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## PR #1213 — docs(specs): record owner decisions Q-GP08, Q-GP10 (#1194)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- 1 findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Top OWASP categories: A04. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr #1213` — only after the feature this document specifies is built; re-check the code against the design points above (docs-only PR, no code to analyse now).

### [Info] A04 Insecure Design — `owner decisions Q-GP08, Q-GP10`
- Google Play app decisions; wording only. The approved assetlinks and club-finder system-scope callers are already listed in `AGENTS.md`.

**Deep vectors — what was checked**

| Vector | Result |
|---|---|
| Secrets, tokens, credentials in the text | checked, none |
| Internal hostnames, IPs, personal data | checked, none (public domains and provider names only) |
| Scope, tokens, public surfaces, retention, abuse limits of the design | read where the document sets them; see entries |

**Next steps — go deeper**
1. [recommended] Re-run the analysis on the implementing PR and compare it with this design.

## Appendix — queue

Batches: A club_core and pilot_register · B people and account_links · C1/C2 activities · D payments and facilities · E foundation, web_push, communication, app shell · F training, club_documents, groups, enrolment, lifts, duties · G ops, CI, scripts, shared packages, tests · H docs-only.

Carried over (not re-analysed): #1188, #1189, #1190, #1196, #1197, #1198, #1199, #1200, #1201, #1202, #1204, #1205, #1206. Excluded: #1226 (previous security report).

| Unit | Batch | Command | Status | Withheld |
|---|---|---|---|---|
| #1935 | B | `om-auto-sec-report-pr pr:1935 --base main --slug pr-1935` | complete | 0 |
| #1943 | C1 | `om-auto-sec-report-pr pr:1943 --base main --slug pr-1943` | complete | 0 |
| #1942 | E | `om-auto-sec-report-pr pr:1942 --base main --slug pr-1942` | complete | 0 |
| #1941 | G | `om-auto-sec-report-pr pr:1941 --base main --slug pr-1941` | complete | 0 |
| #1933 | C1 | `om-auto-sec-report-pr pr:1933 --base main --slug pr-1933` | complete | 0 |
| #1938 | B | `om-auto-sec-report-pr pr:1938 --base main --slug pr-1938` | complete | 0 |
| #1921 | B | `om-auto-sec-report-pr pr:1921 --base main --slug pr-1921` | complete | 0 |
| #1929 | G | `om-auto-sec-report-pr pr:1929 --base main --slug pr-1929` | complete | 0 |
| #1906 | E | `om-auto-sec-report-pr pr:1906 --base main --slug pr-1906` | complete | 1 |
| #1931 | C1 | `om-auto-sec-report-pr pr:1931 --base main --slug pr-1931` | complete | 0 |
| #1923 | F | `om-auto-sec-report-pr pr:1923 --base main --slug pr-1923` | complete | 0 |
| #1920 | F | `om-auto-sec-report-pr pr:1920 --base main --slug pr-1920` | complete | 0 |
| #1925 | A | `om-auto-sec-report-pr pr:1925 --base main --slug pr-1925` | complete | 0 |
| #1918 | C1 | `om-auto-sec-report-pr pr:1918 --base main --slug pr-1918` | complete | 0 |
| #1924 | G | `om-auto-sec-report-pr pr:1924 --base main --slug pr-1924` | complete | 0 |
| #1922 | B | `om-auto-sec-report-pr pr:1922 --base main --slug pr-1922` | complete | 0 |
| #1915 | F | `om-auto-sec-report-pr pr:1915 --base main --slug pr-1915` | complete | 0 |
| #1889 | A | `om-auto-sec-report-pr pr:1889 --base main --slug pr-1889` | complete | 0 |
| #1919 | B | `om-auto-sec-report-pr pr:1919 --base main --slug pr-1919` | complete | 0 |
| #1917 | F | `om-auto-sec-report-pr pr:1917 --base main --slug pr-1917` | complete | 0 |
| #1916 | C1 | `om-auto-sec-report-pr pr:1916 --base main --slug pr-1916` | complete | 0 |
| #1914 | C1 | `om-auto-sec-report-pr pr:1914 --base main --slug pr-1914` | complete | 0 |
| #1913 | A | `om-auto-sec-report-pr pr:1913 --base main --slug pr-1913` | complete | 0 |
| #1890 | A | `om-auto-sec-report-pr pr:1890 --base main --slug pr-1890` | complete | 0 |
| #1912 | H | `om-auto-sec-report-pr pr:1912 --base main --slug pr-1912` | complete | 0 |
| #1905 | A | `om-auto-sec-report-pr pr:1905 --base main --slug pr-1905` | complete | 0 |
| #1904 | E | `om-auto-sec-report-pr pr:1904 --base main --slug pr-1904` | complete | 0 |
| #1887 | H | `om-auto-sec-report-pr pr:1887 --base main --slug pr-1887` | complete | 0 |
| #1862 | C1 | `om-auto-sec-report-pr pr:1862 --base main --slug pr-1862` | complete | 0 |
| #1898 | D | `om-auto-sec-report-pr pr:1898 --base main --slug pr-1898` | complete | 0 |
| #1886 | H | `om-auto-sec-report-pr pr:1886 --base main --slug pr-1886` | complete | 0 |
| #1885 | H | `om-auto-sec-report-pr pr:1885 --base main --slug pr-1885` | complete | 0 |
| #1882 | C1 | `om-auto-sec-report-pr pr:1882 --base main --slug pr-1882` | complete | 0 |
| #1865 | B | `om-auto-sec-report-pr pr:1865 --base main --slug pr-1865` | complete | 0 |
| #1881 | G | `om-auto-sec-report-pr pr:1881 --base main --slug pr-1881` | complete | 0 |
| #1871 | G | `om-auto-sec-report-pr pr:1871 --base main --slug pr-1871` | complete | 0 |
| #1888 | B | `om-auto-sec-report-pr pr:1888 --base main --slug pr-1888` | complete | 0 |
| #1884 | B | `om-auto-sec-report-pr pr:1884 --base main --slug pr-1884` | complete | 0 |
| #1883 | C1 | `om-auto-sec-report-pr pr:1883 --base main --slug pr-1883` | complete | 0 |
| #1864 | B | `om-auto-sec-report-pr pr:1864 --base main --slug pr-1864` | complete | 0 |
| #1869 | C1 | `om-auto-sec-report-pr pr:1869 --base main --slug pr-1869` | complete | 0 |
| #1866 | B | `om-auto-sec-report-pr pr:1866 --base main --slug pr-1866` | complete | 0 |
| #1863 | E | `om-auto-sec-report-pr pr:1863 --base main --slug pr-1863` | complete | 0 |
| #1836 | G | `om-auto-sec-report-pr pr:1836 --base main --slug pr-1836` | complete | 0 |
| #1856 | B | `om-auto-sec-report-pr pr:1856 --base main --slug pr-1856` | complete | 0 |
| #1854 | A | `om-auto-sec-report-pr pr:1854 --base main --slug pr-1854` | complete | 0 |
| #1858 | G | `om-auto-sec-report-pr pr:1858 --base main --slug pr-1858` | complete | 0 |
| #1855 | C1 | `om-auto-sec-report-pr pr:1855 --base main --slug pr-1855` | complete | 0 |
| #1861 | H | `om-auto-sec-report-pr pr:1861 --base main --slug pr-1861` | complete | 0 |
| #1851 | G | `om-auto-sec-report-pr pr:1851 --base main --slug pr-1851` | complete | 0 |
| #1850 | G | `om-auto-sec-report-pr pr:1850 --base main --slug pr-1850` | complete | 0 |
| #1839 | H | `om-auto-sec-report-pr pr:1839 --base main --slug pr-1839` | complete | 0 |
| #1835 | G | `om-auto-sec-report-pr pr:1835 --base main --slug pr-1835` | complete | 0 |
| #1833 | G | `om-auto-sec-report-pr pr:1833 --base main --slug pr-1833` | complete | 0 |
| #1828 | B | `om-auto-sec-report-pr pr:1828 --base main --slug pr-1828` | complete | 0 |
| #1842 | H | `om-auto-sec-report-pr pr:1842 --base main --slug pr-1842` | complete | 0 |
| #1841 | H | `om-auto-sec-report-pr pr:1841 --base main --slug pr-1841` | complete | 0 |
| #1829 | C1 | `om-auto-sec-report-pr pr:1829 --base main --slug pr-1829` | complete | 0 |
| #1834 | G | `om-auto-sec-report-pr pr:1834 --base main --slug pr-1834` | complete | 0 |
| #1832 | G | `om-auto-sec-report-pr pr:1832 --base main --slug pr-1832` | complete | 0 |
| #1830 | C1 | `om-auto-sec-report-pr pr:1830 --base main --slug pr-1830` | complete | 0 |
| #1831 | G | `om-auto-sec-report-pr pr:1831 --base main --slug pr-1831` | complete | 0 |
| #1817 | C1 | `om-auto-sec-report-pr pr:1817 --base main --slug pr-1817` | complete | 0 |
| #1816 | E | `om-auto-sec-report-pr pr:1816 --base main --slug pr-1816` | complete | 0 |
| #1823 | E | `om-auto-sec-report-pr pr:1823 --base main --slug pr-1823` | complete | 0 |
| #1825 | E | `om-auto-sec-report-pr pr:1825 --base main --slug pr-1825` | complete | 0 |
| #1815 | D | `om-auto-sec-report-pr pr:1815 --base main --slug pr-1815` | complete | 0 |
| #1811 | D | `om-auto-sec-report-pr pr:1811 --base main --slug pr-1811` | complete | 0 |
| #1809 | A | `om-auto-sec-report-pr pr:1809 --base main --slug pr-1809` | complete | 0 |
| #1824 | H | `om-auto-sec-report-pr pr:1824 --base main --slug pr-1824` | complete | 0 |
| #1807 | A | `om-auto-sec-report-pr pr:1807 --base main --slug pr-1807` | complete | 0 |
| #1806 | C1 | `om-auto-sec-report-pr pr:1806 --base main --slug pr-1806` | complete | 0 |
| #1805 | C1 | `om-auto-sec-report-pr pr:1805 --base main --slug pr-1805` | complete | 0 |
| #1820 | B | `om-auto-sec-report-pr pr:1820 --base main --slug pr-1820` | complete | 0 |
| #1794 | H | `om-auto-sec-report-pr pr:1794 --base main --slug pr-1794` | complete | 0 |
| #1793 | H | `om-auto-sec-report-pr pr:1793 --base main --slug pr-1793` | complete | 0 |
| #1792 | H | `om-auto-sec-report-pr pr:1792 --base main --slug pr-1792` | complete | 0 |
| #1791 | H | `om-auto-sec-report-pr pr:1791 --base main --slug pr-1791` | complete | 0 |
| #1790 | C1 | `om-auto-sec-report-pr pr:1790 --base main --slug pr-1790` | complete | 0 |
| #1788 | H | `om-auto-sec-report-pr pr:1788 --base main --slug pr-1788` | complete | 0 |
| #1821 | C1 | `om-auto-sec-report-pr pr:1821 --base main --slug pr-1821` | complete | 0 |
| #1813 | D | `om-auto-sec-report-pr pr:1813 --base main --slug pr-1813` | complete | 0 |
| #1812 | B | `om-auto-sec-report-pr pr:1812 --base main --slug pr-1812` | complete | 0 |
| #1819 | E | `om-auto-sec-report-pr pr:1819 --base main --slug pr-1819` | complete | 0 |
| #1810 | C1 | `om-auto-sec-report-pr pr:1810 --base main --slug pr-1810` | complete | 0 |
| #1818 | E | `om-auto-sec-report-pr pr:1818 --base main --slug pr-1818` | complete | 0 |
| #1814 | B | `om-auto-sec-report-pr pr:1814 --base main --slug pr-1814` | complete | 0 |
| #1787 | H | `om-auto-sec-report-pr pr:1787 --base main --slug pr-1787` | complete | 0 |
| #1808 | H | `om-auto-sec-report-pr pr:1808 --base main --slug pr-1808` | complete | 0 |
| #1804 | H | `om-auto-sec-report-pr pr:1804 --base main --slug pr-1804` | complete | 0 |
| #1789 | G | `om-auto-sec-report-pr pr:1789 --base main --slug pr-1789` | complete | 0 |
| #1786 | H | `om-auto-sec-report-pr pr:1786 --base main --slug pr-1786` | complete | 0 |
| #1785 | H | `om-auto-sec-report-pr pr:1785 --base main --slug pr-1785` | complete | 0 |
| #1784 | H | `om-auto-sec-report-pr pr:1784 --base main --slug pr-1784` | complete | 0 |
| #1783 | H | `om-auto-sec-report-pr pr:1783 --base main --slug pr-1783` | complete | 0 |
| #1753 | A | `om-auto-sec-report-pr pr:1753 --base main --slug pr-1753` | complete | 0 |
| #1782 | H | `om-auto-sec-report-pr pr:1782 --base main --slug pr-1782` | complete | 0 |
| #1755 | G | `om-auto-sec-report-pr pr:1755 --base main --slug pr-1755` | complete | 0 |
| #1751 | G | `om-auto-sec-report-pr pr:1751 --base main --slug pr-1751` | complete | 0 |
| #1752 | H | `om-auto-sec-report-pr pr:1752 --base main --slug pr-1752` | complete | 0 |
| #1749 | H | `om-auto-sec-report-pr pr:1749 --base main --slug pr-1749` | complete | 0 |
| #1748 | F | `om-auto-sec-report-pr pr:1748 --base main --slug pr-1748` | complete | 0 |
| #1747 | F | `om-auto-sec-report-pr pr:1747 --base main --slug pr-1747` | complete | 0 |
| #1745 | E | `om-auto-sec-report-pr pr:1745 --base main --slug pr-1745` | complete | 0 |
| #1746 | F | `om-auto-sec-report-pr pr:1746 --base main --slug pr-1746` | complete | 0 |
| #1735 | F | `om-auto-sec-report-pr pr:1735 --base main --slug pr-1735` | complete | 0 |
| #1742 | A | `om-auto-sec-report-pr pr:1742 --base main --slug pr-1742` | complete | 0 |
| #1739 | E | `om-auto-sec-report-pr pr:1739 --base main --slug pr-1739` | complete | 0 |
| #1741 | H | `om-auto-sec-report-pr pr:1741 --base main --slug pr-1741` | complete | 0 |
| #1737 | F | `om-auto-sec-report-pr pr:1737 --base main --slug pr-1737` | complete | 0 |
| #1722 | F | `om-auto-sec-report-pr pr:1722 --base main --slug pr-1722` | complete | 0 |
| #1734 | F | `om-auto-sec-report-pr pr:1734 --base main --slug pr-1734` | complete | 0 |
| #1731 | H | `om-auto-sec-report-pr pr:1731 --base main --slug pr-1731` | complete | 0 |
| #1719 | H | `om-auto-sec-report-pr pr:1719 --base main --slug pr-1719` | complete | 0 |
| #1725 | F | `om-auto-sec-report-pr pr:1725 --base main --slug pr-1725` | complete | 0 |
| #1715 | C1 | `om-auto-sec-report-pr pr:1715 --base main --slug pr-1715` | complete | 0 |
| #1730 | G | `om-auto-sec-report-pr pr:1730 --base main --slug pr-1730` | complete | 0 |
| #1728 | B | `om-auto-sec-report-pr pr:1728 --base main --slug pr-1728` | complete | 0 |
| #1721 | D | `om-auto-sec-report-pr pr:1721 --base main --slug pr-1721` | complete | 0 |
| #1720 | B | `om-auto-sec-report-pr pr:1720 --base main --slug pr-1720` | complete | 0 |
| #1712 | H | `om-auto-sec-report-pr pr:1712 --base main --slug pr-1712` | complete | 0 |
| #1726 | C1 | `om-auto-sec-report-pr pr:1726 --base main --slug pr-1726` | complete | 0 |
| #1709 | F | `om-auto-sec-report-pr pr:1709 --base main --slug pr-1709` | complete | 0 |
| #1716 | F | `om-auto-sec-report-pr pr:1716 --base main --slug pr-1716` | complete | 0 |
| #1714 | C1 | `om-auto-sec-report-pr pr:1714 --base main --slug pr-1714` | complete | 0 |
| #1713 | G | `om-auto-sec-report-pr pr:1713 --base main --slug pr-1713` | complete | 0 |
| #1711 | D | `om-auto-sec-report-pr pr:1711 --base main --slug pr-1711` | complete | 0 |
| #1704 | F | `om-auto-sec-report-pr pr:1704 --base main --slug pr-1704` | complete | 0 |
| #1708 | C1 | `om-auto-sec-report-pr pr:1708 --base main --slug pr-1708` | complete | 0 |
| #1702 | B | `om-auto-sec-report-pr pr:1702 --base main --slug pr-1702` | complete | 0 |
| #1703 | A | `om-auto-sec-report-pr pr:1703 --base main --slug pr-1703` | complete | 0 |
| #1692 | H | `om-auto-sec-report-pr pr:1692 --base main --slug pr-1692` | complete | 0 |
| #1685 | E | `om-auto-sec-report-pr pr:1685 --base main --slug pr-1685` | complete | 0 |
| #1701 | F | `om-auto-sec-report-pr pr:1701 --base main --slug pr-1701` | complete | 0 |
| #1696 | H | `om-auto-sec-report-pr pr:1696 --base main --slug pr-1696` | complete | 0 |
| #1695 | H | `om-auto-sec-report-pr pr:1695 --base main --slug pr-1695` | complete | 0 |
| #1689 | H | `om-auto-sec-report-pr pr:1689 --base main --slug pr-1689` | complete | 0 |
| #1684 | B | `om-auto-sec-report-pr pr:1684 --base main --slug pr-1684` | complete | 0 |
| #1679 | F | `om-auto-sec-report-pr pr:1679 --base main --slug pr-1679` | complete | 0 |
| #1681 | C1 | `om-auto-sec-report-pr pr:1681 --base main --slug pr-1681` | complete | 0 |
| #1674 | C1 | `om-auto-sec-report-pr pr:1674 --base main --slug pr-1674` | complete | 0 |
| #1671 | F | `om-auto-sec-report-pr pr:1671 --base main --slug pr-1671` | complete | 0 |
| #1669 | D | `om-auto-sec-report-pr pr:1669 --base main --slug pr-1669` | complete | 0 |
| #1678 | G | `om-auto-sec-report-pr pr:1678 --base main --slug pr-1678` | complete | 0 |
| #1663 | G | `om-auto-sec-report-pr pr:1663 --base main --slug pr-1663` | complete | 0 |
| #1656 | F | `om-auto-sec-report-pr pr:1656 --base main --slug pr-1656` | complete | 0 |
| #1635 | G | `om-auto-sec-report-pr pr:1635 --base main --slug pr-1635` | complete | 0 |
| #1675 | C1 | `om-auto-sec-report-pr pr:1675 --base main --slug pr-1675` | complete | 0 |
| #1673 | G | `om-auto-sec-report-pr pr:1673 --base main --slug pr-1673` | complete | 0 |
| #1672 | A | `om-auto-sec-report-pr pr:1672 --base main --slug pr-1672` | complete | 0 |
| #1670 | H | `om-auto-sec-report-pr pr:1670 --base main --slug pr-1670` | complete | 0 |
| #1666 | E | `om-auto-sec-report-pr pr:1666 --base main --slug pr-1666` | complete | 0 |
| #1668 | G | `om-auto-sec-report-pr pr:1668 --base main --slug pr-1668` | complete | 0 |
| #1628 | D | `om-auto-sec-report-pr pr:1628 --base main --slug pr-1628` | complete | 0 |
| #1627 | D | `om-auto-sec-report-pr pr:1627 --base main --slug pr-1627` | complete | 0 |
| #1626 | A | `om-auto-sec-report-pr pr:1626 --base main --slug pr-1626` | complete | 0 |
| #1662 | H | `om-auto-sec-report-pr pr:1662 --base main --slug pr-1662` | complete | 0 |
| #1661 | H | `om-auto-sec-report-pr pr:1661 --base main --slug pr-1661` | complete | 0 |
| #1658 | F | `om-auto-sec-report-pr pr:1658 --base main --slug pr-1658` | complete | 0 |
| #1667 | B | `om-auto-sec-report-pr pr:1667 --base main --slug pr-1667` | complete | 0 |
| #1660 | E | `om-auto-sec-report-pr pr:1660 --base main --slug pr-1660` | complete | 0 |
| #1659 | C1 | `om-auto-sec-report-pr pr:1659 --base main --slug pr-1659` | complete | 0 |
| #1657 | D | `om-auto-sec-report-pr pr:1657 --base main --slug pr-1657` | complete | 0 |
| #1655 | F | `om-auto-sec-report-pr pr:1655 --base main --slug pr-1655` | complete | 0 |
| #1652 | H | `om-auto-sec-report-pr pr:1652 --base main --slug pr-1652` | complete | 0 |
| #1613 | A | `om-auto-sec-report-pr pr:1613 --base main --slug pr-1613` | complete | 0 |
| #1630 | G | `om-auto-sec-report-pr pr:1630 --base main --slug pr-1630` | complete | 0 |
| #1625 | D | `om-auto-sec-report-pr pr:1625 --base main --slug pr-1625` | complete | 0 |
| #1624 | C1 | `om-auto-sec-report-pr pr:1624 --base main --slug pr-1624` | complete | 0 |
| #1623 | C2 | `om-auto-sec-report-pr pr:1623 --base main --slug pr-1623` | complete | 0 |
| #1622 | C2 | `om-auto-sec-report-pr pr:1622 --base main --slug pr-1622` | complete | 0 |
| #1621 | A | `om-auto-sec-report-pr pr:1621 --base main --slug pr-1621` | complete | 0 |
| #1619 | C2 | `om-auto-sec-report-pr pr:1619 --base main --slug pr-1619` | complete | 0 |
| #1634 | E | `om-auto-sec-report-pr pr:1634 --base main --slug pr-1634` | complete | 0 |
| #1633 | F | `om-auto-sec-report-pr pr:1633 --base main --slug pr-1633` | complete | 0 |
| #1631 | A | `om-auto-sec-report-pr pr:1631 --base main --slug pr-1631` | complete | 0 |
| #1620 | F | `om-auto-sec-report-pr pr:1620 --base main --slug pr-1620` | complete | 0 |
| #1618 | C2 | `om-auto-sec-report-pr pr:1618 --base main --slug pr-1618` | complete | 0 |
| #1617 | C2 | `om-auto-sec-report-pr pr:1617 --base main --slug pr-1617` | complete | 0 |
| #1614 | G | `om-auto-sec-report-pr pr:1614 --base main --slug pr-1614` | complete | 0 |
| #1597 | H | `om-auto-sec-report-pr pr:1597 --base main --slug pr-1597` | complete | 0 |
| #1596 | G | `om-auto-sec-report-pr pr:1596 --base main --slug pr-1596` | complete | 0 |
| #1595 | G | `om-auto-sec-report-pr pr:1595 --base main --slug pr-1595` | complete | 0 |
| #1616 | A | `om-auto-sec-report-pr pr:1616 --base main --slug pr-1616` | complete | 0 |
| #1615 | G | `om-auto-sec-report-pr pr:1615 --base main --slug pr-1615` | complete | 0 |
| #1590 | G | `om-auto-sec-report-pr pr:1590 --base main --slug pr-1590` | complete | 0 |
| #1589 | G | `om-auto-sec-report-pr pr:1589 --base main --slug pr-1589` | complete | 0 |
| #1585 | G | `om-auto-sec-report-pr pr:1585 --base main --slug pr-1585` | complete | 0 |
| #1594 | H | `om-auto-sec-report-pr pr:1594 --base main --slug pr-1594` | complete | 0 |
| #1612 | E | `om-auto-sec-report-pr pr:1612 --base main --slug pr-1612` | complete | 0 |
| #1604 | F | `om-auto-sec-report-pr pr:1604 --base main --slug pr-1604` | complete | 0 |
| #1610 | A | `om-auto-sec-report-pr pr:1610 --base main --slug pr-1610` | complete | 0 |
| #1591 | C2 | `om-auto-sec-report-pr pr:1591 --base main --slug pr-1591` | complete | 0 |
| #1584 | G | `om-auto-sec-report-pr pr:1584 --base main --slug pr-1584` | complete | 0 |
| #1566 | H | `om-auto-sec-report-pr pr:1566 --base main --slug pr-1566` | complete | 0 |
| #1562 | A | `om-auto-sec-report-pr pr:1562 --base main --slug pr-1562` | complete | 0 |
| #1561 | D | `om-auto-sec-report-pr pr:1561 --base main --slug pr-1561` | complete | 0 |
| #1560 | D | `om-auto-sec-report-pr pr:1560 --base main --slug pr-1560` | complete | 0 |
| #1556 | D | `om-auto-sec-report-pr pr:1556 --base main --slug pr-1556` | complete | 0 |
| #1609 | H | `om-auto-sec-report-pr pr:1609 --base main --slug pr-1609` | complete | 0 |
| #1603 | G | `om-auto-sec-report-pr pr:1603 --base main --slug pr-1603` | complete | 0 |
| #1602 | E | `om-auto-sec-report-pr pr:1602 --base main --slug pr-1602` | complete | 0 |
| #1588 | C2 | `om-auto-sec-report-pr pr:1588 --base main --slug pr-1588` | complete | 0 |
| #1587 | C2 | `om-auto-sec-report-pr pr:1587 --base main --slug pr-1587` | complete | 0 |
| #1565 | F | `om-auto-sec-report-pr pr:1565 --base main --slug pr-1565` | complete | 0 |
| #1534 | A | `om-auto-sec-report-pr pr:1534 --base main --slug pr-1534` | complete | 0 |
| #1578 | G | `om-auto-sec-report-pr pr:1578 --base main --slug pr-1578` | complete | 0 |
| #1586 | H | `om-auto-sec-report-pr pr:1586 --base main --slug pr-1586` | complete | 0 |
| #1579 | H | `om-auto-sec-report-pr pr:1579 --base main --slug pr-1579` | complete | 0 |
| #1564 | F | `om-auto-sec-report-pr pr:1564 --base main --slug pr-1564` | complete | 0 |
| #1563 | D | `om-auto-sec-report-pr pr:1563 --base main --slug pr-1563` | complete | 0 |
| #1559 | C2 | `om-auto-sec-report-pr pr:1559 --base main --slug pr-1559` | complete | 0 |
| #1558 | B | `om-auto-sec-report-pr pr:1558 --base main --slug pr-1558` | complete | 0 |
| #1555 | H | `om-auto-sec-report-pr pr:1555 --base main --slug pr-1555` | complete | 0 |
| #1543 | H | `om-auto-sec-report-pr pr:1543 --base main --slug pr-1543` | complete | 0 |
| #1569 | E | `om-auto-sec-report-pr pr:1569 --base main --slug pr-1569` | complete | 0 |
| #1557 | C2 | `om-auto-sec-report-pr pr:1557 --base main --slug pr-1557` | complete | 0 |
| #1554 | H | `om-auto-sec-report-pr pr:1554 --base main --slug pr-1554` | complete | 0 |
| #1539 | A | `om-auto-sec-report-pr pr:1539 --base main --slug pr-1539` | complete | 0 |
| #1530 | H | `om-auto-sec-report-pr pr:1530 --base main --slug pr-1530` | complete | 0 |
| #1538 | H | `om-auto-sec-report-pr pr:1538 --base main --slug pr-1538` | complete | 0 |
| #1536 | D | `om-auto-sec-report-pr pr:1536 --base main --slug pr-1536` | complete | 0 |
| #1535 | D | `om-auto-sec-report-pr pr:1535 --base main --slug pr-1535` | complete | 0 |
| #1519 | D | `om-auto-sec-report-pr pr:1519 --base main --slug pr-1519` | complete | 0 |
| #1531 | C2 | `om-auto-sec-report-pr pr:1531 --base main --slug pr-1531` | complete | 0 |
| #1518 | F | `om-auto-sec-report-pr pr:1518 --base main --slug pr-1518` | complete | 0 |
| #1527 | E | `om-auto-sec-report-pr pr:1527 --base main --slug pr-1527` | complete | 0 |
| #1515 | D | `om-auto-sec-report-pr pr:1515 --base main --slug pr-1515` | complete | 0 |
| #1528 | C2 | `om-auto-sec-report-pr pr:1528 --base main --slug pr-1528` | complete | 0 |
| #1522 | G | `om-auto-sec-report-pr pr:1522 --base main --slug pr-1522` | complete | 0 |
| #1525 | H | `om-auto-sec-report-pr pr:1525 --base main --slug pr-1525` | complete | 0 |
| #1524 | H | `om-auto-sec-report-pr pr:1524 --base main --slug pr-1524` | complete | 0 |
| #1521 | C2 | `om-auto-sec-report-pr pr:1521 --base main --slug pr-1521` | complete | 0 |
| #1517 | F | `om-auto-sec-report-pr pr:1517 --base main --slug pr-1517` | complete | 0 |
| #1516 | D | `om-auto-sec-report-pr pr:1516 --base main --slug pr-1516` | complete | 0 |
| #1509 | E | `om-auto-sec-report-pr pr:1509 --base main --slug pr-1509` | complete | 0 |
| #1510 | H | `om-auto-sec-report-pr pr:1510 --base main --slug pr-1510` | complete | 0 |
| #1508 | C2 | `om-auto-sec-report-pr pr:1508 --base main --slug pr-1508` | complete | 0 |
| #1507 | D | `om-auto-sec-report-pr pr:1507 --base main --slug pr-1507` | complete | 0 |
| #1506 | F | `om-auto-sec-report-pr pr:1506 --base main --slug pr-1506` | complete | 0 |
| #1505 | F | `om-auto-sec-report-pr pr:1505 --base main --slug pr-1505` | complete | 0 |
| #1504 | H | `om-auto-sec-report-pr pr:1504 --base main --slug pr-1504` | complete | 0 |
| #1500 | D | `om-auto-sec-report-pr pr:1500 --base main --slug pr-1500` | complete | 0 |
| #1499 | F | `om-auto-sec-report-pr pr:1499 --base main --slug pr-1499` | complete | 0 |
| #1498 | H | `om-auto-sec-report-pr pr:1498 --base main --slug pr-1498` | complete | 0 |
| #1488 | A | `om-auto-sec-report-pr pr:1488 --base main --slug pr-1488` | complete | 0 |
| #1495 | A | `om-auto-sec-report-pr pr:1495 --base main --slug pr-1495` | complete | 0 |
| #1486 | F | `om-auto-sec-report-pr pr:1486 --base main --slug pr-1486` | complete | 0 |
| #1494 | H | `om-auto-sec-report-pr pr:1494 --base main --slug pr-1494` | complete | 0 |
| #1485 | B | `om-auto-sec-report-pr pr:1485 --base main --slug pr-1485` | complete | 0 |
| #1483 | C2 | `om-auto-sec-report-pr pr:1483 --base main --slug pr-1483` | complete | 0 |
| #1493 | H | `om-auto-sec-report-pr pr:1493 --base main --slug pr-1493` | complete | 0 |
| #1484 | E | `om-auto-sec-report-pr pr:1484 --base main --slug pr-1484` | complete | 0 |
| #1481 | C2 | `om-auto-sec-report-pr pr:1481 --base main --slug pr-1481` | complete | 0 |
| #1478 | D | `om-auto-sec-report-pr pr:1478 --base main --slug pr-1478` | complete | 0 |
| #1476 | D | `om-auto-sec-report-pr pr:1476 --base main --slug pr-1476` | complete | 0 |
| #1475 | C2 | `om-auto-sec-report-pr pr:1475 --base main --slug pr-1475` | complete | 0 |
| #1473 | H | `om-auto-sec-report-pr pr:1473 --base main --slug pr-1473` | complete | 0 |
| #1461 | C2 | `om-auto-sec-report-pr pr:1461 --base main --slug pr-1461` | complete | 0 |
| #1459 | A | `om-auto-sec-report-pr pr:1459 --base main --slug pr-1459` | complete | 0 |
| #1470 | A | `om-auto-sec-report-pr pr:1470 --base main --slug pr-1470` | complete | 0 |
| #1479 | C2 | `om-auto-sec-report-pr pr:1479 --base main --slug pr-1479` | complete | 0 |
| #1477 | C2 | `om-auto-sec-report-pr pr:1477 --base main --slug pr-1477` | complete | 0 |
| #1472 | A | `om-auto-sec-report-pr pr:1472 --base main --slug pr-1472` | complete | 0 |
| #1463 | H | `om-auto-sec-report-pr pr:1463 --base main --slug pr-1463` | complete | 0 |
| #1460 | A | `om-auto-sec-report-pr pr:1460 --base main --slug pr-1460` | complete | 0 |
| #1480 | H | `om-auto-sec-report-pr pr:1480 --base main --slug pr-1480` | complete | 0 |
| #1462 | H | `om-auto-sec-report-pr pr:1462 --base main --slug pr-1462` | complete | 0 |
| #1454 | C2 | `om-auto-sec-report-pr pr:1454 --base main --slug pr-1454` | complete | 0 |
| #1431 | C2 | `om-auto-sec-report-pr pr:1431 --base main --slug pr-1431` | complete | 0 |
| #1443 | D | `om-auto-sec-report-pr pr:1443 --base main --slug pr-1443` | complete | 0 |
| #1430 | H | `om-auto-sec-report-pr pr:1430 --base main --slug pr-1430` | complete | 0 |
| #1442 | A | `om-auto-sec-report-pr pr:1442 --base main --slug pr-1442` | complete | 0 |
| #1427 | G | `om-auto-sec-report-pr pr:1427 --base main --slug pr-1427` | complete | 0 |
| #1413 | G | `om-auto-sec-report-pr pr:1413 --base main --slug pr-1413` | complete | 0 |
| #1394 | E | `om-auto-sec-report-pr pr:1394 --base main --slug pr-1394` | complete | 0 |
| #1379 | E | `om-auto-sec-report-pr pr:1379 --base main --slug pr-1379` | complete | 0 |
| #1371 | D | `om-auto-sec-report-pr pr:1371 --base main --slug pr-1371` | complete | 0 |
| #1363 | H | `om-auto-sec-report-pr pr:1363 --base main --slug pr-1363` | complete | 0 |
| #1341 | H | `om-auto-sec-report-pr pr:1341 --base main --slug pr-1341` | complete | 0 |
| #1339 | G | `om-auto-sec-report-pr pr:1339 --base main --slug pr-1339` | complete | 0 |
| #1332 | D | `om-auto-sec-report-pr pr:1332 --base main --slug pr-1332` | complete | 0 |
| #1440 | E | `om-auto-sec-report-pr pr:1440 --base main --slug pr-1440` | complete | 0 |
| #1439 | H | `om-auto-sec-report-pr pr:1439 --base main --slug pr-1439` | complete | 0 |
| #1323 | E | `om-auto-sec-report-pr pr:1323 --base main --slug pr-1323` | complete | 0 |
| #1322 | B | `om-auto-sec-report-pr pr:1322 --base main --slug pr-1322` | complete | 0 |
| #1321 | B | `om-auto-sec-report-pr pr:1321 --base main --slug pr-1321` | complete | 0 |
| #1320 | D | `om-auto-sec-report-pr pr:1320 --base main --slug pr-1320` | complete | 0 |
| #1317 | E | `om-auto-sec-report-pr pr:1317 --base main --slug pr-1317` | complete | 0 |
| #1301 | E | `om-auto-sec-report-pr pr:1301 --base main --slug pr-1301` | complete | 0 |
| #1432 | H | `om-auto-sec-report-pr pr:1432 --base main --slug pr-1432` | complete | 0 |
| #1299 | G | `om-auto-sec-report-pr pr:1299 --base main --slug pr-1299` | complete | 0 |
| #1425 | G | `om-auto-sec-report-pr pr:1425 --base main --slug pr-1425` | complete | 0 |
| #1424 | C2 | `om-auto-sec-report-pr pr:1424 --base main --slug pr-1424` | complete | 0 |
| #1419 | H | `om-auto-sec-report-pr pr:1419 --base main --slug pr-1419` | complete | 0 |
| #1416 | B | `om-auto-sec-report-pr pr:1416 --base main --slug pr-1416` | complete | 0 |
| #1415 | B | `om-auto-sec-report-pr pr:1415 --base main --slug pr-1415` | complete | 0 |
| #1404 | A | `om-auto-sec-report-pr pr:1404 --base main --slug pr-1404` | complete | 0 |
| #1399 | A | `om-auto-sec-report-pr pr:1399 --base main --slug pr-1399` | complete | 0 |
| #1426 | G | `om-auto-sec-report-pr pr:1426 --base main --slug pr-1426` | complete | 0 |
| #1407 | G | `om-auto-sec-report-pr pr:1407 --base main --slug pr-1407` | complete | 0 |
| #1411 | G | `om-auto-sec-report-pr pr:1411 --base main --slug pr-1411` | complete | 0 |
| #1393 | B | `om-auto-sec-report-pr pr:1393 --base main --slug pr-1393` | complete | 0 |
| #1391 | D | `om-auto-sec-report-pr pr:1391 --base main --slug pr-1391` | complete | 0 |
| #1380 | B | `om-auto-sec-report-pr pr:1380 --base main --slug pr-1380` | complete | 0 |
| #1373 | H | `om-auto-sec-report-pr pr:1373 --base main --slug pr-1373` | complete | 0 |
| #1378 | G | `om-auto-sec-report-pr pr:1378 --base main --slug pr-1378` | complete | 0 |
| #1377 | G | `om-auto-sec-report-pr pr:1377 --base main --slug pr-1377` | complete | 0 |
| #1372 | H | `om-auto-sec-report-pr pr:1372 --base main --slug pr-1372` | complete | 0 |
| #1370 | H | `om-auto-sec-report-pr pr:1370 --base main --slug pr-1370` | complete | 0 |
| #1369 | H | `om-auto-sec-report-pr pr:1369 --base main --slug pr-1369` | complete | 0 |
| #1362 | G | `om-auto-sec-report-pr pr:1362 --base main --slug pr-1362` | complete | 0 |
| #1343 | C2 | `om-auto-sec-report-pr pr:1343 --base main --slug pr-1343` | complete | 0 |
| #1340 | G | `om-auto-sec-report-pr pr:1340 --base main --slug pr-1340` | complete | 0 |
| #1333 | E | `om-auto-sec-report-pr pr:1333 --base main --slug pr-1333` | complete | 0 |
| #1383 | G | `om-auto-sec-report-pr pr:1383 --base main --slug pr-1383` | complete | 0 |
| #1390 | H | `om-auto-sec-report-pr pr:1390 --base main --slug pr-1390` | complete | 0 |
| #1387 | A | `om-auto-sec-report-pr pr:1387 --base main --slug pr-1387` | complete | 0 |
| #1382 | A | `om-auto-sec-report-pr pr:1382 --base main --slug pr-1382` | complete | 0 |
| #1349 | G | `om-auto-sec-report-pr pr:1349 --base main --slug pr-1349` | complete | 0 |
| #1386 | G | `om-auto-sec-report-pr pr:1386 --base main --slug pr-1386` | complete | 0 |
| #1368 | H | `om-auto-sec-report-pr pr:1368 --base main --slug pr-1368` | complete | 0 |
| #1334 | D | `om-auto-sec-report-pr pr:1334 --base main --slug pr-1334` | complete | 0 |
| #1305 | D | `om-auto-sec-report-pr pr:1305 --base main --slug pr-1305` | complete | 0 |
| #1353 | G | `om-auto-sec-report-pr pr:1353 --base main --slug pr-1353` | complete | 0 |
| #1337 | G | `om-auto-sec-report-pr pr:1337 --base main --slug pr-1337` | complete | 0 |
| #1335 | G | `om-auto-sec-report-pr pr:1335 --base main --slug pr-1335` | complete | 0 |
| #1330 | G | `om-auto-sec-report-pr pr:1330 --base main --slug pr-1330` | complete | 0 |
| #1327 | D | `om-auto-sec-report-pr pr:1327 --base main --slug pr-1327` | complete | 0 |
| #1324 | C2 | `om-auto-sec-report-pr pr:1324 --base main --slug pr-1324` | complete | 0 |
| #1319 | D | `om-auto-sec-report-pr pr:1319 --base main --slug pr-1319` | complete | 0 |
| #1346 | H | `om-auto-sec-report-pr pr:1346 --base main --slug pr-1346` | complete | 0 |
| #1318 | F | `om-auto-sec-report-pr pr:1318 --base main --slug pr-1318` | complete | 0 |
| #1316 | C2 | `om-auto-sec-report-pr pr:1316 --base main --slug pr-1316` | complete | 0 |
| #1304 | G | `om-auto-sec-report-pr pr:1304 --base main --slug pr-1304` | complete | 0 |
| #1285 | B | `om-auto-sec-report-pr pr:1285 --base main --slug pr-1285` | complete | 0 |
| #1284 | G | `om-auto-sec-report-pr pr:1284 --base main --slug pr-1284` | complete | 0 |
| #1279 | D | `om-auto-sec-report-pr pr:1279 --base main --slug pr-1279` | complete | 0 |
| #1278 | D | `om-auto-sec-report-pr pr:1278 --base main --slug pr-1278` | complete | 0 |
| #1275 | G | `om-auto-sec-report-pr pr:1275 --base main --slug pr-1275` | complete | 0 |
| #1295 | D | `om-auto-sec-report-pr pr:1295 --base main --slug pr-1295` | complete | 0 |
| #1277 | G | `om-auto-sec-report-pr pr:1277 --base main --slug pr-1277` | complete | 0 |
| #1276 | G | `om-auto-sec-report-pr pr:1276 --base main --slug pr-1276` | complete | 0 |
| #1291 | B | `om-auto-sec-report-pr pr:1291 --base main --slug pr-1291` | complete | 0 |
| #1274 | G | `om-auto-sec-report-pr pr:1274 --base main --slug pr-1274` | complete | 0 |
| #1273 | G | `om-auto-sec-report-pr pr:1273 --base main --slug pr-1273` | complete | 0 |
| #1245 | C2 | `om-auto-sec-report-pr pr:1245 --base main --slug pr-1245` | complete | 0 |
| #1298 | A | `om-auto-sec-report-pr pr:1298 --base main --slug pr-1298` | complete | 0 |
| #1294 | D | `om-auto-sec-report-pr pr:1294 --base main --slug pr-1294` | complete | 0 |
| #1290 | F | `om-auto-sec-report-pr pr:1290 --base main --slug pr-1290` | complete | 0 |
| #1289 | E | `om-auto-sec-report-pr pr:1289 --base main --slug pr-1289` | complete | 0 |
| #1288 | E | `om-auto-sec-report-pr pr:1288 --base main --slug pr-1288` | complete | 0 |
| #1286 | D | `om-auto-sec-report-pr pr:1286 --base main --slug pr-1286` | complete | 0 |
| #1283 | A | `om-auto-sec-report-pr pr:1283 --base main --slug pr-1283` | complete | 0 |
| #1281 | F | `om-auto-sec-report-pr pr:1281 --base main --slug pr-1281` | complete | 0 |
| #1272 | A | `om-auto-sec-report-pr pr:1272 --base main --slug pr-1272` | complete | 0 |
| #1271 | E | `om-auto-sec-report-pr pr:1271 --base main --slug pr-1271` | complete | 0 |
| #1254 | G | `om-auto-sec-report-pr pr:1254 --base main --slug pr-1254` | complete | 0 |
| #1280 | C2 | `om-auto-sec-report-pr pr:1280 --base main --slug pr-1280` | complete | 0 |
| #1258 | G | `om-auto-sec-report-pr pr:1258 --base main --slug pr-1258` | complete | 0 |
| #1256 | G | `om-auto-sec-report-pr pr:1256 --base main --slug pr-1256` | complete | 0 |
| #1255 | A | `om-auto-sec-report-pr pr:1255 --base main --slug pr-1255` | complete | 0 |
| #1253 | G | `om-auto-sec-report-pr pr:1253 --base main --slug pr-1253` | complete | 0 |
| #1252 | F | `om-auto-sec-report-pr pr:1252 --base main --slug pr-1252` | complete | 0 |
| #1251 | H | `om-auto-sec-report-pr pr:1251 --base main --slug pr-1251` | complete | 0 |
| #1250 | A | `om-auto-sec-report-pr pr:1250 --base main --slug pr-1250` | complete | 0 |
| #1249 | A | `om-auto-sec-report-pr pr:1249 --base main --slug pr-1249` | complete | 0 |
| #1247 | E | `om-auto-sec-report-pr pr:1247 --base main --slug pr-1247` | complete | 0 |
| #1248 | G | `om-auto-sec-report-pr pr:1248 --base main --slug pr-1248` | complete | 1 |
| #1246 | F | `om-auto-sec-report-pr pr:1246 --base main --slug pr-1246` | complete | 0 |
| #1293 | E | `om-auto-sec-report-pr pr:1293 --base main --slug pr-1293` | complete | 0 |
| #1292 | B | `om-auto-sec-report-pr pr:1292 --base main --slug pr-1292` | complete | 1 |
| #1232 | B | `om-auto-sec-report-pr pr:1232 --base main --slug pr-1232` | complete | 0 |
| #1231 | G | `om-auto-sec-report-pr pr:1231 --base main --slug pr-1231` | complete | 0 |
| #1230 | B | `om-auto-sec-report-pr pr:1230 --base main --slug pr-1230` | complete | 0 |
| #1229 | F | `om-auto-sec-report-pr pr:1229 --base main --slug pr-1229` | complete | 0 |
| #1228 | E | `om-auto-sec-report-pr pr:1228 --base main --slug pr-1228` | complete | 0 |
| #1227 | H | `om-auto-sec-report-pr pr:1227 --base main --slug pr-1227` | complete | 0 |
| #1221 | G | `om-auto-sec-report-pr pr:1221 --base main --slug pr-1221` | complete | 0 |
| #1203 | B | `om-auto-sec-report-pr pr:1203 --base main --slug pr-1203` | complete | 0 |
| #1225 | G | `om-auto-sec-report-pr pr:1225 --base main --slug pr-1225` | complete | 0 |
| #1224 | H | `om-auto-sec-report-pr pr:1224 --base main --slug pr-1224` | complete | 0 |
| #1213 | H | `om-auto-sec-report-pr pr:1213 --base main --slug pr-1213` | complete | 0 |

## Limits

- Classification is heuristic: paranoid findings can be false positives and need a human to confirm. Every minor finding was re-checked against the code on `main` by the coordinator.
- Apply-elsewhere and next-step candidates are suggestions, not verified vulnerabilities.
- Static analysis only: no live system, GitHub setting or host was probed, except a check that a named file and variable exist (W-5), done without reading any value.
- Spec and docs units reflect intent; real behaviour depends on the implementation.
