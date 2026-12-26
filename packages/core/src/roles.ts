// P-04 role catalogue: the `vereino_*` roles as data (club spec *Users, Permissions, and Scope*), plus the pure
// role-set computations of P-04/P-05 (DD-F05). Role names serve only for assignment, never for checking (DD-06).
import { isActiveAt, type Validity } from '#src/validity'
import type { CalendarDate } from '#src/calendar-date'

/**
 * Phase 1 roles (foundation spec Q17), the facility attendant `facility_operator` of phase 5 (#126; its assignment
 * names a place) and the treasurer `treasurer` of phase 4 (payments spec REQ-034, DD-33; #245). `member`, `payer` and
 * `maintenance_planner` are derived roles, never assigned: the last one (facilities spec DD-36, #128) carries only
 * `facilities.maintenance.manage` and is held while the person maintains at least one place.
 */
export type VereinoRole =
  | 'club_admin'
  | 'coordinator'
  | 'coach'
  | 'facility_operator'
  | 'treasurer'
  | 'member'
  | 'payer'
  | 'maintenance_planner'

/** Roles a `people_role_assignments` row can carry. */
export type AssignableRole = 'club_admin' | 'coordinator' | 'coach' | 'facility_operator' | 'treasurer'

export const VEREINO_AUTH_ROLE_PREFIX = 'vereino_'

/**
 * The ACL feature that makes a user sign in with a second factor (staff second factor spec DD-2F02; #736): Google, or a
 * password and an e-mail code. Seeded on the club administrator and the treasurer; never checked by role name.
 */
export const SECOND_FACTOR_REQUIRED_FEATURE = 'foundation.second_factor.required'

export type VereinoAuthRole = `${typeof VEREINO_AUTH_ROLE_PREFIX}${VereinoRole}`

export type RoleDefinition = {
  readonly authRole: VereinoAuthRole
  /** ACL features seeded on the `auth` role (`setup.ts` `defaultRoleFeatures`). */
  readonly features: readonly string[]
  /** Roles a holder of this role also holds (Odoo `implied_ids`); expanded transitively. */
  readonly implies?: readonly VereinoRole[]
  /** The record a role assignment must name: a section for a coordinator, a place for a facility attendant. */
  readonly requiresScope?: 'section' | 'place' | null
  /**
   * A role that alone keeps the member session lifetime (ENG-Q-12, `staff-session.ts`): an account holding only such
   * roles is no staff account. Every other role, a platform role included, makes the account a staff one.
   */
  readonly memberSession?: true
}

