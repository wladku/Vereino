# Vereino — "Start of the club" checklist in the administrator's panel (E54)

**Date**: 2026-12-19
**Status**: Implemented — phases 1–3 landed (#1843, #1844, #1845); built on the owner decision of 2026-12-21 on [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519) (spec story #1760, epic E54 #1757): Q-CS10 (Ask First) approved as specified; Q-CS01…Q-CS09 and Q-CS11 resolved with the recommended defaults.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

The ten first steps of a new club exist today only in the operator runbook (`docs/ops/clubs.md` §5). This spec puts them on the club administrator's panel dashboard (`/backend`) as one widget, **"Start of the club"**.

- **What the administrator sees:** one line per step. Each line shows whether the step is done and links to the page where the administrator does it. The ten steps are settings, structure, season, groups, families, fees, online payment, coaches, club page and the first coach signing in.
- **How "done" is decided:** from data the club already has (counts and settings). The administrator never ticks anything by hand, and nothing new is stored.
- **Who computes each line:** the module that owns the data. Each module registers an optional DI contributor `clubStartSteps.<module>`. The widget's route asks the contributors and reads no other module's tables, the same pattern as `clubUsageCounts.<module>` of the usage statistics (#1396). E53 (#1756) later adds its own line, "families invited", through the `people` contributor.
- **When the club is set up:** once every required step is done, the widget folds to one line, "KS Victoria is set up". A platform dashboard card cannot remove itself (see DD-CS05). A real dismiss would use the platform dashboard layout (Q-CS06), never a new table.
- **What is reused:** the dashboard widget host of the `dashboards` module; the optional contributor pattern of `@vereino/core` (`usage-metrics.ts`); the services that already answer each step, such as `readStripeKeys` and `activeAccountSignIns`; the club vocabulary (`club_core/lib/vocabulary.ts`); and the existing pages of every step.
- **No new table, no migration, no new module, no new dependency, no new job.** There is one new read route, an Ask First item (Q-CS10) the owner approved on 2026-12-21.
- **Smallest coherent outcome (phase 1):** the KS Victoria administrator opens `/backend` and sees the five `club_core` and `groups` steps (settings, structure, season, groups, club page), each with its state and link.

## Problem Statement

- **Today.** After the operator creates a club (`docs/ops/clubs.md` §2–4), the operator sends the administrator the first-steps list by e-mail, and the operator stays on call while the administrator works through it (§5). The panel dashboard has single-purpose widgets that each show one problem, such as `people.dashboard.sectionsWithoutCoordinator`, `payments` overdue or `activities` sessions needing a coach. Nothing shows the setup progress, and nothing tells the administrator what comes next.
- **Why it matters.** The January plan (gap analysis, *Result*) is to onboard several clubs on staging. Each onboarding needs the operator on call today. A volunteer administrator who sets up the club in an evening without help is what makes that plan possible. The order also matters: groups must exist **before** the import (§5 step 4), or the import's `group` column finds nothing. A checklist that shows the order prevents that mistake.
- **Evidence.** Gap analysis P3 (rank 3; checked on `db9c98ca8`, re-checked for this spec on `738761cc3`): no setup widget exists under `packages/app/src/modules/*/widgets/dashboard/`, and every page the runbook names exists (see *Domain Vocabulary*).

## Overview and Success Measures

- **Primary outcome:** a new club's administrator finishes the required steps without contacting the operator. Target: the next two clubs onboarded on staging in January 2027 need no operator call for §5 steps 2–9.
- **Leading indicators:** the time from the club's creation to its first coach signing in. It is visible in the pilot register (`pilot_register`, the club's dates and the `auth.login.success` subscriber) without new measurement.
- **Baseline:** unknown. The pilot clubs so far were set up with the operator. Measurement plan: the operator notes in each onboarding issue whether a call was needed.
- **Market / product reference:**
  - Setup checklists in SaaS admin panels: Stripe's "Get started" list, Shopify's setup guide and GitHub's repository "Quick setup". **Adopted:** steps derived from real data, so a step done by another route still counts, a link per step, and a fold when finished.
  - **Rejected:** manual ticking, which can disagree with the data; progress stored per user, which would need a table; a forced wizard, because the administrator may do the steps in any order and some steps are optional.

## Goals

- **REQ-CS01** — The club administrator sees, on the panel dashboard, one line per start step with its state (done, not done, not available) and a link to the page that does it.
- **REQ-CS02** — Each step's state comes from the data of the module that owns it, through that module's optional DI contributor. The route of the widget reads no other module's table. A module that is switched off contributes no line.
- **REQ-CS03** — The steps appear in one fixed order (the runbook's), from one catalogue in `@vereino/core`. A later step (E53 "families invited") is added by a catalogue entry and its module's contributor, with no change to the widget.
- **REQ-CS04** — Optional steps (fees, online payment) are marked optional and do not hold back completion.
- **REQ-CS05** — When every required step is done, the widget folds to a one-line completed state. Nothing is stored for this.
- **REQ-CS06** — Only a user with `club_core.manage` (and the dashboard's `dashboards.view`) gets the widget and the route. The route answers for the session's own club only (D-034).
- **REQ-CS07** — A contributor that fails does not break the widget. Its lines show "could not check" and the other lines still show.

## Non-goals

- No manual ticking, no notes and no per-step dates.
- No new table, column or migration. No stored "dismissed" flag (DD-CS05).
- No notifications, e-mails or reminders about unfinished steps.
- No checklist for the coordinator, coach, treasurer or guardian. Their phone screens (`/club`) are unchanged (Q-CS07).
- No operator view of every club's progress. The pilot register already holds the dates (`pilot_register`), and an operator view would be a separate request.
- No step for "set the password". The administrator who sees the widget has already signed in.
- The "families invited" step itself belongs to E53 (#1756, #1759). This spec only defines how E53 adds it.

## Proposed Solution

1. **A step catalogue in `@vereino/core`** (`packages/core/src/club-start-steps.ts`, framework-free). It lists each step's key, owning module, position, whether it is required, its page (`href`) and its i18n label key. The catalogue also fixes the keys each module may answer, so a contributor cannot answer another module's step. This is the shape of `USAGE_CONTRIBUTOR_MODULES` and `USAGE_MODULE_METRICS` in `usage-metrics.ts`.
2. **An optional contributor per module.** Each owning module registers `clubStartSteps.<module>` in its `di.ts`. A contributor gets the trusted club scope and an `EntityManager`, and returns `{ [stepKey]: { done: boolean } }` for its own keys only. It reads its own tables or its own services.
3. **One read route in `club_core`**, `GET /api/club_core/start-checklist` (Ask First, Q-CS10). The route takes the scope from the session, resolves the registered contributors, calls them in parallel with a time limit, validates each answer against the catalogue, and returns the ordered lines. The route belongs to `club_core` because `club_core` owns the club and its administrator's tasks. It is also the module that is always on.
4. **One dashboard widget** `club_core.dashboard.startChecklist` (`club_core/widgets/dashboard/start-checklist/`). It reads the route with react-query and the platform API helper, and renders the lines or the completed state.

### Design Decisions and Alternatives

| ID | Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|---|
| DD-CS01 | States are derived from existing data, never ticked | A step done elsewhere (an import by the operator, a group copied from last season) counts at once; the list never disagrees with the club's data | Manual ticks | Needs a table; can lie |
| DD-CS02 | One optional DI contributor per module, keys fixed in a `@vereino/core` catalogue | AGENTS.md: no cross-module ORM reads; the same proven shape as `clubUsageCounts.<module>` (#1396) | The widget calls each module's list route from the browser (`/api/club_core/sections?pageSize=1`, …) | Ten requests per dashboard load, no "done" rule in one place, and a 403 on any route breaks the widget; also no single answer for a test to check |
| DD-CS03 | The route and widget live in `club_core` | `club_core` owns the club and is always enabled; its manage feature is the administrator's | A new module `club_start` | A module for one read route and one widget is noise; AGENTS.md asks first for new modules |
| DD-CS04 | Fees and online payment are optional steps | A club may not collect fees through Vereino (§5 step 6 "if the club collects fees"; step 7 "if the club takes card or BLIK") | All ten required | The widget would never fold for a club without fees |
| DD-CS05 | Finished = folded to one line, not removed | The platform `DashboardScreen` always draws the card frame and title around a widget (`@open-mercato/ui/backend/dashboard/DashboardScreen.tsx`); a widget cannot remove its own card. Removing it from the layout needs `dashboards.configure` (`PUT /api/dashboards/layout`), which `club_admin` does not hold (`packages/core/src/roles.ts`) | A stored "dismissed" flag | Needs a table (refused by the epic); see Q-CS06 for the layout route |
| DD-CS06 | Contributors run in parallel, each with a 3 s limit; a failure or a timeout gives that module's lines the state `unknown` | One slow module must not blank the dashboard (REQ-CS07) | Fail the whole route | One bad module would hide every step |
| DD-CS07 | The step page links are static `href`s in the catalogue | Every page already exists; the administrator holds every feature they need (`club_admin` grants `club_core.*`, `groups.*`, `people.*`, `payments.*`, `gateway_stripe.configure`) | A link resolved per user | No user who sees the widget lacks a page; the feature check of the route covers it |

## Domain Vocabulary and Business Rules

**Start step**: one line of the checklist, identified by a stable key. Its state is one of:

- `done`: the rule below holds;
- `open`: the rule does not hold;
- `unknown`: the contributor failed or timed out.

**Required** steps count towards completion; **optional** steps never block it. **Complete**: every required step that has a contributor is `done`.

Every rule reads only rows in the club's own tenant and organization, and only rows that are not deleted. "Today" is the club's day (club `timezone`).

| # | Key | Owner (contributor) | Required | Rule for `done` (source of truth) | Page (`href`) |
|---|---|---|---|---|---|
| 1 | `settings` | `club_core` | yes | Club settings have a short name, a bank account and a contact phone (`club_core_club_settings.short_name`, `bank_account`, `contact_phone` not empty). Consent texts, rules and privacy links are optional | `/backend/club/settings`; extra link `/backend/club/publication`, where the club phone is edited |
| 2 | `structure` | `club_core` | yes | At least one active section (`club_core_sections.is_active`) **and** at least one place (`club_core_places`). Institutions are optional | `/backend/club/sections` (the line also links places: `/backend/club/places`) |
| 3 | `season` | `groups` | yes | A season covers today or starts later (`groups_seasons.ends_on >= today`) | `/backend/groups/seasons` (the line also links age categories: `/backend/groups/age-categories`) |
| 4 | `groups` | `groups` | yes | At least one active group (`groups_groups.is_active`) | `/backend/groups/groups` |
| 4a (#2096) | `schedule` | `activities` | yes | At least one active group, and **each** active group (read through `groups.directory`, `listGroups`) has a planned series: an `activities_activities` row of that group with a `recurrence_rule`, `is_active`, not deleted, and `ends_on` null or on or after today. A one-off event is no schedule. Catalogue position 4.5, so the schedule is planned before the families are invited (gap analysis round 4, P43) | `/backend/activities/activities/create`, where a series is added (the line also links `/backend/activities/activities`) |
| 5 | `families` | `people` | yes | At least one participant in a group, **or** a committed import (`people_imports.status = 'committed'`). The membership half is read through the optional `groups.directory` service (`groups/services/directory.ts`), the same seam `people/services/usage-contributor.ts` uses for participant memberships; `people` never queries `groups_memberships`. Without `groups` only the import half counts. See Q-CS02 | `/backend/people/imports` |
| 6 | `fees` | `payments` | no | At least one fee (`payments_fees`, not deleted) | `/backend/payments/fees` |
| 7 | `online_payment` | `payments` | no | All three Stripe keys are stored **and** the integration is switched on (`readStripeKeys(...)`: `configured` and `enabled`, `payments/services/stripe-keys.ts`); test or live mode both count, so the line reads done before the club goes live (the page shows the mode) | `/backend/payments/online` |
| 8 | `coaches` | `people` | yes | At least one coach with an active account. A coach is a person with a `coach` or `assistant` group membership valid today, read through `groups.directory`, the definition `people/services/usage-contributor.ts` already uses for the `coach` usage metrics. The account comes from `activeAccountUserIds` (`foundation/services/accounts.ts`). Without `groups` the step is left out. See Q-CS11 | `/backend/people/persons` |
| 9 | `club_page` | `club_core` | yes | The club page is published (`club_core_club_settings.publication.enabled`, read through `club_core/lib/publication.ts`). See Q-CS03 | `/backend/club/publication` |
| 10 | `first_coach_sign_in` | `people` | yes | At least one person of step 8 has signed in at least once (`activeAccountSignIns`, the platform's `last_login_at`) | `/backend/people/persons` |
| (E53) | `families_invited` | `people` | decided by E53 | Defined by the E53 spec (#1759). It is added as catalogue position 5.5 (after `families`) | defined by E53 |

The 5 for `families` is a sort position, not a public number. The catalogue orders steps by a `position` number, so E53 can add a step between 5 and 6 without renumbering.

**Labels** come from the owning module's i18n catalog (`<module>.startChecklist.steps.<key>.title` and `.hint`). They use the club vocabulary for "section" (`club_core/lib/vocabulary.ts`, D-065), so a club that calls its sections "disciplines" reads "disciplines".

**Invariants:**

- A contributor answers only the keys the catalogue gives its module. Other keys are dropped and logged.
- A step whose module has no contributor (the module is switched off) is left out. It is neither shown nor counted.
- An answer that is not a boolean `done` gives `unknown`.

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator (`club_admin`, desktop) | Sees the widget and the route's answer; follows links | own club (session tenant and organization) | `dashboards.view` (widget host) + `club_core.manage` (widget metadata and route) |
| Coordinator, treasurer, coach, facility operator | Do not see the widget. The route answers 403 | — | lacks `club_core.manage` |
| Guardian, member, payer | No panel; nothing changes | — | — |
| Operator | Nothing new. Uses the pilot register | — | — |

- **Trusted scope:** the route takes `tenantId` and `organizationId` from the session (`trustedScopeOf`, `@/modules/foundation`). The route has no parameters. Each contributor receives only that scope.
- **No system scope.** Nothing here reads across clubs, so the AGENTS.md system-scope exceptions are untouched.
- **Read-only club (access state).** The route is a read, so the `club_core.access-read-only` interceptor does not stop it. A lapsed club's administrator still sees the list.
- **Phone-first:** the only actor is the administrator, who works on desktop (gap analysis *Lens*). The widget still works at 375 px (*UI*). No phone surface for other roles changes.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Module | Integration seam | Why |
|---|---|---|---|---|
| Dashboard host, card, refresh | reuse | `dashboards` (platform) | dashboard widget module (`widgets/dashboard/*/widget.ts`) | Same as the existing Vereino widgets (`people`, `payments`, `activities`, `facilities`, `enrolment`) |
| Step catalogue and contributor type | app-own (shared) | `@vereino/core` | pure module, exported from `src/index.ts` | Two or more modules use it (REQ-CS02); framework-free |
| Settings, structure, club page rules | app-own | `club_core` | `clubStartSteps.club_core` | Owns `club_core_club_settings`, sections, places |
| Season, groups rules | app-own | `groups` | `clubStartSteps.groups` | Owns seasons and groups |
| Families, coaches, first sign-in rules | app-own | `people` | `clubStartSteps.people`; the people contributor uses the foundation account helpers (`activeAccountUserIds`, `activeAccountSignIns`) | Owns persons, imports, roles; already counts sign-ins in `people/services/usage-contributor.ts` |
| Fees, online payment rules | app-own | `payments` | `clubStartSteps.payments`; reuses `readStripeKeys` | Owns fees and keys |
| Route and widget | app-own | `club_core` | `GET /api/club_core/start-checklist`, widget `club_core.dashboard.startChecklist` | DD-CS03 |
| Users and sign-in times | reuse | `auth` (platform), through `foundation` | `activeAccountSignIns` | Never read `users` directly |

## Architecture and Data Flow

```text
/backend (DashboardScreen) -> widget club_core.dashboard.startChecklist (react-query, readApiResultOrThrow)
   -> GET /api/club_core/start-checklist   [auth, club_core.manage; scope from session]
        -> clubStartChecklist service (club_core/services/start-checklist.ts)
             -> for each module in CLUB_START_MODULES with a registered clubStartSteps.<module>:
                  contributor.steps(em.fork(), scope)    (parallel, 3 s limit each)
             -> lib/start-checklist.ts (pure): validate against the catalogue, order, fold, compute complete
        <- { items, requiredDone, requiredTotal, complete }
```

- **Module boundaries:** each rule lives with the data it reads. `club_core` only orders and validates the answers. No ORM relation crosses a module.
- **Extension points:**
  - a dashboard widget, through the platform's discovery;
  - optional DI tokens: `container.hasRegistration(token)`, as `pilot_register/services/usage.ts` `usageContributors` does;
  - nothing in the platform is overridden.
- **Contract in `@vereino/core`:**

  ```ts
  export const CLUB_START_MODULES = ['club_core', 'groups', 'people', 'payments'] as const
  export type ClubStartModule = (typeof CLUB_START_MODULES)[number]
  export type ClubStartStepKey = 'settings' | 'structure' | 'season' | 'groups' | 'families' | 'fees'
    | 'online_payment' | 'coaches' | 'club_page' | 'first_coach_sign_in'
  export type ClubStartStep = { key: ClubStartStepKey; module: ClubStartModule; position: number; required: boolean;
    href: string; extraHrefs?: readonly string[]; labelKey: string; hintKey: string }
  export const CLUB_START_STEPS: readonly ClubStartStep[]
  export function clubStartStepsToken(module: ClubStartModule): string  // 'clubStartSteps.<module>'
  export type ClubStartStepsContributor<Em> = {
    steps(em: Em, scope: { tenantId: string; organizationId: string }): Promise<Partial<Record<ClubStartStepKey, { done: boolean }>>>
  }
  ```

  A contributor is built by a factory that captures the module's container, as `createPeopleUsageContributor(container)` is (`people/di.ts`). The container is needed for:
  - `readStripeKeys(container, scope)`;
  - the club's "today" (`clubToday(container, …)`, `groups/services/club-clock.ts`);
  - the `groups.directory` reads.

  Pure helpers in the same file are `stepsOfModule(catalogue, module)` and `foldClubStartAnswers(catalogue, answers)`. Both take the catalogue as an argument (the route passes `CLUB_START_STEPS`), so a unit test can fold a test-only catalogue (AC-CS03). The fold:
  - drops foreign keys;
  - turns a missing or malformed answer into `unknown`;
  - sorts by `position`;
  - counts required done and total. These are covered 100 % by unit tests (AGENTS.md coverage rule).
- **How E53 adds "families invited":** E53's PR adds one entry to `CLUB_START_STEPS` (key `families_invited`, module `people`, position `5.5`, `required` as E53 decides) and the key to the `ClubStartStepKey` union. It also adds the rule to `people`'s existing contributor and the label to `people/i18n`, and extends `TEST-CS04`. Nothing in `club_core` changes. If E53 lands **before** this spec's phase 3, phase 3 adds the step itself from E53's rule.
- **Compatibility:**
  - the new route and widget id are additive;
  - no existing route, event, entity or widget changes;
  - the catalogue export from `@vereino/core` is a new public export of an internal package (BACKWARD_COMPATIBILITY.md: an internal package API, additive).

## User Journeys

### Journey J-CS01 — The administrator sets up KS Victoria (desktop)

1. The KS Victoria administrator signs in from the invitation (§5 step 1) and lands on `/backend`. The widget "Start of the club" is on the dashboard. It shows "0 of 8 required steps done" and ten lines, all open; two of them are marked optional.
2. They click **Club settings**, fill the short name "KS Victoria", the bank account and the phone, and save. Back on `/backend`, the line shows done. The widget refetches on mount and on the card's refresh button (`supportsRefresh: true`).
3. They work down the list. The hint under **Families** says "Create the groups first", and the line keeps the runbook's order.
4. When the eighth required step is done, the widget shows one line: "KS Victoria is set up", with a link "Show steps" that opens the full list again. This state is kept on the client for this view only (Q-CS05).

### Journey J-CS02 — A module is off or fails

1. A club with `payments` switched off: the fees and online payment lines are absent, and completion counts 8 required steps.
2. The `people` contributor times out: its lines show "Could not check — try again" with the refresh action, and the other lines show normally. The completed state is not shown while a required line is `unknown`.

### Journey J-CS03 — Someone else opens the panel

1. The KS Victoria treasurer opens `/backend`. The widget is not offered, because the widget metadata needs `club_core.manage`, so the platform layout leaves it out. A direct `GET /api/club_core/start-checklist` answers 403.

## UI and Interaction Contracts

Closest references:

- `people/widgets/dashboard/sections-without-coordinator/widget.client.tsx`: a widget reading one Vereino route with `useQuery` and `readApiResultOrThrow`, with `LoadingMessage`/`ErrorMessage` and links;
- the platform `StepIndicator` and `Progress` primitives (`@open-mercato/ui/primitives/step-indicator`, `…/progress`);
- `.ai/guides/backend-ui.md`.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend` dashboard widget `club_core.dashboard.startChecklist` | See each step's state; open the step's page; refresh | `GET /api/club_core/start-checklist`; no mutation | `people.dashboard.sectionsWithoutCoordinator` | platform dashboard card; `Progress` (required done / total), a list of `Button asChild` links with a `StatusBadge` per line (`success` done, `neutral` open, `warning` unknown, plus an "Optional" `Tag variant="neutral"`) | loading (`LoadingMessage`), error (`ErrorMessage` + retry), partial (`unknown` lines), complete (folded), permission denied (not offered; a 403 is wrapped by `nullWhenForbidden` and renders nothing) | REQ-CS01, REQ-CS04, REQ-CS05, REQ-CS07 |

There is no empty state. The catalogue always has steps, because `club_core` is always on.

Below the lines, folded or not, the widget links the how-to guides for administrators, coaches and guardians (`docs/help/<en|pl>/README.md` on GitHub, in the page's language, new tab; `clubHelpHref` in `club_core/lib/start-checklist.ts`; #1877, owner decision on #1859: Markdown in `docs/`, no route).

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Club administrator | unchanged | new widget `club_core.dashboard.startChecklist`, `defaultEnabled: true`, `defaultSize: 'lg'`; its place in the first layout follows the platform's widget registry order (`GET /api/dashboards/layout` seeds every allowed `defaultEnabled` widget in registry order); the spec asks for no reordering | `/backend` → click the first open line → the step's page (1 click) |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Start checklist | n/a (always has lines); the complete state offers "Show steps" | at 375 px one column; each line wraps the title over the hint and the badge; links stay ≥ 44 px tall | each line is one link in reading order; the badge text is part of the link's accessible name ("Club settings — done"); the progress has `aria-label`; refresh is the platform's button |

### Widget — Start of the club

```text
┌ Start of the club ──────────────────────────────── [↻] ┐
│ 5 of 8 required steps done   ▓▓▓▓▓▓▓▓▓▓░░░░░░           │
│ ✓ Club settings                         [Done]           │
│ ✓ Sections and places                   [Done]           │
│ ✓ Season (and age categories)           [Done]           │
│ ✓ Groups                                [Done]           │
│ ○ Families — import the spreadsheet     [To do]          │
│     Create the groups first; they are matched by name.   │
│ ○ Fees                        [Optional] [To do]         │
│ ○ Online payment              [Optional] [To do]         │
│ ✓ Coaches with an account               [Done]           │
│ ○ Club page published                   [To do]          │
│ ○ First coach signed in                 [To do]          │
└──────────────────────────────────────────────────────────┘

Complete:
┌ Start of the club ──────────────────────────────── [↻] ┐
│ ✓ KS Victoria is set up.                 [Show steps]    │
└──────────────────────────────────────────────────────────┘
```

- **Behavior:**
  - The list is in catalogue order. Open lines are not moved to the top, because the order is the advice.
  - The hint shows only on an open line.
  - `unknown` lines show "Could not check" with the hint "Refresh to try again".
  - "Show steps" expands the full list in place (local state).
- **Responsive and accessibility:**
  - the list is a `<ul>` of links;
  - the state badge text (never colour only) is part of the name;
  - the fold change is announced in an `aria-live="polite"` region;
  - axe is clean at 375 px and 1280 px, light and dark.
- **Localization:** `club_core.startChecklist.*` holds the widget title, progress, complete, show steps, could not check and optional. Each step's title and hint come from `<module>.startChecklist.steps.<key>.*`, in `en.json` and `pl.json`. The club short name is interpolated in the complete line, with a fallback to the generic "Your club is set up" when the name is empty.
- **Design-system and theming:** status colours only through `StatusBadge`/`Tag` variants (never `brand`, lesson `tag-brand-variant-low-contrast`), `Progress` `tone="success"` when complete, and semantic tokens only.

## Data Models

N/A — no entity, column or migration. Every state is read from existing rows (*Domain Vocabulary*). No new `tenant_id` table, so `lib/club-tables.ts` lists are unchanged.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/club_core/start-checklist` | `requireAuth`, `requireFeatures: ['club_core.manage']` (per-method `metadata`, `openApi`) | none | `200 { items: [{ key, module, position, required, state: 'done'\|'open'\|'unknown', href, extraHrefs, labelKey, hintKey }], requiredDone, requiredTotal, complete }` | 401, 403; no 404 (no ids); a failing contributor gives `unknown` lines, never a 5xx | REQ-CS01…REQ-CS07 |

- A custom guarded route, not `makeCrudRoute`, because it is not a CRUD resource. It has no list paging (S6.4 does not apply: a fixed, short catalogue, not a list of records).
- It caches nothing, and every call recomputes. The work is at most ten indexed counts and one credential read per call.
- No command or audit entry: it is a read.
- Error codes: none new. The route returns the platform 401/403.
- **Cross-club probe:** `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/club_core.json` gains `"/api/club_core/start-checklist": { "GET": { "probe": "read" } }`. Club A's session reads only club A (`route-isolation:check`, `ISSUE-628`).

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `GET /api/club_core/start-checklist` | `club_core` route | `clubStartSteps.<module>` contributors (DI, in-process) | none (read) | each contributor 3 s limit; failure → `unknown`, logged with the module and step keys (no personal data) |

No event, subscriber, job, schedule or notification. `SWEEP_SCHEDULES` and `CLUB_JOBS` in `ISSUE-629` do not change.

## Security, Privacy, and Compliance

- **Authorization:** feature gate `club_core.manage` on the route and the widget metadata; no role-name checks.
- **Tenant isolation:** the scope comes from the session only; every contributor query filters by `tenantId` and `organizationId`; the route takes no id. Probe in the isolation inventory (above).
- **Sensitive data:** the answer holds only step keys and booleans: no names, counts of people, e-mails, keys or bank account. The online payment rule calls `readStripeKeys`, whose result carries only `configured`, the mode and the last four characters, and the contributor returns only `done`. Nothing is logged except module and step keys.
- **Abuse and failure modes:**
  - no input to inject;
  - the route is read-only and idempotent;
  - an administrator refreshing often costs at most ten indexed counts per call, and the platform's authenticated rate limits apply;
  - no secret is exposed.
- **Lawyer:** none. Nothing new is stored or shown about a person.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-CS01 | unit | `@vereino/core` `club-start-steps.ts` | fold answers: all done; missing module; foreign key; malformed answer; optional open; ordering with position 5.5 | 100 % lines/branches/functions; foreign keys dropped; `unknown` for malformed; optional never blocks `complete` | REQ-CS02, REQ-CS03, REQ-CS04, REQ-CS07 |
| TEST-CS02 | integration (API) | a fresh club (KS Victoria) with only the administrator | `GET` the route; then fill settings, add a section and a place, a season, a group, publish the club page; `GET` again | first answer: the phase's steps `open`, `complete: false`; after: `settings`, `structure`, `season`, `groups`, `club_page` `done` and, with no other contributor registered, `complete: true` | REQ-CS01, REQ-CS02 |
| TEST-CS03 | security | club A and club B (isolation fixture); a treasurer of club A | club A admin reads; treasurer reads; anonymous reads | club A answer unaffected by club B's data (club B fully set up, club A not); treasurer 403; anonymous 401; inventory probe `read` passes in `ISSUE-628` | REQ-CS06 |
| TEST-CS04 | integration (API) | KS Victoria with groups | commit a two-row import; create a coach person with role and account; sign the coach in once; add a fee; store test Stripe keys through `payments.stripe_keys.save` with the Stripe stub the existing stripe-keys test uses | `families`, `coaches`, `first_coach_sign_in`, `fees`, `online_payment` turn `done` in turn; `complete` once `club_page` is published | REQ-CS01, REQ-CS02, REQ-CS04, REQ-CS05 |
| TEST-CS05 | UI (browser) | as TEST-CS02, desktop 1280 px and 375 px, `en` and `pl` | open `/backend`; follow the first open line; return; refresh | widget present in the first layout; line links reach the pages; states change after refresh; axe clean in light and dark; no console errors; complete state folds and "Show steps" expands | REQ-CS01, REQ-CS05 |
| ISSUE-2096 | integration (API) | KS Victoria and a second club | `GET` the route on a fresh club; add a group, a one-off event, a weekly series, a second group and its series; remove a series; a second club's series | `schedule` sits after `groups`, required, links the new activity form; open without a group, with only a one-off event, while a group lacks a series, after the removal and for a second club's series; done once each active group has one | REQ-CS01, REQ-CS02 |
| TEST-CS06 | integration (API) | test-only DI override that registers a throwing contributor (`clubStartSteps.groups` in phase 1) | `GET` the route | `200`; that module's lines `unknown`; others normal; `complete: false` | REQ-CS07 |

Test files: `packages/app/.ai/qa/tests/club_core/ISSUE-<story>-start-checklist*.spec.ts`. UI texts come from `uiText('<key>')`. A test asserting the widget greps for its testids per the AGENTS.md rule. TEST-CS06 uses the module test hooks that the integration harness already offers. If none can override a DI token in the running app, TEST-CS06 becomes a unit test of the service with a fake container, and the phase PR says so.

## Implementation Phases

### Phase 1 — Catalogue, route, widget with the `club_core` and `groups` steps

- **Depends on:** Q-CS10 approved (route; approved 2026-12-21); Q-CS01, Q-CS03, Q-CS05 resolved with the recommended defaults (2026-12-21).
- **Outcome:** the KS Victoria administrator sees the widget with settings, structure, season, groups and club page, each with its state and link.
- **Why this order / value delivered:** these steps must come first (groups before the import). The phase proves the contract end to end with two modules.
- **Deliverables:**
  - `packages/core/src/club-start-steps.ts` and its tests (with all ten catalogue entries; the steps of phases 2–3 have no contributor yet, so they are left out at run time);
  - `club_core/lib/start-checklist.ts` (if any app-side pure logic remains) with tests;
  - `club_core/services/start-checklist.ts`;
  - `club_core/api/start-checklist/route.ts` (metadata, openApi);
  - `clubStartSteps.club_core` (settings, structure, club page) and `clubStartSteps.groups` (season, groups) contributors registered in each `di.ts`;
  - widget `club_core/widgets/dashboard/start-checklist/`;
  - i18n in `club_core` and `groups` (`en`, `pl`);
  - the isolation inventory entry;
  - `yarn generate`.
- **Independent slices / estimated commits:** (a) core catalogue + unit tests; (b) contributors; (c) route + service + inventory; (d) widget + i18n. One PR.
- **Requirements closed:** REQ-CS01 (partial: 5 steps), REQ-CS02, REQ-CS03, REQ-CS05, REQ-CS06, REQ-CS07 (the 3 s limit and `unknown` state ship in the phase 1 service, DD-CS06).
- **Tests:** TEST-CS01, TEST-CS02, TEST-CS03, TEST-CS05, TEST-CS06 (with a throwing test contributor for `groups`).
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter <ID>` for each test.
- **Exit gate:** on a fresh club, the widget shows the five lines open, turns them done one by one, and folds when they are all done (no later steps registered yet). Checked at 375 px and 1280 px, light and dark, `en` and `pl`.

### Phase 2 — The `people` steps: families, coaches, first coach signing in

- **Depends on:** Phase 1 exit gate; Q-CS02 and Q-CS11 resolved with the recommended defaults (2026-12-21).
- **Outcome:** the import, the coaches and the first sign-in show on the widget. The club's "onboarding complete" moment (§5 step 10) is visible.
- **Why this order / value delivered:** this is the core of the runbook. It also places the hook E53 uses.
- **Deliverables:** the `clubStartSteps.people` contributor in `people/services/start-steps-contributor.ts` (reusing `activeAccountUserIds` and `activeAccountSignIns`); `people` i18n; the hint text on `families`.
- **Requirements closed:** REQ-CS01 (8 steps).
- **Tests:** TEST-CS04 (people part).
- **Validation:** `yarn verify`; the focused integration tests.
- **Exit gate:** the import, coach and sign-in flow on a fresh club turns the three lines done in order, and a failing people contributor leaves the other lines intact.

### Phase 3 — The `payments` steps: fees and online payment (optional)

- **Depends on:** Phase 2 exit gate; Q-CS04 resolved with the recommended default (2026-12-21).
- **Outcome:** all ten steps. The optional lines are marked and do not block completion.
- **Deliverables:** `clubStartSteps.payments` in `payments/services/start-steps-contributor.ts` (fees count; `readStripeKeys(...).configured`); `payments` i18n; the runbook `docs/ops/clubs.md` §4–5 points the administrator to the widget, and the steps keep their text as the operator's reference. If E53 has merged, also add `families_invited` per *Architecture*.
- **Requirements closed:** REQ-CS01 (all), REQ-CS04.
- **Tests:** TEST-CS04 (payments part), TEST-CS05 rerun.
- **Validation:** `yarn verify`; the focused integration tests.
- **Exit gate:** a club with `payments` on shows ten lines. It folds with fees and online payment still open. A club with `payments` off shows eight.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-CS01 | J-CS01, widget | `GET /api/club_core/start-checklist` | 1–3 | TEST-CS02, TEST-CS04, TEST-CS05 | AC-CS01 |
| REQ-CS02 | J-CS02, route | `clubStartSteps.<module>`, `CLUB_START_STEPS` | 1 | TEST-CS01, TEST-CS02 | AC-CS02 |
| REQ-CS03 | — | `CLUB_START_STEPS` position | 1 | TEST-CS01 | AC-CS03 |
| REQ-CS04 | J-CS01, J-CS02 | `required: false` | 3 | TEST-CS01, TEST-CS04 | AC-CS04 |
| REQ-CS05 | J-CS01, widget | `complete` | 1 | TEST-CS01, TEST-CS04, TEST-CS05 | AC-CS05 |
| REQ-CS06 | J-CS03 | route `metadata`, inventory probe | 1 | TEST-CS03 | AC-CS06 |
| REQ-CS07 | J-CS02 | `state: 'unknown'` | 1 | TEST-CS01, TEST-CS06 | AC-CS07 |

## Rollout, Migration, and Rollback

- No migration and no setting. The platform stores a user's layout on their first visit to `/backend` and seeds it with every allowed `defaultEnabled` widget then (`dashboards/api/layout/route.ts`). Later visits only drop widgets the user may no longer see; they never add new defaults. So:
  - every administrator who opens `/backend` for the first time after phase 1 deploys (every new club) gets the widget, which is the target;
  - administrators of clubs already running (the pilot clubs) keep their stored layout and do not get the widget. That is acceptable, because their clubs are set up. If the owner wants them to have it, the operator can delete their stored layout row so it is seeded again (a manual operator step, not built here).
- Vereino seeds no `dashboard_role_widgets` rows, so the widget's `features` alone decide who may have it. No seed is needed.
- **Rollback:** revert the phase PR. The widget id leaves the layout. The platform drops unknown widget ids from stored layouts, and the route disappears. No data to clean.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A rule says "done" too early (one place, but the club needs five) | The administrator thinks setup is finished | The rules are minimums by design, and the hints name what else to check; the runbook stays the full reference | Accepted: the widget is a guide, not a validator |
| A rule says "open" forever for a club that legitimately skips a step (no public page) | The widget never folds | Optional steps (DD-CS04); Q-CS03 for the club page | Small; a dismiss (Q-CS06) covers it if the owner wants |
| A slow contributor delays the dashboard | Slow first paint of `/backend` | The widget loads on its own (lazy widget, own query); 3 s limit per contributor | None noticeable |
| The `@vereino/core` catalogue drifts from the contributors | A step without a rule shows `unknown` | TEST-CS01 checks every catalogue key has an owning module; phase tests assert every key `done` | Low |
| Labels in the club vocabulary for "section" | Wrong word for a discipline-based club | `club_core/lib/vocabulary.ts`; TEST-CS05 in `pl` | Low |
| Several administrators | Each sees the same derived list; no per-user state to diverge | — | None |

## Acceptance Criteria

- [x] **AC-CS01** — On a fresh KS Victoria club, the administrator's `/backend` shows "Start of the club", with one line per step in runbook order, each linking to its page.
- [x] **AC-CS02** — Each line turns done after the action on its page, with no manual tick, and the route's code imports no other module's entity.
- [x] **AC-CS03** — Adding a step means one catalogue entry plus the owning module's contributor and i18n; the widget and route are unchanged (shown by a unit test with a test-only catalogue entry).
- [x] **AC-CS04** — Fees and online payment are labelled optional and the widget folds while they are open.
- [x] **AC-CS05** — When all required steps are done, the widget shows one line naming the club, with "Show steps"; nothing is stored.
- [x] **AC-CS06** — The treasurer, coordinator and coach never see the widget and get 403 from the route; club A's answer never depends on club B's data.
- [x] **AC-CS07** — A failing contributor shows "Could not check" on its lines only; the route answers 200.
- [x] The widget uses the dashboard card, `Progress`, `StatusBadge`/`Tag` variants and the shared API helpers, with loading, error, partial, complete, keyboard, a11y, 375 px, light and dark states.
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`, `.ai/guides/modules/dashboards/*`, `docs/ops/clubs.md` §5 |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability rows REQ-CS01…07 |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–3 each ship working steps |
| Platform-native reuse and extension points were chosen before custom code | pass | dashboard widget, optional DI tokens, existing services |
| UI contracts identify references, canonical components, and theme/state coverage | pass | *UI and Interaction Contracts* |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | *Implementation Phases* |

Verdict: `Ready for implementation` — Q-CS10 (Ask First) approved and every other question resolved with its recommended default on [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519) (2026-12-21).

## Open Questions

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-CS01 | Is "settings done" right as short name + bank account + contact phone, or must the consent texts and the rules and privacy links also be filled? | Władek Kuć | phase 1 | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): The three fields only. Consent texts have Vereino defaults, and the links are optional per club |
| Q-CS02 | When are the "families" done: after a committed import, after at least one child is in a group, or either? | Władek Kuć | phase 2 | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): Either. A small club may type the children in by hand instead of importing |
| Q-CS03 | Is publishing the club page required for a club to count as set up? Some clubs may not want a public page at first | Władek Kuć | phase 1 | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): Required, as in the runbook. If a club refuses, the operator can tell them to ignore the line; revisit with the first such club |
| Q-CS04 | Are fees and online payment optional (they never block the "set up" state)? | Władek Kuć | phase 3 | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): Yes, both optional and marked so |
| Q-CS05 | When the club is set up, does the widget fold to one line ("KS Victoria is set up") or stay as the full list? | Władek Kuć | phase 1 | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): Fold to one line with "Show steps". The platform card itself cannot disappear (DD-CS05) |
| Q-CS06 | Should the administrator be able to remove the widget from their dashboard for good? This needs the platform's dashboard layout editing (`dashboards.configure`), which the club administrator does not have today; giving it lets them rearrange their whole dashboard | Władek Kuć | no | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): No in v1. The folded line is small. If wanted later, grant `dashboards.configure` to `club_admin` as its own small change (a role-feature change, Ask First) |
| Q-CS07 | Should coordinators also see a checklist (for example their section's groups and coaches)? | Władek Kuć | no | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): No. The setup is the administrator's task, and coordinators already have the "sections without a coordinator" and "sessions needing a coach" widgets |
| Q-CS08 | Should the operator see each club's checklist progress in the pilot register? | Władek Kuć | no | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): No in this spec. The register's dates are enough for January; a separate request if needed |
| Q-CS09 | Where does "families invited" (E53) go, and is it required? | Władek Kuć | no | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): Right after "families". Whether it is required is decided in the E53 spec (#1759); this spec only fixes the way it is added |
| Q-CS11 | Who counts as a coach for the "coaches" and "first coach signed in" steps: a person with a `coach` or `assistant` group membership (the definition of the usage statistics), or anyone holding a `coach` role assignment? | Władek Kuć | phase 2 | **Resolved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), recommended default accepted): The group membership, as the usage statistics count it. A coach with no group cannot take attendance yet, so the step would not really be done |
| Q-CS10 | **Ask First:** approve the following. No new module, table, migration, job key, event or dependency; nothing existing breaks.<br>• One new read route `GET /api/club_core/start-checklist` and its response shape (a new Vereino contract), gated by `club_core.manage`.<br>• One new dashboard widget id `club_core.dashboard.startChecklist`, on by default for roles that hold `club_core.manage`.<br>• A new `@vereino/core` export (`club-start-steps.ts`: catalogue, token helper, contributor type) and the optional DI tokens `clubStartSteps.club_core`, `.groups`, `.people`, `.payments`. | Władek Kuć | phases 1, 2, 3 | **Approved 2026-12-21** (owner, [#1757](https://github.com/wladku/Vereino/issues/1757#issuecomment-7908067519), Ask First): the route `GET /api/club_core/start-checklist` gated by `club_core.manage`, the widget `club_core.dashboard.startChecklist` on by default for roles with `club_core.manage`, the `@vereino/core` export `club-start-steps.ts` and the optional DI tokens `clubStartSteps.club_core`, `.groups`, `.people`, `.payments`, as specified. No module, table, migration, job, event or dependency |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-19-vereino-club-start-checklist/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-19-vereino-club-start-checklist/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-19-initial-draft.md` holding `| 2026-12-19 | Initial draft |`.
