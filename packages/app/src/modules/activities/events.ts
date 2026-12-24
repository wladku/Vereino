import { createModuleEvents } from '@open-mercato/shared/modules/events'

/**
 * Events of `activities` (club spec API table and *Events, Jobs, Notifications*): payloads carry ids only (S4.6).
 * `activities.occurrence.generated` is batched per activity and names the sessions a write created, changed or removed.
 */
const events = [
  { id: 'activities.activity.created', label: 'Activity created', entity: 'activity', category: 'crud' },
  { id: 'activities.activity.updated', label: 'Activity updated', entity: 'activity', category: 'crud' },
  { id: 'activities.activity.deleted', label: 'Activity deleted', entity: 'activity', category: 'crud' },
  { id: 'activities.occurrence.generated', label: 'Sessions generated', entity: 'occurrence', category: 'custom' },
  { id: 'activities.occurrence.updated', label: 'Session updated', entity: 'occurrence', category: 'crud' },
  { id: 'activities.occurrence.cancelled', label: 'Session cancelled', entity: 'occurrence', category: 'custom' },
  // #32: declarations carry the attendance, session and person ids, the status and the guardian's user ids to notify.
  { id: 'activities.attendance.declared', label: 'Attendance declared', entity: 'attendance', category: 'custom' },
  {
    id: 'activities.attendance.guardian_decided',
    label: 'Guardian decided on a declaration',
    entity: 'attendance',
    category: 'custom',
  },
  {
    id: 'activities.attendance_policy.created',
    label: 'Attendance policy created',
    entity: 'attendance_policy',
    category: 'crud',
  },
  {
    id: 'activities.attendance_policy.updated',
    label: 'Attendance policy updated',
    entity: 'attendance_policy',
    category: 'crud',
  },
  {
    id: 'activities.attendance_policy.deleted',
    label: 'Attendance policy deleted',
    entity: 'attendance_policy',
    category: 'crud',
  },
  // #33: the coach's check-off names the session, the persons whose actual attendance changed and the acting role;
  // closing the session with it also emits `activities.occurrence.completed`.
  { id: 'activities.attendance.marked', label: 'Attendance checked off', entity: 'attendance', category: 'custom' },
  { id: 'activities.occurrence.completed', label: 'Session closed', entity: 'occurrence', category: 'custom' },
  // Any-discipline spec REQ-AD08 (#1503): a competition's participant results were saved (or undone). Ids and counts
  // only — never names, places or values.
  {
    id: 'activities.occurrence.results_recorded',
    label: 'Competition results recorded',
    entity: 'occurrence',
    category: 'custom',
  },
  // E06-S13 #95: the assigned coach reported an absence (the session has no coach), or the coordinator assigned a
  // coach; both name the session, the previous and the new coach and the substitution entry.
  {
    id: 'activities.occurrence.coach_unassigned',
    label: 'Coach reported an absence',
    entity: 'occurrence',
    category: 'custom',
  },
  {
    id: 'activities.occurrence.coach_changed',
    label: 'Session coach changed',
    entity: 'occurrence',
    category: 'custom',
  },
  // Coach substitutions spec phase 1 (#1581): a cover request was opened, accepted, confirmed, declined, withdrawn or
  // expired. Ids and scope only (`id`, `occurrenceId`, the person ids) — never the note.
  { id: 'activities.cover_request.opened', label: 'Cover request opened', entity: 'cover_request', category: 'custom' },
  {
    id: 'activities.cover_request.accepted',
    label: 'Cover request accepted',
    entity: 'cover_request',
    category: 'custom',
  },
  {
    id: 'activities.cover_request.confirmed',
    label: 'Cover request confirmed',
    entity: 'cover_request',
    category: 'custom',
  },
  {
    id: 'activities.cover_request.declined',
    label: 'Cover request declined',
    entity: 'cover_request',
    category: 'custom',
  },
  {
    id: 'activities.cover_request.withdrawn',
    label: 'Cover request withdrawn',
    entity: 'cover_request',
    category: 'custom',
  },
  {
    id: 'activities.cover_request.expired',
    label: 'Cover request expired',
    entity: 'cover_request',
    category: 'custom',
  },
  // Open tournaments spec DD-OE03, Q-OE03 (#1111): ids only. `updated` follows every change of a club event, its parts
  // or a part's session (`subscribers/club-event-session-changed.ts`); `cancelled` follows the cancel command.
  { id: 'activities.club_event.updated', label: 'Club event updated', entity: 'club_event', category: 'custom' },
  { id: 'activities.club_event.cancelled', label: 'Club event cancelled', entity: 'club_event', category: 'custom' },
  // Absence notices spec *Events* (D-059; phase 1, #1420): ids only (`id`, `personId`, `occurrenceIds`), never the
  // category or the note.
  {
    id: 'activities.absence_notice.created',
    label: 'Absence notice created',
    entity: 'absence_notice',
    category: 'crud',
  },
  {
    id: 'activities.absence_notice.updated',
    label: 'Absence notice updated',
    entity: 'absence_notice',
    category: 'crud',
  },
  {
    id: 'activities.absence_notice.ended',
    label: 'Absence notice ended',
    entity: 'absence_notice',
    category: 'custom',
  },
  {
    id: 'activities.absence_notice.withdrawn',
    label: 'Absence notice withdrawn',
    entity: 'absence_notice',
    category: 'custom',
  },
  // Match call-up spec phase 1 (#1927, Q-SQ02): a coach sent or changed a session's squad — the session and squad ids,
  // the person ids added and removed by this send, and when it was sent. Ids only.
  { id: 'activities.squad.sent', label: 'Squad sent', entity: 'squad', category: 'custom' },
] as const

export const eventsConfig = createModuleEvents({ moduleId: 'activities', events })

/** Type-safe emitter for `activities` events. */
export const emitActivitiesEvent = eventsConfig.emit

export type ActivitiesEventId = (typeof events)[number]['id']

export default eventsConfig
