// Error codes owned by `duties` (engineering standards S6.7; volunteer duty spec *API, Command, and Error Contracts*,
// #1126). Thrown through `api/errors.ts`. A stale lock token answers the platform's `optimistic_lock_conflict`.
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  // REQ-VD01: while the club has duties off, every duties route but `status` answers like an unknown one.
  { code: 'duties_disabled', status: 404, messageKey: 'duties.errors.duties_disabled' },
  // #1263 (Q-VD04): `enabled: true` while the instance switch `VEREINO_DUTIES` is off; the settings say why.
  { code: 'duties_unavailable', status: 409, messageKey: 'duties.errors.duties_unavailable' },
  // An unknown session, one of another club, or one the caller may not read or manage.
  { code: 'duties_session_not_found', status: 404, messageKey: 'duties.errors.duties_session_not_found' },
  // Phase 5: an unknown club event, one of another club, or one the caller is neither staff of nor in the audience of.
  { code: 'duties_club_event_not_found', status: 404, messageKey: 'duties.errors.duties_club_event_not_found' },
  { code: 'duties_slot_not_found', status: 404, messageKey: 'duties.errors.duties_slot_not_found' },
  { code: 'duties_signup_not_found', status: 404, messageKey: 'duties.errors.duties_signup_not_found' },
  // REQ-VD03: a minor with an account sees the slots and writes nothing.
  { code: 'duties_minor_read_only', status: 403, messageKey: 'duties.errors.duties_minor_read_only' },
  // Vocabulary *Slot window*.
  { code: 'duties_window_invalid', status: 400, messageKey: 'duties.errors.duties_window_invalid' },
  // Phase 5 (REQ-VD16): a session slot takes `group` or `section`, a slot on a club event as a whole `event` only.
  { code: 'duties_audience_invalid', status: 400, messageKey: 'duties.errors.duties_audience_invalid' },
  // Vocabulary *Open slot*: cancelled, closed, its session not planned, or started.
  { code: 'duties_slot_closed', status: 409, messageKey: 'duties.errors.duties_slot_closed' },
  { code: 'duties_slot_full', status: 409, messageKey: 'duties.errors.duties_slot_full' },
  { code: 'duties_capacity_below_taken', status: 409, messageKey: 'duties.errors.duties_capacity_below_taken' },
  { code: 'duties_already_signed_up', status: 409, messageKey: 'duties.errors.duties_already_signed_up' },
  { code: 'duties_overlap', status: 409, messageKey: 'duties.errors.duties_overlap' },
  // REQ-VD05 (phase 1): after the cut-off the volunteer asks the coordinator.
  { code: 'duties_after_cutoff', status: 409, messageKey: 'duties.errors.duties_after_cutoff' },
  { code: 'duties_invalid_transition', status: 409, messageKey: 'duties.errors.duties_invalid_transition' },
  // An audience narrowed so that a signed-up volunteer would lose eligibility.
  {
    code: 'duties_audience_excludes_volunteer',
    status: 409,
    messageKey: 'duties.errors.duties_audience_excludes_volunteer',
  },
  // REQ-VD09 (phase 2, #1127): an unknown template, one of another club, or one of a section the caller may not use.
  { code: 'duties_template_not_found', status: 404, messageKey: 'duties.errors.duties_template_not_found' },
  // A second live template with the same name in the section (case and spaces ignored).
  { code: 'duties_template_name_taken', status: 409, messageKey: 'duties.errors.duties_template_name_taken' },
  // Applying a template: the named item's window breaks the slot window rule on this session (`{item}`).
  { code: 'duties_template_window_invalid', status: 400, messageKey: 'duties.errors.duties_template_window_invalid' },
  // Applying a template: the named item would start at or before now (`{item}`).
  { code: 'duties_template_item_started', status: 409, messageKey: 'duties.errors.duties_template_item_started' },
  // Phase 3 (REQ-VD11, #1128): a swap is asked for only after the cut-off; before it the volunteer withdraws.
  { code: 'duties_before_cutoff', status: 409, messageKey: 'duties.errors.duties_before_cutoff' },
  // REQ-VD13: "Poproś o pomoc" at most once per slot every 6 hours (the body's `nextAt`: when the next one may go).
  { code: 'duties_help_too_soon', status: 429, messageKey: 'duties.errors.duties_help_too_soon' },
  // Spec *Abuse and failure*: one account's writes over the per-user limit (`lib/write-limits.ts`).
  { code: 'duties_rate_limited', status: 429, messageKey: 'duties.errors.duties_rate_limited' },
  // Phase 4 (REQ-VD14, #1129): the person to assign is unknown, of another club, a minor or not eligible for the slot.
  { code: 'duties_candidate_not_found', status: 404, messageKey: 'duties.errors.duties_candidate_not_found' },
  // An assignment answered after its deadline (the 15-minute tick has not ended it yet).
  { code: 'duties_assignment_expired', status: 409, messageKey: 'duties.errors.duties_assignment_expired' },
  // REQ-VD15: an unknown section, one of another club, or one the caller does not coordinate.
  { code: 'duties_section_not_found', status: 404, messageKey: 'duties.errors.duties_section_not_found' },
  // REQ-VD15, Q-VD07: a from–to with only one bound, the end before the start, or longer than 400 days.
  { code: 'duties_period_invalid', status: 400, messageKey: 'duties.errors.duties_period_invalid' },
] as const satisfies ErrorCodeTable

export type DutiesErrorCode = (typeof errorCodes)[number]['code']
