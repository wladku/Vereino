# Club access state in the core: what a club sees and is restricted by, set through one public command

**Status**: Implemented — owner decision 2026-12-13 on #1529 ("Owner decision (2026-12-13)" comment) approved Q-AS01 and Q-AS02; phases 1–3 landed (#1534, #1613, phase 3 on #1529).
**Status**: Ready for implementation — owner decision 2026-12-13 on #1529 ("Owner decision (2026-12-13)" comment): the Ask First items Q-AS01 and Q-AS02 approved; Q-AS03…Q-AS05 and the issue's five open questions resolved by the *Resolved assumptions*. Phase 1 may be built.

> Related: #1529 (this story), decisions D-063 (`research/decisions/D-063-source-available-core-and-private-operator-tools.md`, points 2 and 4: operator tools leave the public core, public services name no operator feature) and D-048 (pilot register), the pilot register spec (`implemented/2026-12-01-vereino-pilot-register.md`: REQ-PR08 to REQ-PR12, DD-PR07, DD-PR09, DD-PR11; #995, #1027, #1233, #1262, #1282), the operator usage statistics spec (DD-US02, `pilotRegisterUsage.<module>`, #1396), the many-clubs spec (one club = one tenant, DD-M01; `club_core.clubs.offboard`, DD-M09 club tables). Code read: `pilot_register/lib/club-status.ts` (`ClubStatusView`), `lib/lapse.ts`, `lib/reminders.ts`, `lib/operator-scope.ts` (`registerMayAct`), `services/lapse.ts`, `services/lapse-pages.ts`, `services/lapse-notices.ts`, `services/reminders.ts`, `services/account-links-lapse.ts`, `services/daily.ts`, `services/register.ts` (`readClubStatus`), `commands/pilots.ts` (`advance_lapse`, `mark_reminder_sent`, `mark_lapse_notice_sent`), `commands/interceptors.ts`, `backend/middleware.ts`, `frontend/middleware.ts`, `frontend/club/lapsed/page.tsx`, `widgets/injection-table.ts` (`pilot-banner`, `pilot-settings`), `notifications.ts`, `di.ts`, `api/club-status/route.ts`; `foundation/lib/public-intake.ts` (`PUBLIC_INTAKE_SERVICE`, `assertClubTakesPublicData`); `account_links/services/club-lapse.ts` (`CLUB_LAPSE_TOKEN`); `club_core/data/entities.ts` (`ClubSettings`: `timezone`, `default_locale`, offboarding dates), `club_core/commands/offboarding.ts`, `club_core/lib/club-tables.ts`, `club_core/widgets/injection/offboarding-banner`; `packages/core/src/usage-metrics.ts`; `web_push/lib/categories.ts`; `src/app/api/[...slug]/route.ts` (`apiRequestGuard`). Identifiers: decisions `DD-AS01…`, requirements `REQ-AS01…`, journeys `J-AS01…`, tests `TEST-AS01…`, acceptance `AS-AC-01…`, questions `Q-AS01…`.

## TLDR

Everything a club sees or is restricted by because of its pilot lives today in `pilot_register`, an operator tool that D-063 moves to the private repository: the dates in the club settings, the panel banner, the reminders to the club administrators, the lapse stages with their command, API and page guards, the `/club/lapsed` page, the refusal of public intake and the linked-club rule of `account_links`. This spec moves all of it, **unchanged in behaviour**, into `club_core` as a generic **club access state**: one row per club in the club's own scope (`club_core_access_states`), set or cleared only through the public command `club_core.access_state.set` and read through the DI service `clubCore.accessState`. `pilot_register` becomes the first writer: its daily club job maps its row to the state and calls the command in the club's own scope, and it no longer registers any guard, page, widget or intake hook. The optional seams and the usage counters get names without "pilot register" (`clubCore.publicIntake`, `account_links.clubAccess`, `clubUsageCounts.<module>`). With no writer, or with the lapse switch off, no club is restricted and the core works as today.

## Problem Statement

