// Error codes owned by `pilot_register` (engineering standards S6.7; pilot register spec *API, Command, and Error
// Contracts*; #993, #994, #1027). Thrown through `api/errors.ts`.
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  // The operator scope (`VEREINO_OPERATOR_*`) is unset or unknown: every operator route fails closed.
  { code: 'configuration_missing', status: 503, messageKey: 'pilot_register.errors.configuration_missing' },
  // A session of any tenant other than the operator tenant (a club role, a platform superadmin).
  { code: 'operator_only', status: 403, messageKey: 'pilot_register.errors.operator_only' },
  { code: 'pilot_not_found', status: 404, messageKey: 'pilot_register.errors.pilot_not_found' },
  { code: 'pilot_invalid_transition', status: 409, messageKey: 'pilot_register.errors.pilot_invalid_transition' },
  { code: 'version_conflict', status: 409, messageKey: 'pilot_register.errors.version_conflict' },
  { code: 'invalid_first_paid_month', status: 400, messageKey: 'pilot_register.errors.invalid_first_paid_month' },
  { code: 'length_too_long', status: 400, messageKey: 'pilot_register.errors.length_too_long' },
  // A status correction to `pilot` or `deciding` of a row without a start date.
  { code: 'start_date_required', status: 400, messageKey: 'pilot_register.errors.start_date_required' },
  // Another live tier already has this label or this threshold (phase 2, #994).
  { code: 'tier_duplicate', status: 409, messageKey: 'pilot_register.errors.tier_duplicate' },
  { code: 'tier_not_found', status: 404, messageKey: 'pilot_register.errors.tier_not_found' },
  // Phase 4 (#1027), only while the lapse switch is on: a write in a club that is read-only after its pilot lapsed …
  { code: 'club_read_only', status: 403, messageKey: 'pilot_register.errors.club_read_only' },
  // … and any request of a user without the `club_admin` grant of such a club.
  { code: 'club_access_lapsed', status: 403, messageKey: 'pilot_register.errors.club_access_lapsed' },
  // … and a sessionless public flow (application, entry, rental request) that would take a new person's data into
  // such a club (#1233, security report M-2).
  { code: 'club_unavailable', status: 403, messageKey: 'pilot_register.errors.club_unavailable' },
  // Operator usage statistics (#1396, DD-US11): the staging pilot mark on a counted row or on a production instance.
  { code: 'staging_pilot_not_allowed', status: 409, messageKey: 'pilot_register.errors.staging_pilot_not_allowed' },
  // Operator usage statistics phase 2 (#1397): a club detail range longer than 400 days.
  { code: 'usage_range_too_long', status: 400, messageKey: 'pilot_register.errors.usage_range_too_long' },
] as const satisfies ErrorCodeTable

export type PilotRegisterErrorCode = (typeof errorCodes)[number]['code']
