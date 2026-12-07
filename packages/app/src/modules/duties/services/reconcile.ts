// The system reconciliations of `duties` (volunteer duty spec REQ-VD01, REQ-VD02, REQ-VD07, *Transitions*; #1126):
// ending a slot with its sign-ups (cancelled by staff or with its session, closed while duties are off), shifting a slot
// after its session moved, and checking open slots against their sessions (series edits and deletes, the daily job);
// phase 5 (REQ-VD16, #1130): checking open slots on a club event as a whole against the event — a removed or cancelled
// event, or one left without a planned part session, cancels them. They keep their window when a part moves.
// The caller owns the transaction, enqueues the returned notices and publishes them after the commit.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { DutySignup, DutySlot } from '../data/entities'
import { refreshSignupWindows } from '../data/queries'
import type { DutiesNoticeKind } from '../emails/templates'
import { ACTIVE_SIGNUP_STATUSES, shiftedWindow, type SignupStatus, type SlotStatus } from '../lib/rules'
import { clubEventParts, sessionFacts, type DutiesScope, type OccurrenceFact } from './directory'
import type { DutyNotice } from './notify'
import { readSettings } from './session'

export function slotRef(slot: DutySlot): DutyNotice['slot'] {
  return {
    occurrenceId: slot.occurrenceId ?? null,
    clubEventId: slot.clubEventId ?? null,
    name: slot.name,
    startsAt: slot.startsAt,
  }
}

