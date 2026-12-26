// The allow-lists of the club access state's guards (club access state spec REQ-AS04, DD-AS11; #1529, moved verbatim
// from the pilot register's lapse rule, REQ-PR12, #1027, #1233). While a club is restricted (stage `read_only` or
// `due_for_deletion`, restrictions active), these say which commands, API paths and pages still run. Pure; names no
// writer of the state.

/** The message page a user without `club_admin` of a restricted club is sent to (member app, phone first). */
export const RESTRICTED_PAGE_PATH = '/club/lapsed'

/**
 * The data-subject rights the club (the controller) must still honour while it is restricted (#1233, security report
 * M-1; GDPR art. 7(3), 16 and 17): withdrawing a consent (one's own, a guardian's for a ward, the administrator's on a
 * person's behalf, a photo), correcting data (one's own profile, the administrator's correction of a person) and
 * leaving or erasure (filing or withdrawing a departure request, the administrator recording and carrying out a
 * departure or an erasure, erasing an applicant or an entrant). The guard only stops refusing them: every command still
 * runs its own feature, grant and scope checks.
 */
export const DATA_SUBJECT_RIGHTS_COMMANDS: readonly string[] = [
  // art. 7(3): withdrawing a consent
  'people.persons.set_own_consents',
  'people.guardianships.set_consents',
  'people.persons.photo.remove',
  // art. 16: rectification
  'people.persons.update_self',
  'people.persons.update',
  // art. 17: leaving and erasure
  'people.departure_requests.file',
  'people.departure_requests.withdraw',
  'people.departure_requests.record',
  'people.persons.depart',
  'people.persons.anonymize',
  'enrolment.applications.erase_applicant',
  'open_events.entries.erase_entrant',
]

/**
 * Commands a restricted club may still run: the access state's own command (its writer runs it in a job context), the
 * club administrator's export request, the actor's own profile update (a password or language change of one's own
 * account) and the data-subject rights (`DATA_SUBJECT_RIGHTS_COMMANDS`). A writer's own commands need no entry (DD-AS11):
 * they run without a user (a club job, the shell) or in a tenant that holds no club, and neither is ever refused.
 */
export function commandAllowedWhileRestricted(
  commandId: string,
  input: { id?: unknown } | null | undefined,
  actorId: string | null,
): boolean {
  if (commandId.startsWith('club_core.access_state.')) return true
  if (commandId === 'club_core.clubs.export_request') return true
  if (DATA_SUBJECT_RIGHTS_COMMANDS.includes(commandId)) return true
  return commandId === 'auth.users.update' && actorId !== null && input?.id === actorId
}

/**
 * The member routes of the data-subject rights (#1233, M-1), without `/api`: the own profile and its correction
 * (`/people/me`), the own consents and a ward's image-consent history, the own departure and erasure requests, and a
 * guardian's consents for a ward.
 */
const RIGHTS_API_PATHS: readonly RegExp[] = [
  /^\/people\/me$/,
  /^\/people\/me\/consents$/,
  /^\/people\/me\/consents\/[^/]+\/image-history$/,
  /^\/people\/me\/departure-requests(\/[^/]+)?$/,
  /^\/people\/guardianships\/[^/]+\/consents$/,
]

/**
 * API paths (without `/api`) a user without `club_admin` of a restricted club may still call: sign-in, session and
 * sign-out (`/auth/…`), the own profile (`/foundation/profile/…`) and the member routes of the data-subject rights.
 */
export function apiPathAllowedWhileRestricted(pathname: string): boolean {
  if (pathname.startsWith('/auth/') || pathname === '/auth' || pathname.startsWith('/foundation/profile')) return true
  return RIGHTS_API_PATHS.some((pattern) => pattern.test(pathname))
}

/**
 * The member pages of the data-subject rights such a user may still open (#1233, M-1): the profile (own consents and
 * own data, the list of wards), a ward's page (the guardian's consents for the ward: regulations, image, trips,
 * medical) and the leave page (departure and erasure requests).
 */
export const RIGHTS_PAGE_PATTERNS: readonly RegExp[] = [
  /^\/club\/profile$/,
  /^\/club\/profile\/leave$/,
  /^\/club\/wards\/[^/]+$/,
]

/** Pages such a user may still open: the message page itself and the pages of the data-subject rights. */
export function pagePathAllowedWhileRestricted(pathname: string): boolean {
  return pathname === RESTRICTED_PAGE_PATH || RIGHTS_PAGE_PATTERNS.some((pattern) => pattern.test(pathname))
}

/** The two refusals of a restricted club whose text follows the restriction's cause (#2019). */
export type RestrictionRefusalCode = 'club_read_only' | 'club_access_lapsed'

/**
 * The texts of the refusals for an overdue payment (#2019). The administrator's names the overdue payment; the
 * member's only says that access is paused, like the `/club/lapsed` title (#1953), and never reveals the payment.
 */
export const PAYMENT_OVERDUE_REFUSAL_KEYS: Readonly<Record<RestrictionRefusalCode, string>> = {
  club_read_only: 'club_core.errors.club_read_only_payment_overdue',
  club_access_lapsed: 'club_core.errors.club_access_lapsed_payment_overdue',
}

/**
 * The message key that replaces a refusal's table text for the restriction's cause, or null to keep the table text
 * (`pilot_ended`, no stored cause, or a value that is no known cause). Only the text changes: the code, the 403 and the
 * refusal itself stay.
 */
export function restrictionRefusalMessageKey(code: RestrictionRefusalCode, cause: unknown): string | null {
  return cause === 'payment_overdue' ? PAYMENT_OVERDUE_REFUSAL_KEYS[code] : null
}
