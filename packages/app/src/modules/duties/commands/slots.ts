// The slot commands of `duties` (volunteer duty spec REQ-VD02, *Transitions*; #1126): the session's staff — its coach
// or assistant, a coordinator of its section or the club administrator — put duty slots on a planned session, edit
// them while they are open (the number of people never below the sign-ups, an audience never narrowed past a
// volunteer, a new window lifts the cut-off as a move and tells the volunteers) and cancel them (every active sign-up
// `cancelled`, the volunteers told). Not undoable: they notify other families.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { dutiesErrors } from '../api/errors'
import { DutySlot } from '../data/entities'
import { refreshSignupWindows } from '../data/queries'
import { createSlotSchema, updateSlotSchema, versionedSchema } from '../data/validators'
import { accessOf } from '../lib/eligibility'
import { blankToNull, capacityBelowTaken, defaultWindow, slotOpen, windowProblem } from '../lib/rules'
import { endSlots, tellVolunteers, activeSignupsOf } from '../services/reconcile'
import { isSessionStaff, type SessionContext } from '../services/session'
import {
  SLOT_RESOURCE_KIND,
  afterCommit,
  authorizeWrite,
  dutiesLog,
  inWriteTransaction,
  lockedSlot,
  notify,
  prepareWrite,
  sessionFor,
  slotSnapshot,
  staffRole,
  type DutiesCommandResult,
  type WriteContext,
} from './shared'

function sessionWindow(context: SessionContext) {
  return { startAt: new Date(context.session.startAt), endAt: new Date(context.session.endAt) }
}

/** 404 unless the caller is staff of the session (vocabulary *Staff of the session*). */
async function assertStaff(
  write: WriteContext,
  context: SessionContext,
  code: 'duties_session_not_found' | 'duties_slot_not_found',
): Promise<void> {
  if (!isSessionStaff(write.grants, write.scope, context, write.personId)) return dutiesErrors.throw(code)
}

/** A slot the caller may manage, row-locked; another club's or an unknown one reads as missing. */
function slotLoader(write: WriteContext) {
  return (input: { id: string }, em: EntityManager) => lockedSlot(em, write.scope, input.id)
}

const createSlotCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.slots.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.slots.create', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed } = await authorizeWrite(ctx, em, rawInput, write, {
        input: createSlotSchema,
        resourceKind: SLOT_RESOURCE_KIND,
      })
      const context = await sessionFor(ctx, write, parsed.occurrenceId, em, 'duties_session_not_found')
      await assertStaff(write, context, 'duties_session_not_found')
      const session = sessionWindow(context)
      const fallback = defaultWindow(session)
      const window = {
        startsAt: parsed.startsAt ? new Date(parsed.startsAt) : fallback.startsAt,
        endsAt: parsed.endsAt ? new Date(parsed.endsAt) : fallback.endsAt,
      }
      if (windowProblem(window, session)) return dutiesErrors.throw('duties_window_invalid')
      if (!slotOpen({ status: 'open', startsAt: window.startsAt }, context.session.status, write.now)) {
        return dutiesErrors.throw('duties_slot_closed')
      }
      const slot = em.create(DutySlot, {
        ...write.scope,
        occurrenceId: context.session.id,
        activityId: context.session.activityId,
        groupId: context.session.groupId,
        sectionId: context.session.sectionId,
        audience: parsed.audience,
        name: parsed.name,
        notes: blankToNull(parsed.notes),
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        sessionStartAt: session.startAt,
        sessionEndAt: session.endAt,
        capacity: parsed.capacity,
        createdByPersonId: write.personId,
      })
      em.persist(slot)
      await em.flush()
      return {
        kind: 'slot' as const,
        id: slot.id,
        status: slot.status,
        updatedAt: slot.updatedAt.toISOString(),
        scope: write.scope,
        actingRole: staffRole(write, context.session),
        before: null,
        after: slotSnapshot(slot),
        dispatchIds: [],
        events: [{ id: 'duties.slot.created' as const, payload: { id: slot.id, occurrenceId: slot.occurrenceId } }],
      }
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.slots.create', 'Add a duty slot'),
}

const updateSlotCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.slots.update',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.slots.update', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed, entity } = await authorizeWrite<typeof updateSlotSchema, DutySlot>(ctx, em, rawInput, write, {
        input: updateSlotSchema,
        resourceKind: SLOT_RESOURCE_KIND,
        loadTarget: slotLoader(write),
        expectedUpdatedAt: (input) => input.updatedAt,
      })
      const slot = entity as DutySlot
      const context = await sessionFor(ctx, write, slot.occurrenceId, em, 'duties_slot_not_found')
      await assertStaff(write, context, 'duties_slot_not_found')
      if (!slotOpen(slot, context.session.status, write.now)) return dutiesErrors.throw('duties_slot_closed')
      const before = slotSnapshot(slot)
      if (parsed.capacity !== undefined) {
        if (capacityBelowTaken(parsed.capacity, slot.taken)) return dutiesErrors.throw('duties_capacity_below_taken')
        slot.capacity = parsed.capacity
      }
      if (parsed.audience !== undefined && parsed.audience !== slot.audience) {
        // Narrowing the audience never takes a place from a volunteer who would lose eligibility.
        const circle = await context.audience(parsed.audience)
        const signups = await activeSignupsOf(em, write.scope, [slot.id])
        if (signups.some((row) => accessOf(circle, row.personId) !== 'eligible')) {
          return dutiesErrors.throw('duties_audience_excludes_volunteer')
        }
        slot.audience = parsed.audience
      }
      const window = {
        startsAt: parsed.startsAt ? new Date(parsed.startsAt) : slot.startsAt,
        endsAt: parsed.endsAt ? new Date(parsed.endsAt) : slot.endsAt,
      }
      const windowChanged =
        window.startsAt.getTime() !== slot.startsAt.getTime() || window.endsAt.getTime() !== slot.endsAt.getTime()
      let notices: Awaited<ReturnType<typeof tellVolunteers>> = []
      if (windowChanged) {
        if (windowProblem(window, sessionWindow(context))) return dutiesErrors.throw('duties_window_invalid')
        if (window.startsAt.getTime() <= write.now.getTime()) return dutiesErrors.throw('duties_slot_closed')
        slot.startsAt = window.startsAt
        slot.endsAt = window.endsAt
        // A new window is a move for the volunteers: the cut-off is lifted until the new start.
        slot.movedAt = write.now
        await refreshSignupWindows(em, write.scope, slot.id, window)
        notices = await tellVolunteers(em, write.scope, slot, 'moved', write.now)
      }
      if (parsed.name !== undefined) slot.name = parsed.name
      if (parsed.notes !== undefined) slot.notes = blankToNull(parsed.notes)
      slot.updatedAt = write.now
      await em.flush()
      const actingRole = staffRole(write, context.session)
      const dispatchIds = await notify(ctx, em, write, actingRole, notices)
      return {
        kind: 'slot' as const,
        id: slot.id,
        status: slot.status,
        updatedAt: slot.updatedAt.toISOString(),
        scope: write.scope,
        actingRole,
        before,
        after: slotSnapshot(slot),
        dispatchIds,
        events: [{ id: 'duties.slot.updated' as const, payload: { id: slot.id, occurrenceId: slot.occurrenceId } }],
      }
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.slots.update', 'Edit a duty slot'),
}

const cancelSlotCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.slots.cancel',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.slots.cancel', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { entity } = await authorizeWrite<typeof versionedSchema, DutySlot>(ctx, em, rawInput, write, {
        input: versionedSchema,
        resourceKind: SLOT_RESOURCE_KIND,
        loadTarget: slotLoader(write),
        expectedUpdatedAt: (input) => input.updatedAt,
      })
      const slot = entity as DutySlot
      const context = await sessionFor(ctx, write, slot.occurrenceId, em, 'duties_slot_not_found')
      await assertStaff(write, context, 'duties_slot_not_found')
      if (slot.status !== 'open') return dutiesErrors.throw('duties_invalid_transition')
      if (!slotOpen(slot, context.session.status, write.now)) return dutiesErrors.throw('duties_slot_closed')
      const before = slotSnapshot(slot)
      const ended = await endSlots(em, write.scope, [slot], 'cancelled', 'cancelled', write.now, write.personId)
      await em.flush()
      const actingRole = staffRole(write, context.session)
      const dispatchIds = await notify(ctx, em, write, actingRole, ended.notices)
      return {
        kind: 'slot' as const,
        id: slot.id,
        status: slot.status,
        updatedAt: slot.updatedAt.toISOString(),
        scope: write.scope,
        actingRole,
        before,
        after: slotSnapshot(slot),
        dispatchIds,
        events: [{ id: 'duties.slot.cancelled' as const, payload: { id: slot.id, occurrenceId: slot.occurrenceId } }],
      }
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.slots.cancel', 'Cancel a duty slot'),
}

registerCommand(createSlotCommand)
registerCommand(updateSlotCommand)
registerCommand(cancelSlotCommand)
