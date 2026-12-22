// The one navigation definition of the member pages (README 3.1 *Member `/club`*; E06-S19 #101; navigation spec
// REQ-N05, REQ-N06, #258): the bottom-bar tabs Today · Calendar · Messages · [a fourth tab by one rule] · More, the
// entries behind More and which of them is current for a path. One table of member destinations (route, label key,
// feature) drives the bar and More, and every one of the five member frames passes the same input — the profile's
// contexts and `paymentsVisible`, and the granted features out of `MEMBER_NAV_FEATURES` — so the bar is the same on
// every page. The table holds URLs and feature ids as strings: no module imports another. Framework-free: every label
// comes in through `memberShellLabels`, which reads one fixed list of keys under the calling module's catalog prefix,
// so the five frames share the definition and keep their own catalogs.

import type { VocabularyId } from '@vereino/core'
import { vocabularyT } from '#src/i18n/vocabulary'

export const CLUB_HOME_HREF = '/club'
export const CLUB_CALENDAR_HREF = '/club/calendar'
export const CLUB_MESSAGES_HREF = '/club/messages'
export const CLUB_PROFILE_HREF = '/club/profile'
/** A coach's own row of the monthly coach units report (#96). */
export const CLUB_MY_UNITS_HREF = '/club/coach/units'
export const CLUB_PAYMENTS_HREF = '/club/payments'
export const CLUB_PLACES_HREF = '/club/places'
export const CLUB_GROUPS_HREF = '/club/groups'
export const CLUB_FACILITY_TODAY_HREF = '/club/facility'
export const CLUB_ORDERS_HREF = '/club/orders'
export const CLUB_GROUP_PAYMENTS_HREF = '/club/coach/payments'
export const CLUB_CASH_HREF = '/club/cash'
/** The club events a section coordinator or the administrator organises from the phone (club events spec REQ-T12). */
export const CLUB_CLUB_EVENTS_HREF = '/club/club-events'
export const CLUB_FIXTURES_HREF = '/club/fixtures'
/** A coach's training outlines in the PZPN template (training outlines spec M-O5, #683). */
export const CLUB_OUTLINES_HREF = '/club/training/outlines'
/** A coordinator's "Declarations in Vereino" for their own sections (product brief Goals, D21, D29; E27-S02, #819). */
export const CLUB_DECLARATION_SHARE_HREF = '/club/reports/declaration-share'
/** The families with a pending account invitation a coach or coordinator shares links with (#868). */
export const CLUB_INVITATIONS_HREF = '/club/invitations'
/** The member's volunteer duties (volunteer duty spec, #1127); listed only while the club has duties on (#1181). */
export const CLUB_DUTIES_HREF = '/club/duties'
export const BACKEND_HREF = '/backend'
/** The installed `auth` logout route: it revokes the session, clears the cookies and redirects to `/login`. */
export const SIGN_OUT_ACTION = '/api/auth/logout'

export type MemberTabIcon = 'today' | 'calendar' | 'messages' | 'payments' | 'facilities' | 'more'

export type MemberNavItem = { href: string; label: string; current: boolean }
export type MemberTab = MemberNavItem & { icon: MemberTabIcon }

export type MemberShellLabels = {
  nav: string
  today: string
  calendar: string
  messages: string
  more: string
  profile: string
  myUnits: string
  payments: string
  facilities: string
  facilitiesMore: string
  facilityToday: string
  orders: string
  groupPayments: string
  acceptCash: string
  groups: string
  clubEvents: string
  fixtures: string
  outlines: string
  declarationShare: string
  invitations: string
  duties: string
  backend: string
  signOut: string
  context: string
  contextMember: string
  contextCoach: string
  contextCoachCoordinator: string
  ward: string
  allWards: string
  me: string
}

