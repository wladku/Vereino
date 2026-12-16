// Error codes owned by `pilot_register` (engineering standards S6.7; pilot register spec *API, Command, and Error
// Contracts*; #993, #994, #1027, #1529). Thrown through `api/errors.ts`.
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
  // The lapse guards' codes (`club_read_only`, `club_access_lapsed`, `club_unavailable`; #1027, #1233) belong to
  // `club_core`'s club access state since #1529.
  // Operator usage statistics (#1396, DD-US11): the staging pilot mark on a counted row or on a production instance.
  { code: 'staging_pilot_not_allowed', status: 409, messageKey: 'pilot_register.errors.staging_pilot_not_allowed' },
] as const satisfies ErrorCodeTable

export type PilotRegisterErrorCode = (typeof errorCodes)[number]['code']
