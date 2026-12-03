// Error codes owned by `open_events` (engineering standards S6.7; open tournaments spec *API, Command, and Error
// Contracts*; #1111). Thrown through `api/errors.ts`. An unknown club event, one of another club or one the caller does
// not organise answers 404 `open_event_not_found` (D-034); a stale lock token the platform's `optimistic_lock_conflict`.
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  { code: 'open_event_not_found', status: 404, messageKey: 'open_events.errors.open_event_not_found' },
  // The set-up (REQ-OE01, BR-OE6, DD-OE05, DD-OE10, DD-OE12).
  { code: 'event_cancelled', status: 409, messageKey: 'open_events.errors.event_cancelled' },
  { code: 'event_not_public', status: 422, messageKey: 'open_events.errors.event_not_public' },
  { code: 'deadline_required', status: 422, messageKey: 'open_events.errors.deadline_required' },
  { code: 'deadline_after_start', status: 422, messageKey: 'open_events.errors.deadline_after_start' },
  { code: 'categories_required', status: 422, messageKey: 'open_events.errors.categories_required' },
  { code: 'category_years_invalid', status: 422, messageKey: 'open_events.errors.category_years_invalid' },
  { code: 'category_member_fee_team', status: 422, messageKey: 'open_events.errors.category_member_fee_team' },
  { code: 'category_not_found', status: 422, messageKey: 'open_events.errors.category_not_found' },
  { code: 'organiser_invalid', status: 422, messageKey: 'open_events.errors.organiser_invalid' },
  { code: 'partner_club_invalid', status: 422, messageKey: 'open_events.errors.partner_club_invalid' },
  // The public block (REQ-OE02): the event has no sign-up settings, is not public or the club publishes no events.
  { code: 'open_event_not_published', status: 404, messageKey: 'open_events.errors.open_event_not_published' },
] as const satisfies ErrorCodeTable

export type OpenEventsErrorCode = (typeof errorCodes)[number]['code']