export const roleCatalogue: Readonly<Record<VereinoRole, RoleDefinition>> = {
  club_admin: {
    authRole: 'vereino_club_admin',
    // `dictionaries.*`: the club administrator edits the club dictionaries, e.g. the PZPN age categories (#92).
    features: [
      'club_core.*',
      'people.*',
      'groups.*',
      'activities.*',
      'communication.*',
      'payments.*',
      // The club's own Stripe keys (club payments spec DD-43; owner decision of 2026-12-03 on #1147): the
      // "Online payment" page of Finance. Only through `/api/payments/stripe-keys`, in the club's own tenant;
      // `payment_gateways.manage` (the platform's session and refund routes) stays ungranted.
      'gateway_stripe.view',
      'gateway_stripe.configure',
      'facilities.*',
      // Training outlines (training outlines spec, #683): every outline of the club.
      'training.*',
      // Section sign-ups (sign-up form spec, #799): every application of the club.
      'enrolment.*',
      // Open tournaments and camps (open tournaments spec, #1111): every club event, naming its organisers.
      'open_events.*',
      // Parent lifts (#923): the administrator holds the coach's and coordinator's `lifts.transport.view`, else the
      // platform refuses to grant those roles ("Cannot grant feature"); the transport route admits the admin's scope.
      'lifts.transport.view',
      // Volunteer duties (volunteer duty spec, #1126): the switch, and everything a coordinator does in every section.
      'duties.*',
      // Club documents (participation declarations spec, D-066, #1697): write, publish, archive, see who is missing.
      'club_documents.*',
      'dictionaries.*',
      // Social sign-in (#566): the administrator lists and unlinks any person's sign-in identities.
      'foundation.identity.manage',
      // Staff second factor (#736, DD-2F02, DD-2F07): signs in with Google or a password and an e-mail code, and
      // resets another person's second factor after verifying them.
      SECOND_FACTOR_REQUIRED_FEATURE,
      'foundation.second_factor.reset',
      // The panel dashboard (README B-01) with the Vereino widgets the other features offer (#88).
      'dashboards.view',
    ],
    implies: ['member'],
    requiresScope: null,
  },
  coordinator: {
    authRole: 'vereino_coordinator',
    features: [
      'club_core.view',
      'club_core.sections.public_content',
      // A missing external place added from the club event form (club events spec REQ-T06, DD-T08; Q-T20 approved
      // 2026-11-19, #377): the coordinator creates it, editing and deleting it stay `club_core.manage`.
      'club_core.places.add_external',
      'people.view',
      // The medical certificate date of the own sections' members: status and date, and the write (Q-O01; #682).
      'people.medical.view',
      'people.medical.manage',
      // Personal invitation links of the families of the own sections (personal invitation link spec REQ-IL02, Q-IL05
      // approved 2026-11-26; #868).
      'people.invitations.share',
      // The bulk invitation of the own sections' families on the phone (family invitations spec REQ-FI03, Q-FI01
      // approved by the owner on #1756, 2026-12-21; #1847): only guardians whose every ward is there, no staff role.
      'people.invitations.bulk',
      // The platform does not expand `dependsOn` at check time (`aclDependencies.ts` only reports missing
      // dependencies), so `groups.manage` does not imply `groups.view`: the coordinator gets both (#30).
      'groups.view',
      'groups.manage',
      // Likewise `activities.manage` does not imply `activities.view`: the coordinator lists sessions with it (#31).
      'activities.view',
      'activities.manage',
      'activities.coach',
      'activities.events.create',
      'activities.reports.view',
      'communication.post',
      'communication.cases.manage',
      'facilities.view',
      'facilities.bookings.create',
      'payments.groups.view',
      'payments.groups.collect',
      // Training outlines of the coordinator's sections (training outlines spec, #683).
      'training.outlines.write',
      // The shared outline library: browse, copy, rate, report, publish up to the club level (#685).
      'training.library.use',
      'training.library.publish',
      // The inspection pack of the own sections' groups (season plan and inspection pack spec, AF-3; #2026).
      'training.inspection.view',
      // The season plan of the own sections' teams: read, and write when the club setting says the coordinator writes
      // it (season plan and inspection pack spec, AF-3; #2027).
      'training.plan.view',
      'training.plan.write',
      // Approve or return the submitted outlines of the own sections (season plan and inspection pack spec, AF-3;
      // #2028).
      'training.outlines.review',
      // Applications to the coordinator's sections: see and decide (sign-up form spec BR-J5, #799).
      'enrolment.applications.view',
      'enrolment.applications.decide',
      // Sign-up of the club events the coordinator organises (open tournaments spec BR-OE5, DD-OE12; #1111).
      'open_events.entries.manage',
      // The Transport tab and the "Without a lift" counts of the own sections' sessions (parent lifts spec REQ-LF14,
      // REQ-LF15; #923).
      'lifts.transport.view',
      // Volunteer duties of the own sections' sessions: slots, releases and the volunteers' phones (volunteer duty
      // spec *Users, Permissions, and Scope*; #1126).
      'duties.manage',
      'duties.coordinate',
      // Club documents of the own sections' groups: who is missing, "Remind" and paper confirmations (participation
      // declarations spec phase 2, J-PD04; #1698).
      'club_documents.status',
      'club_documents.remind',
      // The panel dashboard with the widgets of the coordinator's other features: "Sessions needing a coach" and
      // "Unsettled sessions" for the own sections (navigation spec REQ-N04, Q-N03 approved 2026-11-15; #260).
      'dashboards.view',
    ],
    implies: ['member'],
    requiresScope: 'section',
  },
  coach: {
    authRole: 'vereino_coach',
    features: [
      'people.self',
      // Social sign-in (#566): own identities follow `people.self`.
      'foundation.identity.self',
      // The medical certificate status and date of the own groups' players, no write (REQ-O02; #682).
      'people.medical.view',
      // Personal invitation links of the families of the own groups (personal invitation link spec REQ-IL02, Q-IL05
      // approved 2026-11-26; #868).
      'people.invitations.share',
      'communication.view',
      'groups.view',
      'activities.coach',
      'activities.events.create',
      'communication.post',
      'activities.reports.view_own',
      'facilities.view',
      'facilities.bookings.create',
      'payments.groups.view',
      'payments.groups.collect',
      // Own outlines and those of the groups the coach runs (training outlines spec, #683).
      'training.outlines.write',
      // The shared outline library: browse, copy, rate, report, publish own outlines (#685).
      'training.library.use',
      'training.library.publish',
      // The inspection pack of the groups the coach runs (season plan and inspection pack spec, AF-3; #2026).
      'training.inspection.view',
      // The season plan of the teams the coach runs: read, and write when the club setting says the coach writes it
      // (season plan and inspection pack spec, AF-3; #2027).
      'training.plan.view',
      'training.plan.write',
      // Trial participants of the coach's sessions (sign-up form spec phase 4, #799).
      'enrolment.trials.mark',
      // Sign-up of the club events the coach is named an organiser of (open tournaments spec BR-OE5, DD-OE12; #1111).
      'open_events.entries.manage',
      // The Transport tab and the "Without a lift" counts of the coach's sessions (parent lifts spec REQ-LF14,
      // REQ-LF15; #923).
      'lifts.transport.view',
      // Duty slots on the coach's sessions (volunteer duty spec REQ-VD02; #1126).
      'duties.manage',
      // Who has not confirmed the club documents in the coach's groups, read-only (participation declarations spec
      // phase 2, J-PD04; #1698).
      'club_documents.status',
    ],
    implies: ['member'],
    requiresScope: null,
  },
  facility_operator: {
    authRole: 'vereino_facility_operator',
    // The facility attendant (club spec *Users, Permissions, and Scope*; #126): the calendar, rentals entered after a
    // phone call, the log and incidents — limited by the `facility_operator` grant to the assigned place and its
    // descendants. Approving online requests stays the administrator's (`facilities.rentals.approve`, Q-025). The panel
    // dashboard shows the attendant only the widgets of these features (navigation spec REQ-N04, Q-N03; #260).
    features: [
      'facilities.view',
      'facilities.rentals.manage',
      'facilities.log.write',
      'facilities.incidents.manage',
      'dashboards.view',
    ],
    implies: ['member'],
    requiresScope: 'place',
  },
  treasurer: {
    authRole: 'vereino_treasurer',
    // The treasurer (payments spec REQ-034, DD-33; #245): the club's finances only — fee schedules and discounts,
    // charges and overdue amounts, statement imports, cash and its handovers, order campaigns — and none of `people.*`,
    // `groups.*`, `activities.*`, `club_core.manage` or `facilities.*`. The panel shows the dashboard and Finance only
    // (owner approval of 2026-11-19 on #245); the coach units report and coach settlement stay the administrator's.
    features: [
      'payments.view',
      'payments.manage',
      'payments.bank.import',
      'payments.cash.record',
      'payments.cash.settle',
      'payments.orders.manage',
      // The settlement of a child leaving a course mid-term (course fees spec phase 4, #1492).
      'payments.course_leaves.manage',
      // The club's own Stripe keys (DD-43, #1147), as the club administrator.
      'gateway_stripe.view',
      'gateway_stripe.configure',
      'dashboards.view',
      // Staff second factor (#736, DD-2F02): signs in with Google or a password and an e-mail code.
      SECOND_FACTOR_REQUIRED_FEATURE,
    ],
    implies: ['member'],
    requiresScope: null,
  },
  member: {
    authRole: 'vereino_member',
    // `foundation.identity.self` (#566): own social sign-in identities follow `people.self`.
    // `lifts.use` (parent lifts spec, #922): every member may offer and ask for lifts; the club switch, the circle
    // and the family's consent decide whether they see any.
    features: [
      'people.self',
      'foundation.identity.self',
      'activities.attendance.declare',
      'communication.view',
      'lifts.use',
      // `duties.use` (volunteer duty spec, #1126): the club switch and the slot's eligibility decide what a member sees.
      'duties.use',
      // `web_push.use` (web push spec, #1123): own push devices and preferences; acts on the caller's own rows only.
      'web_push.use',
      // One guardian account across clubs (guardian account spec Q-GA07, #1139): every member and staff role may link
      // their own accounts in other clubs and switch between them; every assignable role implies `member`.
      'account_links.use',
      // In-app notifications (#1665): the own notices of every module, on the member header's bell and the panel's.
      // The platform routes answer only the caller's own notifications in the request's tenant and organization;
      // every assignable role implies `member`, so the administrator's panel bell appears as well.
      'notifications.view',
      // Club documents (participation declarations spec REQ-PD03, #1697): read and confirm for oneself (an adult) and
      // one's wards; the command decides by the guardianship and the age, never the role.
      'club_documents.confirm',
    ],
    requiresScope: null,
    memberSession: true,
  },
  payer: {
    authRole: 'vereino_payer',
    features: ['payments.view_own', 'payments.pay_online', 'payments.orders.place'],
    requiresScope: null,
    memberSession: true,
  },
  maintenance_planner: {
    authRole: 'vereino_maintenance_planner',
    // That feature only (DD-36): the place scope comes from the person's `facilities_place_maintainers` rows.
    features: ['facilities.maintenance.manage'],
    requiresScope: null,
  },
}

