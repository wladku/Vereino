// The reads of `duties` (volunteer duty spec REQ-VD03, REQ-VD06, M-D1, S-D1; #1126): the slots of one session as the
// caller sees them — staff of the session see every slot with full names and the sign-up ids and versions they act on;
// a member sees the slots they may take (an eligible person) or read (a minor participant) with volunteers as
// "Anna K."; a reader who is neither staff nor in any audience of the session reads it as unknown (404). And the
// coordinator's contacts of a slot's volunteers, through the consent-gated `sharedContacts` after the logged reveal.
// Phase 5 (REQ-VD16, #1130): a part's session page also shows the slots on its club event as a whole — to the staff of
// the part and the event's coordinator with full names, to the people of every part's group as members — and the slots
// of one club event read on their own (`GET /api/duties/club-events/{id}`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { Scope } from '@vereino/core'
import { dutiesErrors } from '../api/errors'
import { DutySignup, DutySlot } from '../data/entities'
import { accessOf, type SlotAccess } from '../lib/eligibility'
import { afterCutoff, freePlaces, fullName, shortName, slotOpen, type SlotAudience } from '../lib/rules'
import { clubEventOfOccurrence, findPersons, sharedContacts, type DutiesScope } from './directory'
import {
  isEventCoordinator,
  isPartStaff,
  isSectionCoordinator,
  isSessionStaff,
  isSlotCoordinator,
  loadClubEvent,
  loadSession,
  type DutiesOn,
  type EventContext,
} from './session'

export type VolunteerView = {
  name: string
  mine: boolean
  status: string
  signupId?: string
  updatedAt?: string
}

export type SlotView = {
  id: string
  /** `event`: the slot sits on the club event as a whole (phase 5) and shows on every part's page. */
  target: 'session' | 'event'
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  taken: number
  free: number
  audience: SlotAudience
  notes: string | null
  status: string
  closed: boolean
  /** The caller may sign up (eligible, not a minor, not yet on it, open with a free place). */
  canSignUp: boolean
  /** The caller may edit and cancel the slot (staff of the session; for an event slot its coordinator). */
  canEdit: boolean
  /** The caller may release its volunteers and see their phones (a coordinator of the slot's section). */
  canCoordinate: boolean
  volunteers: VolunteerView[]
  /** `expiresAt`: when an assignment waiting for the caller's answer lapses (phase 4, #1129); null otherwise. */
  mySignup: { id: string; status: string; afterCutoff: boolean; expiresAt: string | null; updatedAt: string } | null
  /**
   * Phase 3 (REQ-VD11, #1128): the oldest swap request the caller may take over (eligible, not on the slot, the slot
   * open); ids only, so a member's view still names nobody beyond "Anna K.".
   */
  takeOver: { signupId: string; updatedAt: string } | null
  updatedAt: string
}

/** The club event a session is a part of, as the session page's duties section needs it (phase 5). */
export type ClubEventRef = {
  id: string
  name: string
  /** The earliest start and latest end of its planned part sessions; null when none is planned. */
  startAt: string | null
  endAt: string | null
  status: 'planned' | 'cancelled'
  /** The caller manages its slots as a whole (its coordinator). */
  canManage: boolean
}

export type OccurrenceDutiesView = {
  session: {
    id: string
    startAt: string
    endAt: string
    status: string
    activityName: string | null
    placeLabel: string | null
  }
  /** The session's club event, when it is a part of one; null otherwise. */
  clubEvent: ClubEventRef | null
  cutoffHours: number
  /** The caller is a minor participant: slots are read-only. */
  minor: boolean
  canManage: boolean
  canCoordinate: boolean
  slots: SlotView[]
}

export type ClubEventDutiesView = {
  clubEvent: ClubEventRef & { sectionId: string | null }
  cutoffHours: number
  minor: boolean
  canManage: boolean
  canCoordinate: boolean
  slots: SlotView[]
}

/** How the caller reads one slot. */
type SlotReading = {
  access: SlotAccess
  /** Full names, sign-up ids and versions (staff). */
  staff: boolean
  canEdit: boolean
  canCoordinate: boolean
  /** The status of the slot's target (`planned` while it takes writes). */
  targetStatus: string | null
}

function eventRef(context: EventContext, canManage: boolean): ClubEventRef {
  return {
    id: context.event.id,
    name: context.event.name,
    startAt: context.window ? context.window.startAt.toISOString() : null,
    endAt: context.window ? context.window.endAt.toISOString() : null,
    status: context.status,
    canManage,
  }
}