export const MEMBER_SHELL_LABEL_KEYS: readonly (keyof MemberShellLabels)[] = [
  'nav',
  'today',
  'calendar',
  'messages',
  'more',
  'profile',
  'myUnits',
  'payments',
  'facilities',
  'facilitiesMore',
  'facilityToday',
  'orders',
  'groupPayments',
  'acceptCash',
  'groups',
  'clubEvents',
  'fixtures',
  'outlines',
  'declarationShare',
  'invitations',
  'duties',
  'backend',
  'signOut',
  'context',
  'contextMember',
  'contextCoach',
  'contextCoachCoordinator',
  'ward',
  'allWards',
  'me',
]

// The member context labels "jako trener" that name the person's own coach role (section vocabulary REQ-SV04; #1682).
const COACH_CONTEXT_LABELS: readonly (keyof MemberShellLabels)[] = ['contextCoach', 'contextCoachCoordinator']

/**
 * The shell labels read from `<prefix>.<key>` of the calling module's catalog (`label` for `nav`). `coachVocabulary`
 * is the person's coach vocabulary (`personVocabularyOf(map, 'coach')`): the coach context labels read its variants,
 * every other label and a `null` vocabulary keep the base texts.
 */
export function memberShellLabels(
  t: (key: string) => string,
  prefix: string,
  coachVocabulary: VocabularyId | null = null,
): MemberShellLabels {
  const coachT = vocabularyT(t, coachVocabulary)
  const labels = {} as MemberShellLabels
  for (const key of MEMBER_SHELL_LABEL_KEYS) {
    const translate = COACH_CONTEXT_LABELS.includes(key) ? coachT : t
    labels[key] = translate(`${prefix}.${key === 'nav' ? 'label' : key}`)
  }
  return labels
}

/**
 * Contexts that work in the admin panel: "Admin panel" is offered for them (the panel authorizes itself), the facility
 * attendant (spec N, *Menu structure*) and the treasurer (payments spec DD-33, #245) included. A coach is not one of them (E06-S15 #97): the coach role cannot open
 * the panel's sessions (`activities.view`), so a coach-only person runs their sessions from `/club` and is not sent to
 * a panel without them.
 */
const STAFF_CONTEXTS: readonly string[] = ['club_admin', 'coordinator', 'facility_operator', 'treasurer']

export function hasStaffContext(contexts: readonly string[]): boolean {
  return contexts.some((context) => STAFF_CONTEXTS.includes(context))
}

/** A destination behind More, shown when the person holds any of its features. */
export type MemberDestination = {
  href: string
  label: keyof MemberShellLabels
  features: readonly string[]
  /** `false` while the page behind it is not built: the entry stays hidden whatever the grants (V-N04). */
  available: boolean
  /**
   * A club switch of the member profile the entry also needs: hidden while the switch is off or unknown, whatever the
   * grants (every member holds `duties.use`, so the feature alone would list Duties at a club without duties; #1181).
   */
  clubSwitch?: keyof MemberClubSwitches
}

/** The club switches of the member profile that gate a More entry (#1181). */
export type MemberClubSwitches = {
  /** The profile's `dutiesEnabled`: the club has volunteer duties on. */
  dutiesEnabled?: boolean
}

/** The fourth tab: Payments for an adult payer, otherwise Facilities, otherwise none. */
const FACILITIES_TAB_FEATURE = 'facilities.view'

