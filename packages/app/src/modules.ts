// Central place to enable modules and their source.
// - id: module id (plural snake_case; special cases: 'auth')
// - from: '@open-mercato/core' | '@app' | custom alias/path in future
import type { ModuleOverrides } from '@open-mercato/shared/modules/overrides'
import { parseBooleanWithDefault } from '@open-mercato/shared/lib/boolean'

export type ModuleEntry = {
  id: string
  from?: '@open-mercato/core' | '@app' | string
  locator?: string
  packageName?: string
  overrides?: ModuleOverrides
}

export const enabledModules: ModuleEntry[] = [
  { id: 'auth', from: '@open-mercato/core' },
  // `auth` setup (mercato init / auth setup) locks api_keys rows, so the entity must be registered.
  { id: 'api_keys', from: '@open-mercato/core' },
  { id: 'directory', from: '@open-mercato/core' },
  { id: 'configs', from: '@open-mercato/core' },
  { id: 'entities', from: '@open-mercato/core' },
  { id: 'query_index', from: '@open-mercato/core' },
  { id: 'api_docs', from: '@open-mercato/core' },
  { id: 'audit_logs', from: '@open-mercato/core' },
  { id: 'notifications', from: '@open-mercato/core' },
  { id: 'dashboards', from: '@open-mercato/core' },
  { id: 'events', from: '@open-mercato/events' },
  { id: 'search', from: '@open-mercato/search' },
  { id: 'attachments', from: '@open-mercato/core' },
]