/** The views of `slots` as the caller reads each (`readings`), with their active volunteers. */
async function slotViews(
  container: AwilixContainer,
  em: EntityManager,
  scope: DutiesScope,
  slots: readonly DutySlot[],
  readings: ReadonlyMap<string, SlotReading>,
  on: DutiesOn,
  personId: string | null,
  now: Date,
): Promise<SlotView[]> {
  const signups =
    slots.length > 0
      ? await em.find(
          DutySignup,
          { ...scope, slotId: { $in: slots.map((slot) => slot.id) }, active: true, deletedAt: null },
          { orderBy: { createdAt: 'asc', id: 'asc' } },
        )
      : []
  const persons = await findPersons(container, scope, [...new Set(signups.map((row) => row.personId))], em)
  return slots.map((slot) => {
    const reading = readings.get(slot.id) as SlotReading
    const own = signups.filter((row) => row.slotId === slot.id)
    // An assignment the person has not accepted names them to staff and to themselves only (REQ-VD14: they never
    // signed up); other members see the place as taken.
    const shown = reading.staff ? own : own.filter((row) => row.status !== 'proposed' || row.personId === personId)
    const mine = personId ? own.find((row) => row.personId === personId) : undefined
    const open = slotOpen(slot, reading.targetStatus, now)
    const request = own.find((row) => row.status === 'swap_requested' && row.personId !== personId)
    const mayTakeOver = open && !mine && reading.access === 'eligible'
    return {
      id: slot.id,
      target: slot.clubEventId ? ('event' as const) : ('session' as const),
      name: slot.name,
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
      capacity: slot.capacity,
      taken: slot.taken,
      free: freePlaces(slot.capacity, slot.taken),
      audience: slot.audience,
      notes: slot.notes ?? null,
      status: slot.status,
      closed: !open,
      canSignUp: open && !mine && slot.taken < slot.capacity && reading.access === 'eligible',
      canEdit: reading.canEdit,
      canCoordinate: reading.canCoordinate,
      volunteers: shown.map((row) => {
        const person = persons.get(row.personId)
        const first = person?.firstName ?? ''
        const last = person?.lastName ?? ''
        return {
          name: reading.staff ? fullName(first, last) : shortName(first, last),
          mine: row.personId === personId,
          status: row.status,
          ...(reading.staff ? { signupId: row.id, updatedAt: row.updatedAt.toISOString() } : {}),
        }
      }),
      mySignup: mine
        ? {
            id: mine.id,
            status: mine.status,
            afterCutoff: afterCutoff({
              startsAt: slot.startsAt,
              cutoffHours: on.cutoffHours,
              movedAt: slot.movedAt ?? null,
              signedUpAt: mine.createdAt,
              now,
            }),
            expiresAt: mine.status === 'proposed' && mine.expiresAt ? mine.expiresAt.toISOString() : null,
            updatedAt: mine.updatedAt.toISOString(),
          }
        : null,
      takeOver: mayTakeOver && request ? { signupId: request.id, updatedAt: request.updatedAt.toISOString() } : null,
      updatedAt: slot.updatedAt.toISOString(),
    }
  })
}

/** The slots of a session or of a club event as a whole that are not closed, by start. */
function liveSlots(em: EntityManager, scope: DutiesScope, where: { occurrenceId: string } | { clubEventId: string }) {
  return findWithDecryption(
    em,
    DutySlot,
    { ...scope, ...where, deletedAt: null, status: { $ne: 'closed' } },
    { orderBy: { startsAt: 'asc', name: 'asc', id: 'asc' } },
    scope,
  )
}

function byStart(a: DutySlot, b: DutySlot): number {
  return a.startsAt.getTime() - b.startsAt.getTime() || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
}

export async function readOccurrenceDuties(
  container: AwilixContainer,
  scope: DutiesScope,
  occurrenceId: string,
  on: DutiesOn,
  grants: Scope,
  personId: string | null,
  now: Date = new Date(),
): Promise<OccurrenceDutiesView> {
  const em = container.resolve<EntityManager>('em').fork()
  const context = await loadSession(container, scope, occurrenceId, on, em, now)
  if (!context) return dutiesErrors.throw('duties_session_not_found')
  const staff = isSessionStaff(grants, scope, context, personId)
  const canCoordinate = isSectionCoordinator(grants, scope, context.session)
  const sessionSlots = await liveSlots(em, scope, { occurrenceId })
  const groupAccess = accessOf(await context.audience('group'), personId)
  const readings = new Map<string, SlotReading>()
  for (const slot of sessionSlots) {
    const access =
      slot.audience === 'group'
        ? groupAccess
        : slot.audience === 'section'
          ? accessOf(await context.audience('section'), personId)
          : 'none'
    readings.set(slot.id, {
      access,
      staff,
      canEdit: staff,
      canCoordinate,
      targetStatus: context.session.status,
    })
  }
  // REQ-VD16: the slots on the session's club event as a whole show on every part's page.
  const clubEventId = await clubEventOfOccurrence(container, scope, occurrenceId, em)
  const event = clubEventId ? await loadClubEvent(container, scope, clubEventId, on, em, now) : null
  const eventCoordinator = event ? isEventCoordinator(grants, scope, event.event) : false
  const eventSlots = event ? await liveSlots(em, scope, { clubEventId: event.event.id }) : []
  if (event && eventSlots.length > 0) {
    const eventAccess = accessOf(await event.audience(), personId)
    for (const slot of eventSlots) {
      readings.set(slot.id, {
        access: eventAccess,
        staff: staff || eventCoordinator,
        canEdit: eventCoordinator,
        canCoordinate: isSlotCoordinator(grants, scope, slot),
        targetStatus: event.status,
      })
    }
  }
  const all = [...sessionSlots, ...eventSlots].sort(byStart)
  // REQ-VD03: a reader who is neither staff nor in an audience of the session reads it as unknown.
  const reads =
    staff || eventCoordinator || groupAccess !== 'none' || [...readings.values()].some((r) => r.access !== 'none')
  if (!reads) return dutiesErrors.throw('duties_session_not_found')
  const visible = all.filter((slot) => {
    const reading = readings.get(slot.id) as SlotReading
    return reading.staff || reading.access !== 'none'
  })
  const minor = groupAccess === 'minor' && !staff
  return {
    session: {
      id: context.session.id,
      startAt: context.session.startAt,
      endAt: context.session.endAt,
      status: context.session.status,
      activityName: context.session.activityName,
      placeLabel: context.session.placeLabel,
    },
    clubEvent: event ? eventRef(event, eventCoordinator) : null,
    cutoffHours: on.cutoffHours,
    minor,
    canManage: staff,
    canCoordinate,
    slots: await slotViews(container, em, scope, visible, readings, on, personId, now),
  }
}

