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
  // Entries (phase 2, #1112; BR-OE1…BR-OE8, DD-OE08, *Abuse*). An entry of an event the caller does not organise, of
  // another club or an unconfirmed one answers 404 `entry_not_found` (D-034).
  { code: 'entry_not_found', status: 404, messageKey: 'open_events.errors.entry_not_found' },
  { code: 'signup_closed', status: 404, messageKey: 'open_events.errors.signup_closed' },
  { code: 'signup_closed_confirm', status: 410, messageKey: 'open_events.errors.signup_closed_confirm' },
  { code: 'entry_refused', status: 422, messageKey: 'open_events.errors.entry_refused' },
  { code: 'category_invalid', status: 422, messageKey: 'open_events.errors.category_invalid' },
  { code: 'birth_year_out_of_range', status: 422, messageKey: 'open_events.errors.birth_year_out_of_range' },
  { code: 'entry_kind_mismatch', status: 422, messageKey: 'open_events.errors.entry_kind_mismatch' },
  { code: 'fee_tier_invalid', status: 422, messageKey: 'open_events.errors.fee_tier_invalid' },
  { code: 'event_entry_cap', status: 422, messageKey: 'open_events.errors.event_entry_cap' },
  { code: 'entry_state_conflict', status: 409, messageKey: 'open_events.errors.entry_state_conflict' },
  { code: 'category_full', status: 409, messageKey: 'open_events.errors.category_full' },
  { code: 'event_started', status: 409, messageKey: 'open_events.errors.event_started' },
  { code: 'event_ended', status: 409, messageKey: 'open_events.errors.event_ended' },
  { code: 'category_has_entries', status: 409, messageKey: 'open_events.errors.category_has_entries' },
  // Entry fees (phase 3, #1113; DD-OE09, BR-OE8): a fee that is not due on a charge takes no payment or cancellation.
  { code: 'fee_not_due', status: 409, messageKey: 'open_events.errors.fee_not_due' },
  // The day and after (phase 4, #1114; REQ-OE13, BR-OE10): check-in from the day before the event until the day after
  // it ends; standings of team categories only, places 1…n of accepted entries.
  { code: 'check_in_closed', status: 409, messageKey: 'open_events.errors.check_in_closed' },
  { code: 'standings_invalid', status: 422, messageKey: 'open_events.errors.standings_invalid' },
  {
    code: 'signup_not_allowed_on_instance',
    status: 422,
    messageKey: 'open_events.errors.signup_not_allowed_on_instance',
  },
] as const satisfies ErrorCodeTable

export type OpenEventsErrorCode = (typeof errorCodes)[number]['code']