- D-063 point 2 moves the operator's tools (`pilot_register` first) to the private repository `wladku/vereino-enterprise`. Today the public core cannot lose `pilot_register` without losing club-facing behaviour: the banner, the club settings' "Pilot" section, the end reminders, the lapse guards and the public-intake refusal are registered by `pilot_register` itself (`pilot_register/di.ts`, `commands/interceptors.ts`, `backend/middleware.ts`, `frontend/middleware.ts`, `widgets/injection-table.ts`).
- D-063 point 2 also says a public service names no operator feature. Core modules today call seams named after the operator tool: `pilotRegisterPublicIntake` (foundation), `account_links.clubLapse` (implemented in `pilot_register`), `pilotRegisterUsage.<module>` and `PilotRegisterUsageContributor` (`@vereino/core`, registered by `people`, `activities`, `communication`, `payments`).
- The lapse guards read the operator tenant's `pilot_register_pilots` rows from every club request (one of the exceptions listed in `AGENTS.md`). A club-scoped state removes that cross-scope read from every request path.
- Owner decision 2026-12-12 (#1529): what a club sees and can do stays in the core, as a generic state that names no operator tool.

## Overview and Success Measures

- **Primary outcome:** `pilot_register` can be removed from `src/modules.ts` (and later from the repository) without changing what any club sees, and with it present every club sees exactly what it sees today (REQ-PR08 to REQ-PR12 unchanged; the listed integration tests pass).
- **Leading indicators:** no file under `pilot_register/` registers `apiRequestGuard`, a command interceptor, a page middleware, an injection widget for a club page or the public-intake service (unit test, TEST-AS06); no core module imports `pilot_register` or resolves a token named after it (`yarn verify`).
- **Baseline:** 9 club-facing seams registered by `pilot_register` (banner, settings section, club status route, command interceptor, API guard, two page middlewares, public intake service, `account_links.clubLapse`) and 4 core modules registering `pilotRegisterUsage.<module>`.
- **Market / product reference:** subscription and entitlement split in SaaS platforms (Stripe Entitlements and Billing: the billing system writes an entitlement state, the product reads and enforces it; Chargebee's "subscription status" webhooks feeding the app's own access flag). Adopted: the operator tool is the writer, the product owns the state and enforces it, and the product works with no writer at all. Rejected: the product calling back into the billing system on every request (that is what the guards do today).

## Goals

- **REQ-AS01** — A club's access state (status, term end, first paid month, price guarantee, contact address, restriction stage with its dates) is stored in the club's own scope in `club_core` and changed only through `club_core.access_state.set`, which writes one audit entry in the club's tenant.
- **REQ-AS02** — The club administrator reads the state through `GET /api/club_core/access-state` and sees it, with the same texts and dates as today, in the panel banner and the club settings' section (REQ-PR09, REQ-PR10, REQ-PR11 unchanged).
- **REQ-AS03** — The club administrators get the end reminders at `end − 30` and `end − 7` days, once per end date (REQ-PR08, DD-PR07), and the lapse notices at grace start, read-only start, 30 and 7 days before the deletion date (REQ-PR12), sent by `club_core` from the state; the operator's copies stay in `pilot_register`.
- **REQ-AS04** — While the restriction switch is on (DD-AS05), `club_core` enforces a restricting stage exactly as REQ-PR12 does today: 403 `club_read_only` for writes, 403 `club_access_lapsed` for API reads of users without `club_admin`, the `/club/lapsed` message page, 403 `club_unavailable` for public intakes, and the linked-club rule for `account_links`, with the same allow-lists.
- **REQ-AS05** — With no writer (no `pilot_register` in `src/modules.ts`), or with the switch off, no club is restricted, no banner shows and the app builds and starts.
- **REQ-AS06** — The optional seams and the usage counters carry generic names (`clubCore.publicIntake`, `account_links.clubAccess`, `clubUsageCounts.<module>`, `ClubUsageCountsContributor`, `clubUsageCountsToken`); the catalogue, the counts and their contract are unchanged.
- **REQ-AS07** — `pilot_register` reaches club routes, pages and intakes only through `club_core.access_state.set` and `clubCore.accessState` (its other existing `club_core` uses stay: `club_core.clubs.offboard`, the club listing and identity reads).

## Non-goals

- The pilot records, snapshots, tiers, operator pages, the operator's e-mails and in-app types, usage statistics and the register's club listing (`clubsWithJobState`, its read of `club_core_club_settings`): they stay in `pilot_register`.
- Any change to the lapse rule (14 days grace, 90 days read-only), the switch default (off) or deletion (manual through `club_core delete-club`).
- Moving `pilot_register` to the private repository (D-063 point 4; a separate story once #853 lands).
- Dropping the now unused reminder and notice timestamp columns of `pilot_register_pilots`: a later cleanup with its own migration once `pilot_register` leaves the repository.
- Renaming the environment variables (`VEREINO_PILOT_LAPSE_RULE`, `VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION`): Q-AS05.
- A web route that writes the state: the only writer is a command run in a club job's context.

## Proposed Solution

1. **State in `club_core`.** A new club-scoped table `club_core_access_states`, at most one live row per club (unique on `tenant_id`, `organization_id`), holding the fields of today's `ClubStatusView` under generic names (*Data Models*), plus the sent-at timestamps of the club-facing notices. No row means "no access state": nothing shows and nothing is restricted.
2. **One public command.** `club_core.access_state.set` (system job grant only, like `club_core.clubs.offboard`) upserts the row in the caller's club scope from a validated input, or soft-deletes it for `state: null`. The state write itself is never gated. In the same transaction it decides which club-facing notice is due on the club's today (DD-AS04), **gated as today**: an end reminder only while the instance "may act" (production or the runner's allow flag; `mark_reminder_sent` skips `not_production` today), a restriction notice only while restrictions are active (DD-AS05). It enqueues the due notice through the foundation dispatch with the existing dispatch keys, records its timestamp and returns `{ changed, notices }` (informational). It writes one audit entry in the club's tenant (not undoable, like the offboarding commands).
3. **One public read service.** `clubCore.accessState` (DI, `club_core/services/access-state.ts`): `viewOf(club, today?)` (the read model the route and widgets show), `restrictedClubOf(tenantId)`, `holdsClubAdmin(club, userId)` and `restrictionsActive()`. Every read is in the caller's own club scope; none needs a system-scope exception.
4. **Club-facing parts move from `pilot_register` into `club_core`, unchanged in behaviour:** the read route (`GET /api/club_core/access-state`), the panel banner and the settings section (widgets `club_core.injection.access-banner`, `club_core.injection.access-settings` on the same spots and priorities), the reminder and lapse e-mails and in-app types for the club administrators, the `/club/lapsed` page (same URL) with the `/club` and `/backend` page middleware, the global command interceptor, the `apiRequestGuard` registration, the public-intake service and the `account_links` hook. Texts, dates, status codes and allow-lists (`DATA_SUBJECT_RIGHTS_COMMANDS`, the API and page allow-lists) move verbatim.
5. **`pilot_register` becomes a writer.** Its daily club job keeps its own status and lapse moves on its operator-scope row (`advance_status`, `advance_lapse`, including the offboarding notice, DD-AS06). A new club step `pilot_register.pilots.sync_access_state`, run after the lapse step and **before** the isolated usage step, maps the row to the state (DD-AS03) and runs `club_core.access_state.set` in the club's own scope (`jobCommandContext`, as `setOffboardingNotice` does today). A row that is not counted, or whose club is deleted, maps to `state: null` (today such a row shows and restricts nothing). The same sync also runs **after the commit of every operator command and subscriber that changes a row** (`update`, `mark_paid`, `extend`, `end`, `set_staging_pilot`, `capture_start`, `create_for_club`, `club_deleted`), in the club's scope, as `withdrawLapseNotice` does today, so a decision releases a restricted club on the next request (as today), not on the next daily run; a failed post-commit sync is logged and the daily run repairs it. `mark_reminder_sent` and `mark_lapse_notice_sent` keep only the operator's copy: they still decide it from the register's own timestamps (`reminder_*_sent_at`, `lapse_*_sent_at`) with the `:operator` keys, so the operator's e-mail never depends on the club notice's commit (DD-AS10). A shell command `pilot_register access-state sync [--tenant --org]` writes the state for every counted club at once (rollout and recovery).
6. **Generic seam names** (REQ-AS06): `PUBLIC_INTAKE_SERVICE = 'clubCore.publicIntake'`, `account_links` token `account_links.clubAccess`, `clubUsageCountsToken(module)` → `clubUsageCounts.<module>`, type `ClubUsageCountsContributor`. `apiRequestGuard` keeps its name.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-AS01** `club_core` owns the state | It already owns the club's offboarding (notice dates, `club_core.clubs.offboard`, export, `delete-club`, the offboarding banner on `backend:layout:top`, the settings page and its spot `club_core:settings:after-form`); the lapse rule reuses each of them (DD-PR11). Every module that must be restricted already depends on `club_core`. | `foundation` | `foundation` holds cross-cutting primitives without club business state; the banner and settings section belong next to the offboarding banner and the club settings. |
| **DD-AS02** A separate table, not columns on `ClubSettings` | `ClubSettings` is the administrator's `CrudForm` record with optimistic locking: a daily write by the job would bump its `updated_at` and give an administrator editing the settings a 409. A separate row also makes "no state" (no writer) a missing row. | Columns on `club_core_club_settings` | Conflicts with the settings form; mixes an editable record with a job-written one. |
| **DD-AS03** The writer computes the dates; the core shows and enforces them | The pilot rules (length, first paid month, price guarantee, 14 + 90 days) are the operator's business rules and leave with `pilot_register`; the core must not encode them. The core derives only what is generic: days left (from the term end and the club's time zone), the banner (from the status) and the due notice (from the stored dates). | The core derives the stage dates from the end date and the stage start | Would keep pilot rules (`GRACE_DAYS`, `READ_ONLY_DAYS`) in the public core. |
| **DD-AS04** The core sends the club-facing notices inside `access_state.set` | The command runs daily for every club with a state (the writer's sync step), so it is the natural "today" tick; no new club job is needed (no `SWEEP_SCHEDULES` / `CLUB_JOBS` change). The "once per end date" and "late job sends only the notice that still fits" rules move with the timestamps. Dispatch keys stay `pilot:<club org>:<end>:<days>` and `pilot-lapse:<club org>:<start>:<notice>`, so a notice enqueued before the switch-over is never sent twice. | A `club_core` daily club job | A second daily job per club, a new schedule key and its test updates, for no gain while the writer already runs daily. |
| **DD-AS05** The restriction switch stays `VEREINO_PILOT_LAPSE_RULE=on` plus "may act" (`VEREINO_ENVIRONMENT=production` or `VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION`), read by `club_core/lib/access-state.ts` | Same behaviour, same ops configuration (`docs/ops/clubs.md`); a stored stage stays inert while the switch is off, and a staging copy of the production database restricts nothing. Renaming `VEREINO_*` variables is a protected change (`BACKWARD_COMPATIBILITY.md`). | Generic names (`VEREINO_CLUB_ACCESS_RESTRICTIONS`) | Q-AS05: an alias can be added later without breaking anything. |
| **DD-AS06** The writer keeps starting and withdrawing the 90-day offboarding notice | `pilot_register` already calls `club_core.clubs.offboard` in the club's scope when it moves to `read_only` and when a decision clears the lapse (DD-PR11). Moving it into `access_state.set` would make the generic command apply a pilot rule (the 90 days). | `access_state.set` with `read_only` starts the notice | Couples a generic state to one writer's rule; Q-AS03. |
| **DD-AS07** No data migration; the writer writes the state again | A `club_core` migration that reads `pilot_register_pilots` would break when `pilot_register` is disabled or removed, and cross-module SQL breaks module ownership. The rollout runs `pilot_register access-state sync` once right after the deploy, so no club misses its banner until the next daily run. | Copy in the migration | Cross-module migration; fails without the source table. |
| **DD-AS08** Old seam names are not kept as aliases, except the read route and the stored notification types | Every registrant and consumer of the DI tokens and `@vereino/core` exports is in this repository and changes in the same PR. The route `GET /api/pilot_register/club-status` is an HTTP contract (protected since the first deployment) and stays one deprecation window as an alias that reads through `clubCore.accessState`; the stored in-app types stay registered so stored notifications still render. | Aliases for every renamed token | Dead registrations; nothing outside the repository consumes them. |
| **DD-AS10** The club notice (core) and the operator's copy (writer) are decided separately, each from its own timestamps, under the same dispatch keys as today | If the writer sent the operator's copy only for the notices the core reported, a failure after the core's commit would lose the copy for good (the next day nothing is due). Separate timestamps keep both idempotent and independent. | The writer reacts to `notices` in the command result | Loses the operator copy on a partial failure. |
| **DD-AS11** The command interceptor's allow-list drops the rule `commandId.startsWith('pilot_register.')` and allows `club_core.access_state.*` instead | The core must not name the operator tool (D-063 point 2). Equivalent today: every `pilot_register` command runs either in a job context without a user (`auth: null`, never refused) or in the operator tenant (never a restricted club). A unit test pins the equivalence. | Move the prefix rule verbatim | Names the operator tool in the core. |
| **DD-AS09** The moved widgets keep their `data-testid` values (`pilot-register-settings-*`, the banner's ids) | Behaviour and older tests stay unchanged (lesson `changed-ui-contract-search-older-tests-for-testid`); the ids are not a user-visible text. | Rename to `club-access-*` | A test-id rename touches every listed test for no user value; a later cleanup. |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Access state | The one live `club_core_access_states` row of a club; none = nothing shown, nothing restricted. | `club_core` | A missing row is the default, never an error. |
| Writer | A module that runs `club_core.access_state.set` from a club job in that club's own scope. Today only `pilot_register`. | the writer's own record | The command refuses any caller without a `system_job` grant for the club (403). |
| Access status | `awaiting_start`, `trial`, `deciding`, `paid`, `ended`, `no_decision`; the writer maps its own status (`pilot_register`: `awaiting_activation` → `awaiting_start`, `pilot` → `trial`, the rest unchanged). | the state row | Unknown value → 422 from the command. |
| Banner | `ending` for `deciding`, `ended` for `no_decision`, else none (today's `bannerOf`). With a restriction stage the banner shows the stage instead (today's behaviour). | derived on read | — |
| Days left | Days from the club's today (`ClubSettings.timezone`) to `term_ends_on`; negative after it; null without an end. | derived on read | — |
| Restriction stage | `grace`, `read_only`, `due_for_deletion`, or none; with `restriction_started_on`, `read_only_from`, `deletion_date` all set together, or all null. | the state row, written by the writer | Partial set → 422. |
| Restricting | Stage `read_only` or `due_for_deletion` **and** restrictions active (DD-AS05: switch on and the instance may act). | `clubCore.accessState` | Switch off → never restricting. |
| Stage shown | The route, banner and settings show a stored stage while the switch is on, without the "may act" check (as `readClubStatus` today). | `clubCore.accessState.viewOf` | Switch off → the stage is hidden (null). |
| End reminder | One per end date at `end − 30` (while more than 7 days remain) and `end − 7` days, while the status is `trial` or `deciding` (today's `dueReminder` accepts `pilot` and `deciding`) and only while the instance may act; a late run sends only the one that still fits. A new end date (extension) clears both timestamps. | `club_core/lib/access-notices.ts` | Enqueue failure fails the command; the writer's job retries the day; the dispatch key makes it idempotent. |
| Restriction notice | `grace`, `read_only`, `del30`, `del7`, each once per restriction start (today's `dueLapseNotice`), only while restrictions are active; cleared with the stage. | same | same |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator | Reads the state (route, banner, settings section); while restricted, reads the panel and requests the export. | the session's own tenant and organization | `club_core.manage` (read route, as today) |
| Other club users (coach, guardian, member) | While restricted: the message page and the data-subject rights only. | session tenant | — |
| Writer's club job | Sets or clears the state; the command enqueues the club notices. | `jobCommandContext` of that one club; `system_job` grant | `system_job` grant (no feature) |
| Operator (shell) | `pilot_register access-state sync`; `club_core access-state clear --slug` | `sync` lists clubs through `clubsWithJobState`, `clear` finds one club through `lookupClubForOffboarding`; both are **new callers** of approved lookups and need their own `AGENTS.md` entries (Q-AS02); every further step runs in one club's scope | shell only |

Every `club_core` read of the state uses the caller's trusted scope: the session's tenant (guards, route), a sessionless intake's already narrowed club (D-024 lookup, unchanged), or the one club `account_links` names (its own `AGENTS.md` exception; it now reaches `club_core_access_states` of that club through `account_links.clubAccess` instead of the register row, a changed target named in Q-AS02). The `pilot_register` exception entry in `AGENTS.md` loses the lapse guards and the linked-club hook and gains: the daily job's and the operator commands' sync, which writes one club's `club_core_access_states` row through `club_core.access_state.set` in that club's own scope, and the shell `access-state sync`. `club_core`'s offboarding entry gains `access-state clear` (*Rollout*; all in Q-AS02).

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Access state row, command, read service | app-own | `club_core` | command `club_core.access_state.set`, DI `clubCore.accessState` | DD-AS01 |
| Reminder and restriction notices to club admins | reuse | `foundation` dispatch, `people.personDirectory` (optional), notifications | dispatch keys unchanged | same delivery as today |
| Offboarding notice | reuse | `club_core.clubs.offboard` | called by the writer | DD-AS06 |
| API guard | reuse | `apiRequestGuard` DI seam in `src/app/api/[...slug]/route.ts` | registered by `club_core/di.ts` while active | no new seam |
| Public intake | reuse | `foundation/lib/public-intake.ts` | `clubCore.publicIntake` | rename only |
| Linked clubs | reuse | `account_links/services/club-lapse.ts` (renamed `club-access.ts`) | `account_links.clubAccess` | rename only |
| Pilot dates and lapse moves | stays | `pilot_register` | writer | operator tool (D-063) |
| Usage counters | reuse | `@vereino/core` `usage-metrics.ts` | `clubUsageCounts.<module>` | rename only |

## Architecture and Data Flow

```text
pilot_register:daily (club job, club scope)
  -> pilot_register.pilots.advance_status / advance_lapse   (operator-scope row; offboard notice via club_core.clubs.offboard)
  -> pilot_register.pilots.sync_access_state
       -> club_core.access_state.set (club scope, system_job)  -> club_core_access_states (upsert / soft delete)
                                                               -> due club notice -> foundation dispatch (club admins)
                                                               -> audit entry (club tenant)
  -> pilot_register.pilots.mark_reminder_sent / mark_lapse_notice_sent   (operator copy only, own timestamps, ':operator' keys)
  -> pilot_register.usage.record_day   (isolated, last)

operator command / subscriber changing a row -> after commit: sync_access_state (club scope)

club admin  -> GET /api/club_core/access-state -> clubCore.accessState.viewOf -> banner / settings widgets
any request -> apiRequestGuard (club_core, while active) -> clubCore.accessState.restrictedClubOf(session tenant)
any command -> club_core.access-read-only interceptor    -> same
/club, /backend pages -> club_core.access-restriction middleware -> /club/lapsed
public intake -> assertClubTakesPublicData -> clubCore.publicIntake (club_core, while active)
account_links -> account_links.clubAccess (club_core) -> readRefused / assertWritable
```

- **Module boundaries:** `club_core` never imports `pilot_register`; `pilot_register` reaches the club only through the command id and the DI token (unit test TEST-AS06). `account_links`, `foundation` and the intakes never import either; they ask optional DI tokens.
- **Extension points:** the existing spots `backend:layout:top` and `club_core:settings:after-form` (the settings section moves into `club_core`, but stays a widget on its own spot so a later writer may add its own section), `apiRequestGuard`, the global command interceptor (`targetCommand: '*'`), backend and frontend page middleware, the two optional services.
- **Compatibility:** responses, error codes, texts, URLs (`/club/lapsed`), dispatch keys, spot ids and priorities stay. Changed: the read route path (old path kept as alias), the widget, interceptor and middleware ids, the DI token names, the in-app types for new notices (old types kept registered), the `@vereino/core` export names.

## User Journeys

### Journey J-AS01 — A club approaching its end

1. The writer's daily job moves the pilot to `deciding` at `end − 30` and syncs the state (`status: deciding`).
2. `access_state.set` stores it, finds the 30-day reminder due, enqueues the in-app notice and e-mail to every club administrator (club language) and returns `notices: [{ kind: 'ending_30' }]`; the writer sends the operator's e-mail.
3. The administrator sees the "ending" banner on every panel page and the dates in the club settings, as today.
4. The next day the command runs again: nothing is due, nothing is sent (timestamp set). A retry of a failed day re-enqueues under the same key and sends nothing twice.

### Journey J-AS02 — A lapsed club becomes read-only (switch on)

1. The writer moves its row to `read_only`, starts the 90-day offboarding notice (DD-AS06) and syncs `restriction: { stage: read_only, … }`.
2. `access_state.set` enqueues the read-only notice; from now on `clubCore.accessState.restrictedClubOf` answers the club.
3. A coach's API call gets 403 `club_access_lapsed`, the coach's `/club` pages redirect to `/club/lapsed`; the administrator's write gets 403 `club_read_only`, the export request and the data-subject rights still run; a public section application gets 403 `club_unavailable`; a guardian's "All clubs" view leaves the club out.
4. The operator marks the club paid: the writer clears the lapse, withdraws the notice and syncs `restriction: null`; access is back on the next request.

### Journey J-AS03 — No writer

1. `pilot_register` is removed from `src/modules.ts`. No job writes a state; existing rows (if any) stay but no new notices are sent.
2. While the switch is off nothing is shown as a restriction and nothing is restricted. With the switch on, a stored restricting row would still restrict: the operator clears it with `yarn mercato club_core access-state clear --slug <slug>` (shell, system job grant) before removing the writer (*Rollout*).

## UI and Interaction Contracts

No new UI. Three existing surfaces move module and keep their markup, texts (catalog keys move from `pilot_register.*` to `club_core.access.*` with identical `en`/`pl` values), `data-testid` values (DD-AS09: the `pilot-register-*` test ids stay as they are, so no older test changes; renaming them is a later cleanup) and states.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| Panel banner on `backend:layout:top` (priority 110) | "ending" / "ended" / stage banner with the dates and contact | `GET /api/club_core/access-state` (`nullWhenForbidden`, same query rules as today) | `club_core/widgets/injection/offboarding-banner` | as today (`pilot_register/widgets/injection/pilot-banner`) | none shown on loading, null, 403, error | REQ-AS02 |
| Club settings section on `club_core:settings:after-form` (priority 100) | read-only dates, status, stage, contact | same | `pilot_register/widgets/injection/pilot-settings` | as today | loading skeleton, hidden on null | REQ-AS02 |
| `/club/lapsed` (member app) | message page for users without `club_admin` of a restricted club | the club's own name and contact phone from `clubCoreSettings` (as today; no read of the state) | `pilot_register/frontend/club/lapsed/page.tsx` | as today | — | REQ-AS04 |

- **Behavior, responsive, accessibility, theming:** unchanged; verified by the existing tests TEST-PR06, TEST-PR07, TEST-PR09 (both locales via catalogs).

## Data Models

### `ClubAccessState` (`club_core_access_states`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | uuid | primary key | no | immutable |
| `tenant_id` / `organization_id` | uuid, required | unique (`tenant_id`, `organization_id`) where `deleted_at is null`; index (`tenant_id`, `restriction_stage`) | no | the command's club scope only |
| `source` | text, required | — | no | the writer's module id (`pilot_register`); audit only |
| `status` | text, required | — | no | access status enum |
| `term_ends_on` | date, null | — | no | club calendar date |
| `first_paid_month` | date, null | — | no | first day of a month |
| `price_guaranteed_until` | date, null | — | no | — |
| `contact_email` | text, null | — | no (a business address of the operator, not personal data) | e-mail format; written daily, so a changed `VEREINO_OPERATOR_CONTACT_EMAIL` shows after the next sync |
| `restriction_stage` | text, null | see index | no | `grace` / `read_only` / `due_for_deletion` |
| `restriction_started_on`, `read_only_from`, `deletion_date` | date, null | — | no | all set with the stage or all null |
| `ending_30_sent_at`, `ending_7_sent_at` | timestamptz, null | — | no | cleared when `term_ends_on` changes |
| `grace_notice_sent_at`, `read_only_notice_sent_at`, `deletion_30_sent_at`, `deletion_7_sent_at` | timestamptz, null | — | no | cleared when the stage is cleared or `restriction_started_on` changes |
| `created_at`, `updated_at`, `deleted_at` | timestamptz | — | no | `updated_at` is informational (no client edits the row) |

- Holds no personal data. Joins `CLUB_CORE_CLUB_TABLES` (`club_core/lib/club-tables.ts`) in the same PR: a club's export carries its row and `delete-club` deletes it (lesson `new-tenant-table-joins-the-club-tables-list`).
- One additive migration in `club_core` (Q-AS01). No data copy (DD-AS07).
- `pilot_register_pilots` keeps its columns; `reminder_30_sent_at`, `reminder_7_sent_at` and the four `lapse_*_sent_at` stop being written (Non-goals).

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| command | `club_core.access_state.set` | `system_job` grant for the club (`authorizeScoped`, as `club_core.clubs.offboard`) | `{ source: string, state: null \| { status, termEndsOn, firstPaidMonth, priceGuaranteedUntil, contactEmail, restriction: null \| { stage, startedOn, readOnlyFrom, deletionDate } } }` (zod, `club_core/data/validators.ts`) | `{ changed: boolean, notices: { kind: 'ending_30' \| 'ending_7' \| 'grace' \| 'read_only' \| 'del30' \| 'del7', recipients: number, dispatchIds: string[] }[] }`; audit entry in the club tenant, not undoable | 403 without the grant; 422 invalid input; row lock (`PESSIMISTIC_WRITE`) on the club's row, idempotent for equal input | REQ-AS01, REQ-AS03 |
| `GET` | `/api/club_core/access-state` | auth + `club_core.manage` | — | `200 { accessState: ClubAccessStateView \| null }` with `status`, `termEndsOn`, `daysLeft`, `firstPaidMonth`, `priceGuaranteedUntil`, `contactEmail`, `banner`, `restrictionStage`, `readOnlyFrom`, `deletionDate`; `no-store` | 401, 403 | REQ-AS02 |
| `GET` (deprecated alias) | `/api/pilot_register/club-status` | unchanged | — | unchanged shape `{ pilot }`, now read through `clubCore.accessState` and mapped back (`trial` → `pilot`, …); `Deprecation` header; removed after the deprecation window | unchanged | REQ-AS02 |
| shell | `club_core access-state clear --slug <slug>` | shell only, through `lookupClubForOffboarding` (existing exception) | — | clears one club's state through the command | unknown slug → exit 1 | REQ-AS05 |
| shell | `pilot_register access-state sync [--tenant --org]` | shell only, `clubsWithJobState` (existing exception) | — | runs the sync step per club | per-club failures listed, exit 1 | REQ-AS07 |

- Error codes `club_read_only`, `club_access_lapsed`, `club_unavailable` move from `pilot_register/lib/error-codes.ts` to `club_core/lib/error-codes.ts` with the same status (403) and bodies.
- The route uses a custom guarded handler (no CRUD factory: read-only, one row) with per-method `metadata` and `openApi`; cross-club probes in `_fixtures/isolation/inventory/club_core.json` (a club B session reads only its own state; seed a state for club A in `seed-club_core.ts`).

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `pilot_register:daily` → `pilot_register.pilots.sync_access_state` | `pilot_register` | `club_core.access_state.set` | state upsert, due club notice | the whole day retries; dispatch keys and timestamps make it idempotent |
| due notice | `club_core` | foundation dispatch → in-app type `club_core.access_ending` / `club_core.access_restricted`, e-mail templates of the same ids | club administrators (`people.personDirectory` `club_admin` holders, optional; none without `people`) | keys `pilot:<org>:<end>:<days>`, `pilot-lapse:<org>:<start>:<notice>` unchanged |
| `mark_reminder_sent`, `mark_lapse_notice_sent` (operator half only) | `pilot_register` | foundation dispatch | operator e-mail (`operator_pilot_ending`, `operator_pilot_lapse`, unchanged) | the register's own timestamps and the `:operator` keys, independent of the club notice (DD-AS10) |
| operator command or subscriber changes a row | `pilot_register` | `club_core.access_state.set` (after commit) | the club sees a decision on its next request | failure logged; the daily sync repairs it |

- The stored in-app types `pilot_register.pilot_ending` and `pilot_register.pilot_lapse` stay registered (by `club_core`, same keys and links) so stored notifications render; `web_push/lib/categories.ts` adds `club_core.access_ending` beside `pilot_register.pilot_ending` (both `reminder`); the restriction types stay without push, as today (no new push behaviour).
- No new club job key and no change to `SWEEP_SCHEDULES` / `CLUB_JOBS` (DD-AS04).

## Security, Privacy, and Compliance

- **Authorization:** the command only with a `system_job` grant for the club (a club user, even `club_admin`, cannot set or clear it); the route with `club_core.manage`; the guards use the scope contract's `club_admin` grant, never a role name (as today).
- **Tenant isolation:** every read keyed on the trusted session tenant (one club = one tenant) or an already narrowed club; the operator tenant is no longer read on club requests. A club B probe on the route answers its own state, never A's (TEST-AS05).
- **Sensitive data:** none stored. The audit entry holds the state fields only.
- **Abuse and failure modes:** a guard read failure fails closed for the guard that fails today the same way (API guard and interceptor: the error propagates as 500, as now; page middleware keeps the page, the API guard still refuses). The data-subject rights stay reachable in every stage (allow-lists moved verbatim).

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-PR06-reminders (existing, adjusted) | integration | counted pilot at `end − 30` | daily job | administrators' in-app + e-mail once, operator e-mail; reads the state instead of the old timestamps | REQ-AS03 |
| TEST-PR07-no-decision (existing, adjusted) | integration + UI | `no_decision` pilot | daily job, open panel | "ended" banner, settings section via `/api/club_core/access-state` | REQ-AS02 |
| TEST-PR09-lapse-rule (existing, adjusted) | integration + UI | switch on, lapsed pilot | each stage, then *Mark as paid* | the same 403 codes, `/club/lapsed`, export allowed, rights allowed; after *Mark as paid* the next request is not refused (no daily run in between) | REQ-AS04 |
| ISSUE-1262, ISSUE-1282 (existing, adjusted in phase 2) | integration | today they write `lapse_stage` into `pilot_register_pilots` directly; they seed the state through the command (or run the sync) instead | as today | unchanged results | REQ-AS04 |
| ISSUE-1125, ISSUE-629, ISSUE-628 (existing) | integration | as today | as today | unchanged results; ISSUE-628 inventory gains the new route; `_fixtures/pilot-register.ts` reads the state route and the state's timestamps where it read the old ones | REQ-AS04, REQ-AS06 |
| TEST-AS01-access-state-command | integration | two clubs, no `pilot_register` writer involved | run `club_core.access_state.set` through a job context; try it with a club admin session | row upserted and cleared, audit entry, 403 for the admin, 422 for a partial restriction | REQ-AS01 |
| TEST-AS02-no-writer | integration | switch on; a club with no state row (no writer ever ran for it) | as that club: open the panel, run a write, send a public section application | no banner, no 403, the intake is accepted (the switch-off case stays in TEST-PR09; the build without `pilot_register` is Phase 2's exit gate) | REQ-AS05 |
| TEST-AS05-access-state-isolation | security | clubs A and B with states | B session reads the route | B's state only (inventory probe) | REQ-AS02 |
| TEST-AS06 (unit) | unit | file tree of `pilot_register/` | scan | no `apiRequestGuard` registration, no command interceptor, no `backend/middleware.ts` or `frontend/middleware.ts`, no `frontend/club/**` page, no injection widget on `backend:layout:top` or `club_core:settings:after-form`, no `PUBLIC_INTAKE_SERVICE` or `account_links.club*` registration | REQ-AS07 |
| unit (interceptor) | unit | `club_core/lib/access-state.ts` allow-list | every `pilot_register.*` command id with `auth: null` and with an operator-tenant actor | not refused (DD-AS11) | REQ-AS04 |
| unit, 100 % | unit | `club_core/lib/access-state.ts`, `lib/access-notices.ts`, `pilot_register/lib/access-state-map.ts`, `packages/core/src/usage-metrics.ts` | — | coverage gate | all |

## Implementation Phases

### Phase 1 — The state, its command, its read and its notices in `club_core`; `pilot_register` writes it

- **Depends on:** Q-AS01, Q-AS02 approved.
- **Outcome:** the banner, the settings section and the end and lapse notices to club administrators come from `club_core`; `pilot_register` writes the state daily. Guards still in `pilot_register` (they read its own row, written the same day).
- **Why this order / value delivered:** the state must exist and be written before anything can read it; the UI and notices move with no behaviour change.
- **Deliverables:** entity + migration + `club-tables.ts` row; `lib/access-state.ts`, `lib/access-notices.ts` (pure); `commands/access-state.ts`; `services/access-state.ts` + DI `clubCore.accessState`; `api/access-state/route.ts`; widgets `access-banner`, `access-settings`; e-mail templates and in-app types (new + old ids); i18n `club_core.access.*`; `club_core access-state clear` CLI; `pilot_register`: `lib/access-state-map.ts`, `sync_access_state` step, `access-state sync` CLI, old route as alias, widgets and club-admin notice code removed; isolation inventory; `web_push` categories.
- **Independent slices / estimated commits:** core state + command (1), read route + widgets (1), notices (1), writer + CLI (1), tests (1).
- **Requirements closed:** REQ-AS01, REQ-AS02, REQ-AS03
- **Tests:** TEST-AS01, TEST-AS05, TEST-PR06, TEST-PR07, ISSUE-1125, ISSUE-628, ISSUE-629
- **Validation:** `yarn db:generate` (review SQL), `yarn generate`, `yarn verify`, the listed integration tests one id per run.
- **Exit gate:** the listed tests pass locally; banner and settings section identical in both locales at 375 px.

### Phase 2 — Guards and seams move to `club_core`

- **Depends on:** Phase 1 exit gate; Q-AS02.
- **Outcome:** every restriction reads the club-scoped state; `pilot_register` registers no guard, middleware, page, intake service or `account_links` hook.
- **Deliverables:** `AGENTS.md` exception entries (the PR that changes the reads), `docs/ops/clubs.md`, `club_core/README.md`, `BACKWARD_COMPATIBILITY.md` rows for phases 1–2; `club_core/commands/interceptors.ts` (`club_core.access-read-only`), `club_core/di.ts` registers `apiRequestGuard` and `clubCore.publicIntake` while active and `account_links.clubAccess` always (inert when inactive); `backend/middleware.ts`, `frontend/middleware.ts` (`club_core.access-restriction`), `frontend/club/lapsed/page.tsx`; error codes moved; `foundation/lib/public-intake.ts` token renamed; `account_links/services/club-access.ts`; removals in `pilot_register`; TEST-AS06.
- **Requirements closed:** REQ-AS04, REQ-AS05, REQ-AS07
- **Tests:** TEST-PR09, ISSUE-1262, ISSUE-1282, TEST-AS02, TEST-AS06
- **Validation:** `yarn generate`, `yarn verify`, the listed integration tests.
- **Exit gate:** the listed tests pass; a local build with `pilot_register` removed from `src/modules.ts` starts and the login smoke passes (recorded in the PR).

### Phase 3 — Generic usage counter names and docs

- **Depends on:** none (may run beside Phase 2).
- **Deliverables:** `packages/core/src/usage-metrics.ts` renames; the four `di.ts` files and their contributors; `pilot_register/services/usage.ts` resolves the new tokens; `BACKWARD_COMPATIBILITY.md` rows for the usage seams. Whichever phase lands last sets `Status: Implemented` and moves the spec to `implemented/`.
- **Requirements closed:** REQ-AS06
- **Tests:** TEST-US01-usage-daily-counts, unit coverage of `usage-metrics.ts`.
- **Exit gate:** `yarn verify` green; `grep -r pilotRegisterUsage packages` finds nothing.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-AS01 | J-AS01 | `club_core_access_states`, `club_core.access_state.set` | 1 | TEST-AS01 | AS-AC-01 |
| REQ-AS02 | J-AS01, banner, settings | `GET /api/club_core/access-state` | 1 | TEST-PR07, TEST-AS05 | AS-AC-02 |
| REQ-AS03 | J-AS01, J-AS02 | dispatch keys, in-app types | 1 | TEST-PR06, TEST-PR09 | AS-AC-03 |
| REQ-AS04 | J-AS02, `/club/lapsed` | error codes, guards | 2 | TEST-PR09, ISSUE-1262, ISSUE-1282 | AS-AC-04 |
| REQ-AS05 | J-AS03 | switch, no writer | 2 | TEST-AS02 | AS-AC-05 |
| REQ-AS06 | — | DI tokens, `@vereino/core` exports | 2, 3 | TEST-US01, unit | AS-AC-06 |
| REQ-AS07 | — | command + DI service only | 2 | TEST-AS06 | AS-AC-07 |

## Rollout, Migration, and Rollback

1. Phase 1 deploy: the migration creates the empty table; right after it, `yarn mercato pilot_register access-state sync` writes the state of every counted club (DD-AS07). Until then the banner is absent for at most the deploy window (the switch is off in production, so no restriction depends on it).
2. Phase 2 deploy: the guards switch from the register row to the state. Both were written by the same daily job, so the answer does not change; the sync in step 1 makes them equal before the switch-over.
3. Removing the writer later (D-063 point 4): clear restricting states with `club_core access-state clear` first, or keep the switch off.
4. Rollback: phase 1 and 2 revert as code; the table stays (additive) and is simply not read. No data is lost: `pilot_register_pilots` keeps every column.
5. Docs: `docs/ops/clubs.md` (the lapse rule section names `club_core` and the sync command), `AGENTS.md` (the pilot register exception loses "the lapse guards … read only the lapse stage of the row …" and the `account_links.clubLapse` hook; no new exception for `club_core`, its reads are in scope), `BACKWARD_COMPATIBILITY.md` rows for the route alias, the DI tokens, the in-app types and the `@vereino/core` exports.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| State and register row disagree (sync step failed) | a club restricted a day late or early | the sync step is the last club step of the same job; a failure raises the job's problem and retries the day; the operator's detail shows the register row, `club_core access-state` shows the state | one day of drift on repeated failure |
| A notice is sent twice at the switch-over | duplicate e-mail | dispatch keys unchanged; the dispatch refuses a second enqueue under a key | none |
| A notice is missed at the switch-over (timestamps not copied) | none: the core re-evaluates and the key exists → `exists`, timestamp set | — | none |
| A stored restricting state outlives a removed writer | club stays restricted with the switch on | J-AS03 clear command; switch off by default | operator error |
| Per-request guard read | one indexed lookup per API request while active (as today, now in the club's own tenant) | index (`tenant_id`, `restriction_stage`) | same as today |
| Contact address changes show a day late | stale contact in the banner for ≤1 day | sync CLI after changing the env | accepted |

## Acceptance Criteria

- [x] **AS-AC-01** — `club_core.access_state.set` upserts and clears one club's state with an audit entry; a club administrator's call is refused (403).
- [x] **AS-AC-02** — The banner and the settings section show the same texts and dates as before for `deciding`, `no_decision` and each stage, read from `GET /api/club_core/access-state`.
- [x] **AS-AC-03** — REQ-PR08 and the REQ-PR12 notices hold: each club notice once, the operator's copy once, same keys.
- [x] **AS-AC-04** — REQ-PR12 holds with the same codes `club_read_only`, `club_access_lapsed`, `club_unavailable`, the same allow-lists and `/club/lapsed`.
- [x] **AS-AC-05** — With `pilot_register` disabled the app builds and starts and nobody is restricted; with the switch off a stored stage restricts nothing and is not shown.
- [x] **AS-AC-06** — No source file names `pilotRegisterUsage`, `pilotRegisterPublicIntake` or `account_links.clubLapse`; usage counts are unchanged (TEST-US01).
- [x] **AS-AC-07** — TEST-AS06 passes: `pilot_register` reaches clubs only through the command and the DI service.
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md` (exceptions, club tables, isolation inventory, contracts), `.ai/guides/spec-delivery.md`, `BACKWARD_COMPATIBILITY.md` |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | J-AS01–J-AS03 map to phases 1–2 |
| Platform-native reuse and extension points were chosen before custom code | pass | existing spots, `apiRequestGuard`, interceptors, dispatch |
| UI contracts identify references, canonical components, and theme/state coverage | pass | no new UI; moved surfaces unchanged |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | *Implementation Phases* |

Verdict: `Implemented — phase 1 (#1534), phase 2 (#1613) and phase 3 (#1529, usage counter names) landed; Q-AS01 and Q-AS02 approved by the owner on #1529 (2026-12-13)`.

## Resolved assumptions (autonomous defaults)

Applied by the autonomous spec run on #1529 (2026-12-13) and confirmed by the owner on #1529 (2026-12-13): every default below stands.

| Question (from #1529) | Default applied | Rationale |
|---|---|---|
| Data: copy existing values in a migration, or write them again? | Write again: no data migration; `pilot_register access-state sync` runs once right after the deploy (DD-AS07) | a `club_core` migration must not read another module's table; the sync closes the banner gap; no live instance depends on a stored stage (switch off by default) |
| Who decides the dates? | The writer computes all dates (end, first paid month, guarantee, stage dates); the core derives only days left, the banner and which notice is due (DD-AS03) | pilot rules leave with the operator tool |
| Offboarding notice: should setting `read_only` start it? | No: the writer keeps calling `club_core.clubs.offboard` (DD-AS06) | keeps a pilot rule (90 days) out of the generic command |
| Stored notifications under the old types | Keep `pilot_register.pilot_ending` and `.pilot_lapse` registered (in `club_core`) so stored rows render; new notices use `club_core.access_ending` / `club_core.access_restricted` (DD-AS08) | no data rewrite; one deprecation window |
| Switch name `VEREINO_PILOT_LAPSE_RULE` | Keep (DD-AS05) | protected ops variable; an alias can come later |

## Open Questions

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-AS01 | ⚠ Ask First: approve the additive migration in `club_core` that creates `club_core_access_states` (*Data Models*), with no data copy (DD-AS07)? | Władek Kuć | phase 1 | Resolved 2026-12-13: approved by the owner on #1529 (additive `club_core` migration creating `club_core_access_states`, no data migration; `pilot_register access-state sync` runs once after the deploy, DD-AS07) |
| Q-AS02 | ⚠ Ask First: approve the contract changes — read route `GET /api/club_core/access-state` (old `/api/pilot_register/club-status` kept one deprecation window as an alias), the command `club_core.access_state.set`, the DI renames `pilotRegisterPublicIntake` → `clubCore.publicIntake`, `account_links.clubLapse` → `account_links.clubAccess`, `pilotRegisterUsage.<module>` → `clubUsageCounts.<module>` (no aliases, DD-AS08), the new in-app types with the old ones kept registered, the moved widget, interceptor and middleware ids, the changed `pilot_register:daily` result (a `sync` entry; `reminder` and `lapseNotice` report the operator copy only), and the `AGENTS.md` entries for the new callers (`pilot_register access-state sync` over `clubsWithJobState`, `club_core access-state clear` over `lookupClubForOffboarding`, the writer's sync into one club's `club_core_access_states`, `account_links.clubAccess` reading that table instead of the register row)? The new command id and DI tokens are declared protected, since the private repository will consume them (D-063 point 4). | Władek Kuć | phases 1, 2, 3 | Resolved 2026-12-13: approved by the owner on #1529 — the contract changes as listed in this question (the route move with the old path as a deprecated alias, `club_core.access_state.set`, the DI renames `clubCore.publicIntake`, `account_links.clubAccess`, `clubUsageCounts.<module>`, the new in-app types with the old ones kept registered, the `AGENTS.md` entries for the new callers of approved lookups) |
| Q-AS03 | Confirm the access status values `awaiting_start`, `trial`, `deciding`, `paid`, `ended`, `no_decision` (the writer maps `awaiting_activation` and `pilot`), or keep the pilot register's own values? | Władek Kuć | no | Resolved 2026-12-13: the default stands (owner on #1529): the generic values (D-063 point 2) |
| Q-AS04 | Keep the club-facing texts that say "Pilot" ("Pilot" section title, banner texts) as they are, or reword them generically ("Free period")? | Władek Kuć | no | Resolved 2026-12-13: the default stands (owner on #1529): keep the texts (behaviour stays the same; a wording change is its own story) |
| Q-AS05 | Add generic aliases for `VEREINO_PILOT_LAPSE_RULE` and `VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION` once `pilot_register` leaves the repository? | Władek Kuć | no | Resolved 2026-12-13: the default stands (owner on #1529): not now (DD-AS05) |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-13-vereino-club-access-state/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