export const VEREINO_ROLES: readonly VereinoRole[] = [
  'club_admin',
  'coordinator',
  'coach',
  'facility_operator',
  'treasurer',
  'member',
  'payer',
  'maintenance_planner',
]

/** True for an `auth` role name Vereino owns; a role sync never removes any other role. */
export function isVereinoAuthRole(roleName: string): boolean {
  return roleName.startsWith(VEREINO_AUTH_ROLE_PREFIX)
}

/** The roles plus every role they imply, transitively, in catalogue order. */
export function expandImpliedRoles(roles: readonly VereinoRole[]): VereinoRole[] {
  const held = new Set<VereinoRole>()
  const pending = [...roles]
  for (let role = pending.pop(); role !== undefined; role = pending.pop()) {
    if (held.has(role)) continue
    held.add(role)
    pending.push(...(roleCatalogue[role].implies ?? []))
  }
  return VEREINO_ROLES.filter((role) => held.has(role))
}

/** Sorted, de-duplicated `auth` role names of the roles and the roles they imply. */
export function authRolesFor(roles: readonly VereinoRole[]): VereinoAuthRole[] {
  return expandImpliedRoles(roles)
    .map((role) => roleCatalogue[role].authRole)
    .sort()
}

/** Every `auth` role name of the catalogue, sorted: what `seedRoles` creates. */
export function catalogueAuthRoles(): VereinoAuthRole[] {
  return authRolesFor(VEREINO_ROLES)
}

