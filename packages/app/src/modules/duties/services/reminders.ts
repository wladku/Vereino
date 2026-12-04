// The notices of the 15-minute `duties:tick` (volunteer duty spec REQ-VD12, REQ-VD13, VD-D05; phase 3, #1128): each
// volunteer of an open slot is reminded at 18:00 club time the day before and 2 h before the start (Q-VD08), and the
// section's coordinators and the session's coach are told once when a slot still has free places 24 h before its start.
// Every notice is keyed by the record and the slot's start (`duties:<kind>:<id>:<starts_at>`), so a tick that runs
// again sends nothing twice and a moved slot is reminded again at its new time. Read-only: the caller enqueues.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { DutySignup, DutySlot } from '../data/entities'
import { TICK_LOOKAHEAD_HOURS, dueReminder, unfilledNoticeDue } from '../lib/rules'
import { clubTimeZone, rosterOn, sectionCoordinators, sessionFacts, type DutiesScope } from './directory'
import type { DutyNotice } from './notify'
import { slotRef } from './reconcile'
import { readSettings } from './session'

const HOUR = 3_600_000

export type TickNotices = { counts: { reminders: number; unfilled: number }; notices: DutyNotice[] }

/** The reminders and "still unfilled" notices due at `now`; nothing while the club has duties off. */
export async function dueTickNotices(
  container: AwilixContainer,
  em: EntityManager,
  scope: DutiesScope,
  now: Date,
): Promise<TickNotices> {
  const none: TickNotices = { counts: { reminders: 0, unfilled: 0 }, notices: [] }
  if (!(await readSettings(em, scope)).enabled) return none
  const slots = await em.find(
    DutySlot,
    {
      ...scope,
      status: 'open',
      deletedAt: null,
      startsAt: { $gt: now, $lte: new Date(now.getTime() + TICK_LOOKAHEAD_HOURS * HOUR) },
    },
    { orderBy: { startsAt: 'asc', id: 'asc' } },
  )
  if (slots.length === 0) return none
  const sessions = await sessionFacts(container, scope, [...new Set(slots.map((slot) => slot.occurrenceId))], em)
  const live = slots.filter((slot) => sessions.get(slot.occurrenceId)?.status === 'planned')
  if (live.length === 0) return none
  const timeZone = await clubTimeZone(container, scope, em)
  const signups = await em.find(
    DutySignup,
    {
      ...scope,
      slotId: { $in: live.map((slot) => slot.id) },
      active: true,
      status: { $in: ['confirmed', 'swap_requested'] },
      deletedAt: null,
    },
    { orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  const notices: DutyNotice[] = []
  let reminders = 0
  let unfilled = 0
  for (const slot of live) {
    for (const signup of signups.filter((row) => row.slotId === slot.id)) {
      const kind = dueReminder(slot.startsAt, timeZone, now)
      if (!kind) continue
      reminders += 1
      notices.push({
        kind,
        recipients: [signup.personId],
        sourceId: signup.id,
        version: slot.startsAt,
        slot: slotRef(slot),
      })
    }
    if (!unfilledNoticeDue(slot, now)) continue
    const session = sessions.get(slot.occurrenceId)
    if (!session) continue
    const coordinators = await sectionCoordinators(container, scope, slot.sectionId, session.occurrenceDate, em)
    const coaches = (await rosterOn(container, scope, slot.groupId, session.occurrenceDate, em))
      .filter((entry) => entry.role === 'coach')
      .map((entry) => entry.personId)
    const recipients = [
      ...new Set([...coordinators, ...coaches, ...(session.coachPersonId ? [session.coachPersonId] : [])]),
    ]
    if (recipients.length === 0) continue
    unfilled += 1
    notices.push({ kind: 'unfilled', recipients, sourceId: slot.id, version: slot.startsAt, slot: slotRef(slot) })
  }
  return { counts: { reminders, unfilled }, notices }
}