// Vereino: the platform scheduler runs the module jobs registered through foundation's
// `registerModuleSchedule` (foundation spec phase A1; enabling approved by the product owner on 2026-10-27).
enabledModules.push({ id: 'scheduler', from: '@open-mercato/scheduler' })
// Vereino: the e-mail transport of foundation III `dispatch` (DD-M15; enabling approved by the product owner on
// 2026-11-01 for epic #23). `communication_channels` registers the only `sendEmail` transport and requires `progress`;
// the Resend provider requires `communication_channels` and `integrations`. `messages` stays disabled: the app
// initializes, builds and starts without it (checked for #71 — `communication_channels` only extends `messages:message`
// and references its entity in subscribers that never fire without it), so no `messages.*` feature exists to grant.
enabledModules.push(
  { id: 'progress', from: '@open-mercato/core' },
  { id: 'integrations', from: '@open-mercato/core' },
  { id: 'communication_channels', from: '@open-mercato/core' },
  { id: 'channel_resend', from: '@open-mercato/channel-resend' },
)
// Vereino: the club-editable dictionaries, first the PZPN age categories of `team` groups (club spec REQ-019, phase 2
// step 1; enabling approved by the product owner on 2026-11-04, D-030, for #92). `groups` requires it.
enabledModules.push({ id: 'dictionaries', from: '@open-mercato/core' })
// Vereino: the platform owner of `entity_translations`. Since Open Mercato 0.10.1 `query_index` reads that table for every
// record it indexes and logs an error plus an indexer error row when it is missing (#911). No Vereino module uses the
// translation routes, page or widget; the module and its one migration were approved by the product owner on 2026-11-29
// (option 1 on #911).
enabledModules.push({ id: 'translations', from: '@open-mercato/core' })
// Vereino-owned modules (listed in vereino-modules.json).
enabledModules.push({ id: 'foundation', from: '@app' })
// The sidebar groups in the mockup's order (D-031 §1; navigation spec REQ-N01, V-N02, #494): the platform puts these
// group ids first, in this order, ahead of its own groups. Sidebar ordering is one app-wide decision, declared here only.
enabledModules.push({
  id: 'club_core',
  from: '@app',
  overrides: {
    nav: {
      groupOrder: [
        'club_core.nav.group',
        'people.nav.group',
        'groups.nav.group',
        'communication.nav.group',
        'payments.nav.group',
        'facilities.nav.group',
      ],
    },
  },
})
enabledModules.push({ id: 'people', from: '@app' })
// `groups` requires `people` and `club_core` (club spec phase 2 step 2, #30; enabling approved by the product owner).
enabledModules.push({ id: 'groups', from: '@app' })
// `activities` requires `groups`, `club_core` and `people` (club spec phase 2 steps 3 and 8, #31; enabling approved by
// the product owner).
enabledModules.push({ id: 'activities', from: '@app' })
// `communication` requires `people`, `groups` and `club_core` and reads `activities` optionally (foundation III phase B,
// #35; enabling approved by the product owner on 2026-11-01 for epic #23).
enabledModules.push({ id: 'communication', from: '@app' })
// Vereino: online payment of charges through the club's Stripe account (payments spec DD-42, phase 4 step 4, #110;
// enabling both modules with their migrations approved by the product owner on 2026-11-04, D-030, asked on #107).
// `payment_gateways` needs `integrations` (enabled above) for the provider credentials.
enabledModules.push(
  { id: 'payment_gateways', from: '@open-mercato/core' },
  { id: 'gateway_stripe', from: '@open-mercato/gateway-stripe' },
)
// `payments` requires `people`, `groups`, `activities` and `club_core` (payments spec phase 4 step 2, #108; phase 4
// approved by the product owner in D-030, 2026-11-04, without the treasurer role).
enabledModules.push({ id: 'payments', from: '@app' })
// `facilities` requires `activities`, `club_core` and `people` (facilities spec phase 5, #121; enabling and its
// migrations approved by the product owner on 2026-11-05 for epic #119).
enabledModules.push({ id: 'facilities', from: '@app' })
// `training` requires `club_core`, `people` and `groups` and reads `activities` through `activities.occurrenceFacts`
// (training outlines spec phase 2, DD-O05, #683; the module and its migrations approved by the product owner on
// 2026-11-24, Q-O09 on #671).
enabledModules.push({ id: 'training', from: '@app' })
// `enrolment` requires `club_core`, `people` and `groups` (section sign-up form spec phase 2, DD-J01, #799; the module
// and its migration approved by the product owner on 2026-11-26, Q-J01 on #788).
enabledModules.push({ id: 'enrolment', from: '@app' })
// `lifts` requires `club_core`, `people` and `groups` and reads `activities` through `activities.occurrenceFacts`
// (parent lifts spec phase 1, LF-D01, #922; the module and its migrations approved by default on #919, 2026-11-28,
// Q-LF01, Q-LF02).
enabledModules.push({ id: 'lifts', from: '@app' })
// `duties` requires `club_core`, `people` and `groups` and reads `activities` through `activities.occurrenceFacts`
// (volunteer duty spec phase 1, VD-D01, #1126; the module and its additive migrations pre-approved by the owner on
// #1074, 2026-12-02).
enabledModules.push({ id: 'duties', from: '@app' })
// `pilot_register` requires `club_core`: the operator's pilot register in its own operator scope (pilot register spec
// phase 1, DD-PR01, DD-PR02, #993; the module, its tables and the operator scope approved by default on #984,
// 2026-12-01, Q-PR01, Q-PR02). Registered from `@app` only while the Enterprise switch is off: an overlay build
// registers it from the Enterprise package inside the `enterprise-switch` block below instead (D-063 point 4, #1601).
// The generator evaluates `!` and `parseBooleanWithDefault` statically, so exactly one of the two is registered.
if (!parseBooleanWithDefault(process.env.NEXT_PUBLIC_VEREINO_ENTERPRISE, false)) {
  enabledModules.push({ id: 'pilot_register', from: '@app' })
}
// `open_events` requires `activities`, `club_core` and `people`: sign-up settings of public club events for teams and
// players from outside the club (open tournaments spec phase 1, DD-OE01, #1111; the module and its additive migrations
// pre-approved by the owner on #1075, 2026-12-02).
enabledModules.push({ id: 'open_events', from: '@app' })
// `account_links` requires `club_core` and `people`: one guardian account across several clubs — a second club linked
// through its personal invitation, and the club switcher (guardian account spec phase 1, D-054, #1139; the module and
// its additive migrations pre-approved by the owner on #1077, 2026-12-02). Off until `VEREINO_ACCOUNT_LINKS` is set.
enabledModules.push({ id: 'account_links', from: '@app' })