/** `{ vereino_<role>: features }` for the seeding module's `setup.ts` `defaultRoleFeatures`. */
export function catalogueRoleFeatures(): Record<VereinoAuthRole, string[]> {
  const entries = VEREINO_ROLES.map((role) => [roleCatalogue[role].authRole, [...roleCatalogue[role].features]])
  return Object.fromEntries(entries) as Record<VereinoAuthRole, string[]>
}

/**
 * True when the `auth` role names `next` grant the second-factor requirement (#736, DD-2F10) that `previous` did not:
 * the role sync then ends the user's sessions, which were never challenged. Role names outside the catalogue grant
 * nothing here.
 */
export function gainsSecondFactorRequirement(previous: readonly string[], next: readonly string[]): boolean {
  const requiring = new Set(
    VEREINO_ROLES.filter((role) => roleCatalogue[role].features.includes(SECOND_FACTOR_REQUIRED_FEATURE)).map(
      (role) => roleCatalogue[role].authRole as string,
    ),
  )
  const held = (roles: readonly string[]) => roles.some((role) => requiring.has(role))
  return held(next) && !held(previous)
}

/** A role assignment as the role sync needs it: the role and its validity period. */
export type RoleAssignmentPeriod = Validity & { readonly role: AssignableRole }

/**
 * Sorted, de-duplicated `auth` role names granted by the assignments active on `today` (a calendar date in
 * the club time zone), including the roles they imply.
 */