/** The destinations behind More between Profile and the admin panel, in the order More lists them. */
export const MEMBER_MORE_DESTINATIONS: readonly MemberDestination[] = [
  { href: CLUB_MY_UNITS_HREF, label: 'myUnits', features: ['activities.reports.view_own'], available: true },
  // The rosters of a coordinator's sections, a coach's own groups (spec A, REQ-A11, #274).
  { href: CLUB_GROUPS_HREF, label: 'groups', features: ['groups.view'], available: true },
  // Listed only while Facilities is not the fourth tab (one entry per destination, A-N07).
  {
    href: CLUB_PLACES_HREF,
    label: 'facilitiesMore',
    features: [FACILITIES_TAB_FEATURE, 'facilities.maintenance.manage'],
    available: true,
  },
  { href: CLUB_FACILITY_TODAY_HREF, label: 'facilityToday', features: ['facilities.log.write'], available: true },
  { href: CLUB_ORDERS_HREF, label: 'orders', features: ['payments.orders.place'], available: true },
  { href: CLUB_GROUP_PAYMENTS_HREF, label: 'groupPayments', features: ['payments.groups.view'], available: true },
  { href: CLUB_CASH_HREF, label: 'acceptCash', features: ['payments.cash.record'], available: true },
  // Tournaments and other club events with their parts (club events spec REQ-T12, E14-S05 #380).
  { href: CLUB_CLUB_EVENTS_HREF, label: 'clubEvents', features: ['activities.manage'], available: true },
  // The league fixture import of a team for its coordinator or the administrator (fixture import spec J-FI01, #1853).
  { href: CLUB_FIXTURES_HREF, label: 'fixtures', features: ['activities.manage'], available: true },
  // Training outlines of a coach, a coordinator or the administrator (training outlines spec M-O5, #683).
  { href: CLUB_OUTLINES_HREF, label: 'outlines', features: ['training.outlines.write'], available: true },
  // The share of declarations made in Vereino for a coordinator's sections, every section for the administrator
  // (product brief Goals, D21, D29; E27-S02, #819). A coach holds `activities.reports.view_own` only: no entry.
  {
    href: CLUB_DECLARATION_SHARE_HREF,
    label: 'declarationShare',
    features: ['activities.reports.view'],
    available: true,
  },
  // The families to invite with a personal link or QR code (personal invitation link spec REQ-IL02, #868).
  { href: CLUB_INVITATIONS_HREF, label: 'invitations', features: ['people.invitations.share'], available: true },
  // The member's own duties and the open ones (volunteer duty spec, #1127), only at a club with duties on (#1181).
  { href: CLUB_DUTIES_HREF, label: 'duties', features: ['duties.use'], available: true, clubSwitch: 'dutiesEnabled' },
]

/** The fixed feature list the frames check once per session (`useMemberNavFeatures`). */
export const MEMBER_NAV_FEATURES: readonly string[] = [
  ...new Set([
    FACILITIES_TAB_FEATURE,
    ...MEMBER_MORE_DESTINATIONS.filter((entry) => entry.available).flatMap((entry) => entry.features),
  ]),
]

/** The path is the page itself or one below it. */
function under(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}

/** Pages of the member area that belong to Profile in More: the profile and a ward's page. */
const PROFILE_PATHS: readonly string[] = [CLUB_PROFILE_HREF, '/club/wards']
/** Pages that belong to More whatever the grants: the profile pages and every More destination. */
const MORE_PATHS: readonly string[] = [...PROFILE_PATHS, ...MEMBER_MORE_DESTINATIONS.map((entry) => entry.href)]

export type MemberNav = {
  tabs: MemberTab[]
  more: { label: string; current: boolean; items: MemberNavItem[] }
}

/**
 * A `/club` destination another module declared (#1700, D-067 PC-4), already filtered by the caller's features and
 * translated: listed in More after the fixed destinations, before the admin panel.
 */
export type MemberModuleItem = { href: string; label: string }

export type MemberNavInput = MemberClubSwitches & {
  pathname: string
  /**
   * `false` for a signed-in user linked to no person who holds a module's destination (#1700): the bar shows Today and
   * More with the module entries only — no Calendar, Messages, Profile or fourth tab, whose pages need a person.
   */
  linked?: boolean
  /** The module destinations the user may open (`GET /api/people/member-destinations`); none by default. */
  moduleItems?: readonly MemberModuleItem[]
  contexts: readonly string[]
  labels: MemberShellLabels
  /** The profile's `paymentsVisible`: the person holds `payments.view_own` and is an adult (payments R10). */
  paymentsVisible?: boolean
  /**
   * The granted features out of `MEMBER_NAV_FEATURES`; `null` while the check is pending or after it failed — the bar
   * then shows the three fixed tabs and More with Profile (degraded, no error).
   */
  features: readonly string[] | null
}