// `web_push` requires `club_core` and reads `activities` through `activities.occurrenceFacts`: push notifications in
// the installed web app (web push spec phase 1, D-053, #1123; the module and its migrations pre-approved by the owner
// on #1076, 2026-12-02).
enabledModules.push({ id: 'web_push', from: '@app' })

// `club_documents` requires `club_core`, `people` and `groups`: club documents (membership declaration, rules, term
// participation) with immutable versions, confirmed by a guardian or an adult member in the app (participation
// declarations spec phase 1, D-066, #1697; the module and its additive migrations approved by the owner on #1650,
// 2026-12-17, Q-PD15).
enabledModules.push({ id: 'club_documents', from: '@app' })

// Vereino: the commercially licensed `@open-mercato/enterprise` package is not installed (ADR-023, ENG-Q-10, #466),
// so its modules (`record_locks`, `system_status_overlays`, `sso`, `security`, `agent_orchestrator`) and the scaffold
// example `agent_examples` are not registered. `yarn forbidden-packages:check` fails if it comes back.

// Vereino Enterprise (enterprise package spec DD-E03, D-035; #713): the modules of the private package
// `@vereino/enterprise` are registered only in a build with `NEXT_PUBLIC_VEREINO_ENTERPRISE=true`, which an overlay build
// sets after `scripts/enterprise-overlay.mjs` installed the package into `packages/enterprise`. The platform generator
// reads this file statically and evaluates only `process.env` reads and helpers it knows by name, such as
// `parseBooleanWithDefault` (lesson `modules-ts-is-parsed-statically`); the variable is `NEXT_PUBLIC_` because the
// browser evaluates this file again. Only the lines between the markers may name the package
// (`yarn forbidden-packages:check`); Enterprise entries carry no `overrides`. The platform modules `customers` and
// `feature_toggles` (which `customers` requires) are enabled only on an Enterprise instance (owner decision 2026-12-18).
// enterprise-switch:start
if (parseBooleanWithDefault(process.env.NEXT_PUBLIC_VEREINO_ENTERPRISE, false)) {
  enabledModules.push({ id: 'feature_toggles', from: '@open-mercato/core' })
  enabledModules.push({ id: 'customers', from: '@open-mercato/core' })
  enabledModules.push({ id: 'enterprise_demo', from: '@vereino/enterprise' })
  enabledModules.push({ id: 'equipment', from: '@vereino/enterprise' })
  enabledModules.push({ id: 'grant_settlement', from: '@vereino/enterprise' })
  enabledModules.push({ id: 'skills', from: '@vereino/enterprise' })
  enabledModules.push({ id: 'staff_checks', from: '@vereino/enterprise' })
  enabledModules.push({ id: 'host_venue', from: '@vereino/enterprise' })
  // Replaces the public `pilot_register`, which is registered above only while this switch is off (D-063 point 4, #1601).
  enabledModules.push({ id: 'pilot_register', from: '@vereino/enterprise' })
  // The operator usage statistics, moved out of the public `pilot_register` (D-063 point 4, #1750).
  enabledModules.push({ id: 'usage_statistics', from: '@vereino/enterprise' })
  // The operator CRM, an Enterprise module (D-063, owner decision of 2026-12-18 on #1739; #1822).
  enabledModules.push({ id: 'operator_crm', from: '@vereino/enterprise' })
  // The municipality view of activities and facilities in a municipality's area, an Enterprise module (D-070, epic #1840;
  // #1892).
  enabledModules.push({ id: 'municipality_view', from: '@vereino/enterprise' })
  // The venue partner, an Enterprise module (owner decision of 2026-12-30; #2123).
  enabledModules.push({ id: 'venue_partner', from: '@vereino/enterprise' })
}
// enterprise-switch:end
