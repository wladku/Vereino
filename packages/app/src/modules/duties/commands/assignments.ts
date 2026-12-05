// The assignment commands of `duties` (volunteer duty spec REQ-VD14, VD-D10, Q-VD11, *Security*; phase 4, #1129): the
// staff who manage a slot (the session's staff; for a slot on a club event as a whole its coordinator) assign an eligible
// person, who must accept — the assignment is a `proposed` sign-up that holds the place under the slot's row lock with
// the same rules as a sign-up (one per person and slot, no overlap, never above the capacity) and waits until
// `min(slot start, max(cut-off, assigned + 12 h))`. Staff never create a confirmed sign-up for someone else. The person
// accepts (`confirmed`) or declines (`declined`, the place freed); the 15-minute tick ends an unanswered one as
// `expired` (`duties.expire_assignments`). The assigner hears of each answer. Not undoable: they notify other people.
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { dutiesErrors } from '../api/errors'
import { DutySignup, type DutySlot } from '../data/entities'
import { adjustTaken } from '../data/queries'
import { assignSchema, versionedSchema } from '../data/validators'
import { accessOf } from '../lib/eligibility'
import { assignmentExpired, assignmentExpiresAt, slotOpen, transition } from '../lib/rules'
import { endSignup, slotRef } from '../services/reconcile'
import {
  SELF_ROLE,
  SIGNUP_RESOURCE_KIND,
  afterCommit,
  assertNoOverlap,
  authorizeWrite,
  dutiesLog,
  inWriteTransaction,
  lockedSignupWithSlot,
  lockedSlot,
  notify,
  prepareWrite,
  signupSnapshot,
  slotTargetStatus,
  targetOfSlot,
  type DutiesCommandResult,
  type WriteContext,
} from './shared'

function assignmentResult(
  write: WriteContext,
  signup: DutySignup,
  before: Record<string, unknown> | null,
  actingRole: DutiesCommandResult['actingRole'],
  dispatchIds: string[],
  eventId: 'duties.signup.assigned' | 'duties.signup.accepted' | 'duties.signup.declined',
): DutiesCommandResult {
  return {
    kind: 'signup',
    id: signup.id,
    status: signup.status,
    updatedAt: signup.updatedAt.toISOString(),
    scope: write.scope,
    actingRole,
    before,
    after: { ...signupSnapshot(signup), expiresAt: signup.expiresAt ? signup.expiresAt.toISOString() : null },
    dispatchIds,
    expiresAt: signup.expiresAt ? signup.expiresAt.toISOString() : null,
    events: [{ id: eventId, payload: { id: signup.id, slotId: signup.slotId, status: signup.status } }],
  }
}

const assignCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.signups.assign',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.signups.assign', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed } = await authorizeWrite(ctx, em, rawInput, write, {
        input: assignSchema,
        resourceKind: SIGNUP_RESOURCE_KIND,
      })
      // The slot's row lock serializes the assignments with the sign-ups of the slot (never above the capacity).
      const slot = await lockedSlot(em, write.scope, parsed.id)
      if (!slot) return dutiesErrors.throw('duties_slot_not_found')
      const target = await targetOfSlot(ctx, write, slot, em, 'duties_slot_not_found')
      // Only the staff who manage the slot assign; anyone else reads it as unknown.
      if (!target.manage) return dutiesErrors.throw('duties_slot_not_found')
      // Only an eligible adult: a person outside the audience, a minor or another club's id reads as unknown.
      if (accessOf(await target.audience(slot.audience), parsed.personId) !== 'eligible') {
        return dutiesErrors.throw('duties_candidate_not_found')
      }
      if (!slotOpen(slot, target.status, write.now)) return dutiesErrors.throw('duties_slot_closed')
      const existing = await em.findOne(
        DutySignup,
        { ...write.scope, slotId: slot.id, personId: parsed.personId, active: true, deletedAt: null },
        { fields: ['id'] },
      )
      if (existing) return dutiesErrors.throw('duties_already_signed_up')
      if (slot.taken >= slot.capacity) return dutiesErrors.throw('duties_slot_full')
      await assertNoOverlap(em, write, parsed.personId, slot)
      const signup = em.create(DutySignup, {
        ...write.scope,
        slotId: slot.id,
        personId: parsed.personId,
        sectionId: slot.sectionId,
        slotStartsAt: slot.startsAt,
        slotEndsAt: slot.endsAt,
        status: 'proposed',
        active: true,
        assignedByPersonId: write.personId,
        expiresAt: assignmentExpiresAt({
          startsAt: slot.startsAt,
          cutoffHours: write.on.cutoffHours,
          assignedAt: write.now,
        }),
        decidedAt: write.now,
        decidedByPersonId: write.personId,
      })
      em.persist(signup)
      await em.flush()
      await adjustTaken(em, write.scope, slot.id, 1)
      const dispatchIds = await notify(ctx, em, write, target.actingRole, [
        {
          kind: 'assigned',
          recipients: [parsed.personId],
          sourceId: signup.id,
          version: write.now,
          slot: slotRef(slot),
        },
      ])
      return assignmentResult(write, signup, null, target.actingRole, dispatchIds, 'duties.signup.assigned')
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.signups.assign', 'Assign a duty'),
}

