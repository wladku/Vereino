// Error codes owned by `lifts` (engineering standards S6.7; parent lifts spec *API, Command, and Error Contracts*,
// #922). Thrown through `api/errors.ts`. A stale lock token answers the platform's `optimistic_lock_conflict`.
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  // REQ-LF01: while the club has lifts off, every lifts route answers like an unknown one.
  { code: 'lifts_disabled', status: 404, messageKey: 'lifts.errors.lifts_disabled' },
  // An unknown session, or one the caller is not eligible for (not a guardian, adult participant or staff of it).
  { code: 'lifts_session_not_found', status: 404, messageKey: 'lifts.errors.lifts_session_not_found' },
  { code: 'lifts_not_in_circle', status: 404, messageKey: 'lifts.errors.lifts_not_in_circle' },
  { code: 'lifts_offer_not_found', status: 404, messageKey: 'lifts.errors.lifts_offer_not_found' },
  { code: 'lifts_request_not_found', status: 404, messageKey: 'lifts.errors.lifts_request_not_found' },
  // A passenger who is not the requester's ward on the session's roster (nor the adult requester).
  { code: 'lifts_passenger_not_found', status: 404, messageKey: 'lifts.errors.lifts_passenger_not_found' },
  { code: 'lifts_consent_required', status: 403, messageKey: 'lifts.errors.lifts_consent_required' },
  // REQ-LF12: a minor sees their own lift and writes nothing.
  { code: 'lifts_minor_read_only', status: 403, messageKey: 'lifts.errors.lifts_minor_read_only' },
  // LF-D07: the session started (or is no longer planned).
  { code: 'lifts_session_closed', status: 409, messageKey: 'lifts.errors.lifts_session_closed' },
  // REQ-LF11: the private-arrangement notice is acknowledged before the first write.
  { code: 'lifts_notice_required', status: 409, messageKey: 'lifts.errors.lifts_notice_required' },
  { code: 'lifts_notice_outdated', status: 409, messageKey: 'lifts.errors.lifts_notice_outdated' },
  // One open offer per driver, session and direction.
  { code: 'lifts_offer_exists', status: 409, messageKey: 'lifts.errors.lifts_offer_exists' },
  { code: 'lifts_seats_full', status: 409, messageKey: 'lifts.errors.lifts_seats_full' },
  { code: 'lifts_seats_below_taken', status: 409, messageKey: 'lifts.errors.lifts_seats_below_taken' },
  // One active request or lift per child, session and direction.
  { code: 'lifts_passenger_taken', status: 409, messageKey: 'lifts.errors.lifts_passenger_taken' },
  { code: 'lifts_invalid_transition', status: 409, messageKey: 'lifts.errors.lifts_invalid_transition' },
  { code: 'lifts_pickup_time_invalid', status: 422, messageKey: 'lifts.errors.lifts_pickup_time_invalid' },
  // Spec *Abuse and failure modes* (#942): one account's writes over the per-user limit (`lib/write-limits.ts`).
  { code: 'lifts_rate_limited', status: 429, messageKey: 'lifts.errors.lifts_rate_limited' },
] as const satisfies ErrorCodeTable

export type LiftsErrorCode = (typeof errorCodes)[number]['code']
