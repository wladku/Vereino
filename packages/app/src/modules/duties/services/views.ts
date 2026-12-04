// The reads of `duties` (volunteer duty spec REQ-VD03, REQ-VD06, M-D1, S-D1; #1126): the slots of one session as the
// caller sees them — staff of the session see every slot with full names and the sign-up ids and versions they act on;
// a member sees the slots they may take (an eligible person) or read (a minor participant) with volunteers as
// "Anna K."; a reader who is neither staff nor in any audience of the session reads it as unknown (404). And the
// coordinator's contacts of a slot's volunteers, through the consent-gated `sharedContacts` after the logged reveal.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { Scope } from '@vereino/core'
import { dutiesErrors } from '../api/errors'
import { DutySignup, DutySlot } from '../data/entities'
import { accessOf, type SlotAccess } from '../lib/eligibility'
import { afterCutoff, freePlaces, fullName, shortName, slotOpen, type Audience } from '../lib/rules'
import { findPersons, sharedContacts, type DutiesScope } from './directory'
import { isSectionCoordinator, isSessionStaff, loadSession, type DutiesOn } from './session'

export type VolunteerView = {
  name: string
  mine: boolean
  status: string
  signupId?: string
  updatedAt?: string
}

export type SlotView = {
  id: string
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  taken: number
  free: number
  audience: Audience
  notes: string | null
  status: string
  closed: boolean
  /** The caller may sign up (eligible, not a minor, not yet on it, open with a free place). */
  canSignUp: boolean
  volunteers: VolunteerView[]
  mySignup: { id: string; status: string; afterCutoff: boolean; updatedAt: string } | null
  /**
   * Phase 3 (REQ-VD11, #1128): the oldest swap request the caller may take over (eligible, not on the slot, the slot
   * open); ids only, so a member's view still names nobody beyond "Anna K.".
   */
  takeOver: { signupId: string; updatedAt: string } | null
  updatedAt: string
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
  cutoffHours: number
  /** The caller is a minor participant: slots are read-only. */
  minor: boolean
  canManage: boolean
  canCoordinate: boolean
  slots: SlotView[]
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
  const slots = await findWithDecryption(
    em,
    DutySlot,
    { ...scope, occurrenceId, deletedAt: null, status: { $ne: 'closed' } },
    { orderBy: { startsAt: 'asc', name: 'asc', id: 'asc' } },
    scope,
  )
  const groupAccess = accessOf(await context.audience('group'), personId)
  const accessBySlot = new Map<string, SlotAccess>()
  for (const slot of slots) {
    accessBySlot.set(
      slot.id,
      slot.audience === 'group' ? groupAccess : accessOf(await context.audience(slot.audience), personId),
    )
  }
  // REQ-VD03: a reader who is neither staff nor in an audience of the session reads it as unknown.
  const reads = staff || groupAccess !== 'none' || [...accessBySlot.values()].some((access) => access !== 'none')
  if (!reads) return dutiesErrors.throw('duties_session_not_found')
  const visible = slots.filter((slot) => staff || accessBySlot.get(slot.id) !== 'none')
  const signups =
    visible.length > 0
      ? await em.find(
          DutySignup,
          { ...scope, slotId: { $in: visible.map((slot) => slot.id) }, active: true, deletedAt: null },
          { orderBy: { createdAt: 'asc', id: 'asc' } },
        )
      : []
  const persons = await findPersons(container, scope, [...new Set(signups.map((row) => row.personId))], em)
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
    cutoffHours: on.cutoffHours,
    minor,
    canManage: staff,
    canCoordinate,
    slots: visible.map((slot) => {
      const own = signups.filter((row) => row.slotId === slot.id)
      const mine = personId ? own.find((row) => row.personId === personId) : undefined
      const open = slotOpen(slot, context.session.status, now)
      const request = own.find((row) => row.status === 'swap_requested' && row.personId !== personId)
      const mayTakeOver = open && !mine && accessBySlot.get(slot.id) === 'eligible'
      return {
        id: slot.id,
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
        canSignUp: open && !mine && slot.taken < slot.capacity && accessBySlot.get(slot.id) === 'eligible',
        volunteers: own.map((row) => {
          const person = persons.get(row.personId)
          const first = person?.firstName ?? ''
          const last = person?.lastName ?? ''
          return {
            name: staff ? fullName(first, last) : shortName(first, last),
            mine: row.personId === personId,
            status: row.status,
            ...(staff ? { signupId: row.id, updatedAt: row.updatedAt.toISOString() } : {}),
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
              updatedAt: mine.updatedAt.toISOString(),
            }
          : null,
        takeOver: mayTakeOver && request ? { signupId: request.id, updatedAt: request.updatedAt.toISOString() } : null,
        updatedAt: slot.updatedAt.toISOString(),
      }
    }),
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
  const target = slot ? { id: slot.occurrenceId, groupId: slot.groupId, sectionId: slot.sectionId } : null
  if (!slot || !target || !isSectionCoordinator(grants, scope, target)) {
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