function fourthTab({ labels, paymentsVisible, features }: MemberNavInput): Omit<MemberTab, 'current'> | null {
  if (!features) return null
  if (paymentsVisible) return { href: CLUB_PAYMENTS_HREF, label: labels.payments, icon: 'payments' }
  if (features.includes(FACILITIES_TAB_FEATURE)) {
    return { href: CLUB_PLACES_HREF, label: labels.facilities, icon: 'facilities' }
  }
  return null
}

/** The bar of a user linked to no person (#1700): Today, and More with the module entries. */
function unlinkedNav(pathname: string, labels: MemberShellLabels, moduleItems: readonly MemberModuleItem[]): MemberNav {
  const items = moduleItems.map((item) => ({ ...item, current: under(pathname, item.href) }))
  return {
    tabs: [{ href: CLUB_HOME_HREF, label: labels.today, icon: 'today', current: pathname === CLUB_HOME_HREF }],
    more: { label: labels.more, current: items.some((item) => item.current), items },
  }
}

export function memberNav(input: MemberNavInput): MemberNav {
  const { pathname, contexts, labels, features } = input
  const moduleItems = input.moduleItems ?? []
  if (input.linked === false) return unlinkedNav(pathname, labels, moduleItems)
  const extra = fourthTab(input)
  const tabs: MemberTab[] = [
    { href: CLUB_HOME_HREF, label: labels.today, icon: 'today', current: pathname === CLUB_HOME_HREF },
    {
      href: CLUB_CALENDAR_HREF,
      label: labels.calendar,
      icon: 'calendar',
      current: [CLUB_CALENDAR_HREF, '/club/occurrences', '/club/events'].some((href) => under(pathname, href)),
    },
    {
      href: CLUB_MESSAGES_HREF,
      label: labels.messages,
      icon: 'messages',
      current: under(pathname, CLUB_MESSAGES_HREF),
    },
  ]
  if (extra) {
    // An order belongs to Payments (a kit order is paid there).
    const claims = extra.href === CLUB_PAYMENTS_HREF ? [CLUB_PAYMENTS_HREF, CLUB_ORDERS_HREF] : [extra.href]
    tabs.push({ ...extra, current: claims.some((href) => under(pathname, href)) })
  }
  // One current mark per page: a path a tab claims (an order under Payments) marks no More entry, and More is current on
  // its pages, whatever the grants, unless a tab already claims the path.
  const tabCurrent = tabs.some((tab) => tab.current)
  const moreCurrent =
    !tabCurrent &&
    (MORE_PATHS.some((href) => under(pathname, href)) || moduleItems.some((item) => under(pathname, item.href)))
  const items: MemberNavItem[] = [
    { href: CLUB_PROFILE_HREF, label: labels.profile, current: PROFILE_PATHS.some((href) => under(pathname, href)) },
  ]
  for (const entry of MEMBER_MORE_DESTINATIONS) {
    if (!entry.available || !features || entry.href === extra?.href) continue
    if (!entry.features.some((feature) => features.includes(feature))) continue
    if (entry.clubSwitch && input[entry.clubSwitch] !== true) continue
    items.push({ href: entry.href, label: labels[entry.label], current: !tabCurrent && under(pathname, entry.href) })
  }
  for (const item of moduleItems) {
    items.push({ href: item.href, label: item.label, current: !tabCurrent && under(pathname, item.href) })
  }
  if (hasStaffContext(contexts)) items.push({ href: BACKEND_HREF, label: labels.backend, current: false })
  return { tabs, more: { label: labels.more, current: moreCurrent, items } }
}