/**
 * REQ-VD16: the slots on one club event as a whole as the caller reads them — its coordinator and the staff of its
 * parts with full names, the people of every part's group as members. Anyone else, and an unknown, removed or
 * other-club event, reads it as unknown (404).
 */
export async function readClubEventDuties(
  container: AwilixContainer,
  scope: DutiesScope,
  clubEventId: string,
  on: DutiesOn,
  grants: Scope,
  personId: string | null,
  now: Date = new Date(),
): Promise<ClubEventDutiesView> {
  const em = container.resolve<EntityManager>('em').fork()
  const event = await loadClubEvent(container, scope, clubEventId, on, em, now)
  if (!event) return dutiesErrors.throw('duties_club_event_not_found')
  const coordinator = isEventCoordinator(grants, scope, event.event)
  const staff = coordinator || (await isPartStaff(grants, scope, event, personId))
  const access = accessOf(await event.audience(), personId)
  if (!staff && access === 'none') return dutiesErrors.throw('duties_club_event_not_found')
  const slots = await liveSlots(em, scope, { clubEventId: event.event.id })
  const readings = new Map<string, SlotReading>(
    slots.map((slot) => [
      slot.id,
      {
        access,
        staff,
        canEdit: coordinator,
        canCoordinate: isSlotCoordinator(grants, scope, slot),
        targetStatus: event.status,
      },
    ]),
  )
  return {
    clubEvent: { ...eventRef(event, coordinator), sectionId: event.event.sectionId },
    cutoffHours: on.cutoffHours,
    minor: access === 'minor' && !staff,
    canManage: coordinator,
    canCoordinate: coordinator,
    slots: await slotViews(container, em, scope, slots, readings, on, personId, now),
  }
}

export type ContactView = { personId: string; fullName: string; phone: string | null; shared: boolean }

/**
 * REQ-VD06, VD-D04: the phones of a slot's volunteers for a coordinator of its section (or the club administrator).
 * The reveal is written to the action log (ids only) before `sharedContacts` reads anything; a volunteer who does not
 * share contact data with the club's staff shows `shared: false` and no phone.
 */
export async function readSlotContacts(
  ctx: CommandRuntimeContext,
  scope: DutiesScope,
  slotId: string,
  grants: Scope,
): Promise<{ items: ContactView[] }> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const slot = await em.findOne(DutySlot, { id: slotId, ...scope, deletedAt: null })
  if (!slot || !isSlotCoordinator(grants, scope, slot)) {
    return dutiesErrors.throw('duties_slot_not_found')
  }
  const signups = await em.find(
    DutySignup,
    { ...scope, slotId: slot.id, active: true, deletedAt: null },
    { orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  const personIds = [...new Set(signups.map((row) => row.personId))]
  const actingRole = grants.some((grant) => grant.kind === 'club_admin') ? 'club_admin' : 'coordinator'
  await ctx.container.resolve<CommandBus>('commandBus').execute('duties.audit.contacts_revealed', {
    input: { slotId: slot.id, personIds, actingRole },
    ctx,
  })
  const contacts = await sharedContacts(ctx.container, scope, personIds)
  const persons = await findPersons(ctx.container, scope, personIds, em)
  return {
    items: personIds.map((personId) => {
      const contact = contacts.get(personId)
      const person = persons.get(personId)
      return {
        personId,
        fullName: fullName(person?.firstName ?? contact?.firstName ?? '', person?.lastName ?? contact?.lastName ?? ''),
        phone: contact?.phone ?? null,
        shared: Boolean(contact),
      }
    }),
  }
}