export function rolesForAssignments(
  assignments: readonly RoleAssignmentPeriod[],
  today: CalendarDate,
): VereinoAuthRole[] {
  return authRolesFor(assignments.filter((assignment) => isActiveAt(assignment, today)).map(({ role }) => role))
}

export type DesiredRolesInput = {
  /** The user's current `auth` role names; every name outside `vereino_*` or in `declaredRoles` is kept. */
  readonly currentRoles: readonly string[]
  readonly assignments: readonly RoleAssignmentPeriod[]
  /** The person has an account: adds `vereino_member`. */
  readonly hasAccount: boolean
  /** An adult guardian or adult participant, computed by `people`: adds `vereino_payer`. */
  readonly payerEligible: boolean
  /** The person maintains at least one place (`facilities.maintainerScopeProvider`): adds `vereino_maintenance_planner`. */
  readonly maintenancePlanner?: boolean
  /**
   * `auth` role names optional modules declare as their own (#1717): a held one is kept, even with the `vereino_`
   * prefix. A catalogue role is never a declared role: the sync alone decides it (`isCatalogueAuthRole`).
   */
  readonly declaredRoles?: readonly string[]
  /**
   * A module marked the person's account as its own (#1717): the account exists only for that module's roles, so
   * `hasAccount` adds no `vereino_member`. Roles the assignments imply are still granted.
   */
  readonly moduleOwnedAccount?: boolean
}

/** True for an `auth` role name of the catalogue (`vereino_member`, `vereino_coach`, …). */
export function isCatalogueAuthRole(roleName: string): boolean {
  return VEREINO_ROLES.some((role) => roleCatalogue[role].authRole === roleName)
}

/**
 * The full `roles` list for `auth.users.update` (DD-F05): the current roles outside `vereino_*` or declared by a
 * module, the roles of the active assignments and the derived roles. The platform replaces the user's roles with this
 * list, so a role the catalogue does not own must be in it to survive.
 */
export function desiredRoles(input: DesiredRolesInput, today: CalendarDate): string[] {
  const derived: VereinoRole[] = []
  if (input.hasAccount && input.moduleOwnedAccount !== true) derived.push('member')
  if (input.payerEligible) derived.push('payer')
  if (input.maintenancePlanner === true) derived.push('maintenance_planner')
  const declared = new Set((input.declaredRoles ?? []).filter((role) => !isCatalogueAuthRole(role)))
  const roles = new Set<string>(input.currentRoles.filter((role) => !isVereinoAuthRole(role) || declared.has(role)))
  for (const role of rolesForAssignments(input.assignments, today)) roles.add(role)
  for (const role of authRolesFor(derived)) roles.add(role)
  return [...roles].sort()
}

/** Set comparison of two role lists: order and duplicates do not matter. */
export function sameRoleSet(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a)
  const right = new Set(b)
  return left.size === right.size && [...left].every((role) => right.has(role))
}