/** The active sign-ups of the slots, row-locked (the slots are locked first by the caller). */
export async function activeSignupsOf(
  em: EntityManager,
  scope: DutiesScope,
  slotIds: readonly string[],
): Promise<DutySignup[]> {
  if (slotIds.length === 0) return []
  return em.find(
    DutySignup,
    { ...scope, slotId: { $in: [...slotIds] }, active: true, deletedAt: null },
    { orderBy: { createdAt: 'asc', id: 'asc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
  )
}

/** Ends one sign-up with `status`; the slot's place is freed by the caller. */
export function endSignup(row: DutySignup, status: SignupStatus, now: Date, byPersonId: string | null): void {
  row.status = status
  row.active = false
  row.decidedAt = now
  row.decidedByPersonId = byPersonId
  row.updatedAt = now
}

/**
 * Ends every listed slot with `slotStatus` and its active sign-ups as `cancelled`; each volunteer gets a notice of
 * `kind` (vocabulary *Transitions*: staff cancel, session cancelled or removed, duties switched off).
 */
export async function endSlots(
  em: EntityManager,
  scope: DutiesScope,
  slots: readonly DutySlot[],
  slotStatus: Exclude<SlotStatus, 'open'>,
  kind: DutiesNoticeKind,
  now: Date,
  byPersonId: string | null = null,
): Promise<{ notices: DutyNotice[]; volunteers: number }> {
  const notices: DutyNotice[] = []
  const signups = await activeSignupsOf(
    em,
    scope,
    slots.map((slot) => slot.id),
  )
  for (const slot of slots) {
    for (const signup of signups.filter((row) => row.slotId === slot.id)) {
      endSignup(signup, 'cancelled', now, byPersonId)
      notices.push({ kind, recipients: [signup.personId], sourceId: signup.id, version: now, slot: slotRef(slot) })
    }
    slot.status = slotStatus
    slot.taken = 0
    slot.updatedAt = now
  }
  return { notices, volunteers: new Set(signups.map((row) => row.personId)).size }
}

/** The volunteers of a slot, each told with a notice of `kind` (a move, a place change). */
export async function tellVolunteers(
  em: EntityManager,
  scope: DutiesScope,
  slot: DutySlot,
  kind: DutiesNoticeKind,
  version: Date,
): Promise<DutyNotice[]> {
  const signups = await em.find(DutySignup, {
    ...scope,
    slotId: slot.id,
    status: { $in: [...ACTIVE_SIGNUP_STATUSES] },
    deletedAt: null,
  })
  return signups.map((signup) => ({
    kind,
    recipients: [signup.personId],
    sourceId: signup.id,
    version,
    slot: slotRef(slot),
  }))
}

/**
 * Aligns a slot with its moved session (REQ-VD07): the window shifts by the start's offset (clamped), the snapshots
 * follow, `moved_at` lifts the cut-off when the start moved, and the volunteers are told. Nothing when the session's
 * times are the ones the slot was last aligned with (a redelivered event).
 */
export async function shiftSlot(
  em: EntityManager,
  scope: DutiesScope,
  slot: DutySlot,
  session: Pick<OccurrenceFact, 'startAt' | 'endAt'>,
  now: Date,
): Promise<DutyNotice[]> {
  const after = { startAt: new Date(session.startAt), endAt: new Date(session.endAt) }
  if (
    after.startAt.getTime() === slot.sessionStartAt.getTime() &&
    after.endAt.getTime() === slot.sessionEndAt.getTime()
  ) {
    return []
  }
  const window = shiftedWindow(
    { startsAt: slot.startsAt, endsAt: slot.endsAt },
    { startAt: slot.sessionStartAt, endAt: slot.sessionEndAt },
    after,
  )
  const windowChanged =
    window.startsAt.getTime() !== slot.startsAt.getTime() || window.endsAt.getTime() !== slot.endsAt.getTime()
  slot.sessionStartAt = after.startAt
  slot.sessionEndAt = after.endAt
  if (!windowChanged) return []
  slot.startsAt = window.startsAt
  slot.endsAt = window.endsAt
  slot.movedAt = now
  slot.updatedAt = now
  await refreshSignupWindows(em, scope, slot.id, window)
  return tellVolunteers(em, scope, slot, 'moved', now)
}

/**
 * Checks open slots against their sessions (REQ-VD07, the series subscriber and the daily job): a session that is gone
 * or cancelled cancels its slots, a moved one shifts them. Idempotent: it compares the slot with the session's times.
 */
export async function reconcileWithSessions(
  container: AwilixContainer,
  em: EntityManager,
  scope: DutiesScope,
  slots: readonly DutySlot[],
  now: Date,
): Promise<{ notices: DutyNotice[]; cancelled: number; shifted: number }> {
  const ofSessions = slots.filter((slot) => slot.occurrenceId)
  if (ofSessions.length === 0) return { notices: [], cancelled: 0, shifted: 0 }
  const occurrenceIds = [...new Set(ofSessions.map((slot) => slot.occurrenceId as string))]
  const sessions = await sessionFacts(container, scope, occurrenceIds, em)
  const gone = ofSessions.filter((slot) => {
    const session = sessions.get(slot.occurrenceId as string)
    return !session || session.status === 'cancelled'
  })
  const ended = await endSlots(em, scope, gone, 'cancelled', 'cancelled', now)
  const notices = [...ended.notices]
  let shifted = 0
  for (const slot of ofSessions.filter((row) => !gone.includes(row))) {
    const moved = await shiftSlot(em, scope, slot, sessions.get(slot.occurrenceId as string) as OccurrenceFact, now)
    if (slot.movedAt?.getTime() === now.getTime()) shifted += 1
    notices.push(...moved)
  }
  return { notices, cancelled: gone.length, shifted }
}

/**
 * Checks open slots on a club event as a whole against their events (REQ-VD16; the `activities.club_event.*`
 * subscribers and the daily job): a removed or cancelled event, or one with no planned part session left, cancels its
 * slots and tells their volunteers. Idempotent: a cancelled slot is no longer open.
 */
export async function reconcileWithEvents(
  container: AwilixContainer,
  em: EntityManager,
  scope: DutiesScope,
  slots: readonly DutySlot[],
  now: Date,
): Promise<{ notices: DutyNotice[]; cancelled: number }> {
  const ofEvents = slots.filter((slot) => slot.clubEventId)
  if (ofEvents.length === 0) return { notices: [], cancelled: 0 }
  const gone: DutySlot[] = []
  for (const clubEventId of [...new Set(ofEvents.map((slot) => slot.clubEventId as string))]) {
    const event = await clubEventParts(container, scope, clubEventId, em)
    const live =
      event !== null && event.status === 'planned' && event.sessions.some((session) => session.status === 'planned')
    if (!live) gone.push(...ofEvents.filter((slot) => slot.clubEventId === clubEventId))
  }
  const ended = await endSlots(em, scope, gone, 'cancelled', 'cancelled', now)
  return { notices: ended.notices, cancelled: gone.length }
}

/** The open slots that have not ended, row-locked, narrowed by `where`. */
export function lockedOpenSlots(
  em: EntityManager,
  scope: DutiesScope,
  now: Date,
  where: Record<string, unknown> = {},
): Promise<DutySlot[]> {
  return em.find(
    DutySlot,
    { ...scope, ...where, status: 'open', endsAt: { $gt: now }, deletedAt: null },
    { orderBy: { startsAt: 'asc', id: 'asc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
  )
}

/**
 * REQ-VD01: while the club has duties off, every future open slot is closed and its volunteers told. Only the club's
 * own setting counts: the instance switch (#1263) makes duties inactive without closing anything, so a club's slots and
 * sign-ups are there again once the switch is set.
 */
export async function closeWhileDisabled(
  em: EntityManager,
  scope: DutiesScope,
  now: Date,
): Promise<{ notices: DutyNotice[]; slots: number; volunteers: number }> {
  const settings = await readSettings(em, scope)
  if (settings.stored) return { notices: [], slots: 0, volunteers: 0 }
  const slots = await em.find(
    DutySlot,
    { ...scope, status: 'open', startsAt: { $gt: now }, deletedAt: null },
    { orderBy: { startsAt: 'asc', id: 'asc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
  )
  const ended = await endSlots(em, scope, slots, 'closed', 'disabled', now)
  return { notices: ended.notices, slots: slots.length, volunteers: ended.volunteers }
}

/** `impactOf` on a fork of the request's EntityManager (the impact route's read). */
export function readImpact(
  container: AwilixContainer,
  scope: DutiesScope,
  now: Date,
): Promise<{ futureSlots: number; volunteers: number }> {
  return impactOf(container.resolve<EntityManager>('em').fork(), scope, now)
}

/** What switching duties off would close (`GET /api/duties/impact`): future open slots and their volunteers. */
export async function impactOf(
  em: EntityManager,
  scope: DutiesScope,
  now: Date,
): Promise<{ futureSlots: number; volunteers: number }> {
  const slots = await em.find(
    DutySlot,
    { ...scope, status: 'open', startsAt: { $gt: now }, deletedAt: null },
    { fields: ['id'] },
  )
  if (slots.length === 0) return { futureSlots: 0, volunteers: 0 }
  const signups = await em.find(
    DutySignup,
    { ...scope, slotId: { $in: slots.map((slot) => slot.id) }, active: true, deletedAt: null },
    { fields: ['personId'] },
  )
  return { futureSlots: slots.length, volunteers: new Set(signups.map((row) => row.personId)).size }
}