/** The assigned person answers their own assignment: accept (`confirmed`) or decline (`declined`, the place freed). */
function answerCommand(action: 'accept' | 'decline'): CommandHandler<Record<string, unknown>, DutiesCommandResult> {
  const id = action === 'accept' ? 'duties.signups.accept' : 'duties.signups.decline'
  return {
    id,
    isUndoable: false,
    async execute(rawInput, ctx) {
      const result = await inWriteTransaction(ctx, id, async (em) => {
        const write = await prepareWrite(ctx, em)
        let slot: DutySlot | null = null
        const { entity } = await authorizeWrite<typeof versionedSchema, DutySignup>(ctx, em, rawInput, write, {
          input: versionedSchema,
          resourceKind: SIGNUP_RESOURCE_KIND,
          // Only the person's own assignment; another person's reads as unknown.
          loadTarget: async (input, txEm) => {
            const found = await lockedSignupWithSlot(txEm, write.scope, input.id)
            if (!found || !write.personId || found.signup.personId !== write.personId) return null
            slot = found.slot
            return found.signup
          },
          expectedUpdatedAt: (input) => input.updatedAt,
        })
        const signup = entity as DutySignup
        const locked = slot as unknown as DutySlot
        const next = transition(signup.status, action)
        if (!next) return dutiesErrors.throw('duties_invalid_transition')
        if (assignmentExpired({ expiresAt: signup.expiresAt ?? null, slotStartsAt: locked.startsAt }, write.now)) {
          return dutiesErrors.throw('duties_assignment_expired')
        }
        const status = await slotTargetStatus(ctx, write.scope, locked, em)
        if (!slotOpen(locked, status, write.now)) return dutiesErrors.throw('duties_slot_closed')
        const before = signupSnapshot(signup)
        if (action === 'accept') {
          signup.status = next
          signup.decidedAt = write.now
          signup.decidedByPersonId = write.personId
          signup.updatedAt = write.now
          await em.flush()
        } else {
          endSignup(signup, next, write.now, write.personId)
          await em.flush()
          await adjustTaken(em, write.scope, locked.id, -1)
        }
        const dispatchIds = signup.assignedByPersonId
          ? await notify(ctx, em, write, SELF_ROLE, [
              {
                kind: action === 'accept' ? 'accepted' : 'declined',
                recipients: [signup.assignedByPersonId],
                sourceId: signup.id,
                version: write.now,
                slot: slotRef(locked),
              },
            ])
          : []
        return assignmentResult(
          write,
          signup,
          before,
          SELF_ROLE,
          dispatchIds,
          action === 'accept' ? 'duties.signup.accepted' : 'duties.signup.declined',
        )
      })
      await afterCommit(ctx, result)
      return result
    },
    buildLog: ({ result }) =>
      dutiesLog(
        result,
        `duties.audit.signups.${action}`,
        action === 'accept' ? 'Accept a duty assignment' : 'Decline a duty assignment',
      ),
  }
}

registerCommand(assignCommand)
registerCommand(answerCommand('accept'))
registerCommand(answerCommand('decline'))
