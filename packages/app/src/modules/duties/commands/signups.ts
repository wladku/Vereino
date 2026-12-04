// The sign-up commands of `duties` (volunteer duty spec REQ-VD04, REQ-VD05, *Proposed Solution* 4–5; #1126): an
// eligible person signs up for themselves with one tap (under the slot's row lock: one active sign-up per person and
// slot, no overlapping duties, never above the capacity), withdraws freely until the cut-off (409 `duties_after_cutoff`
// after it in phase 1; a move lifts it), and the section's coordinator releases a volunteer, who is told. Not
// undoable: they change what other families see.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { dutiesErrors } from '../api/errors'
import { DutySignup, type DutySlot } from '../data/entities'
import { adjustTaken } from '../data/queries'
import { signUpSchema, versionedSchema } from '../data/validators'
import { accessOf } from '../lib/eligibility'
import { afterCutoff, slotOpen, transition } from '../lib/rules'
import { endSignup, slotRef } from '../services/reconcile'
import { isSectionCoordinator } from '../services/session'
import {
  SELF_ROLE,
  SIGNUP_RESOURCE_KIND,
  afterCommit,
  authorizeWrite,
  dutiesLog,
  inWriteTransaction,
  lockedSignupWithSlot,
  lockedSlot,
  notify,
  prepareWrite,
  sessionFor,
  sessionStatusOf,
  signupSnapshot,
  staffRole,
  type DutiesCommandResult,
  type WriteContext,
} from './shared'

/** 409 `duties_overlap` when the person holds an active sign-up whose window overlaps the slot's. */
async function assertNoOverlap(em: EntityManager, write: WriteContext, personId: string, slot: DutySlot) {
  const clash = await em.findOne(
    DutySignup,
    {
      ...write.scope,
      personId,
      active: true,
      deletedAt: null,
      slotId: { $ne: slot.id },
      slotStartsAt: { $lt: slot.endsAt },
      slotEndsAt: { $gt: slot.startsAt },
    },
    { fields: ['id'] },
  )
  if (clash) return dutiesErrors.throw('duties_overlap')
}

function signupResult(
  write: WriteContext,
  signup: DutySignup,
  before: Record<string, unknown> | null,
  actingRole: DutiesCommandResult['actingRole'],
  dispatchIds: string[],
  eventId: 'duties.signup.created' | 'duties.signup.withdrawn' | 'duties.signup.released',
): DutiesCommandResult {
  return {
    kind: 'signup',
    id: signup.id,
    status: signup.status,
    updatedAt: signup.updatedAt.toISOString(),
    scope: write.scope,
    actingRole,
    before,
    after: signupSnapshot(signup),
    dispatchIds,
    events: [{ id: eventId, payload: { id: signup.id, slotId: signup.slotId, status: signup.status } }],
  }
}

const signUpCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.signups.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.signups.create', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed } = await authorizeWrite(ctx, em, rawInput, write, {
        input: signUpSchema,
        resourceKind: SIGNUP_RESOURCE_KIND,
      })
      const personId = write.personId
      if (!personId) return dutiesErrors.throw('duties_slot_not_found')
      // The slot's row lock serializes every sign-up of the slot (REQ-VD04: never above the capacity).
      const slot = await lockedSlot(em, write.scope, parsed.id)
      if (!slot) return dutiesErrors.throw('duties_slot_not_found')
      const context = await sessionFor(ctx, write, slot.occurrenceId, em, 'duties_slot_not_found')
      const access = accessOf(await context.audience(slot.audience), personId)
      if (access === 'none') return dutiesErrors.throw('duties_slot_not_found')
      if (access === 'minor') return dutiesErrors.throw('duties_minor_read_only')
      if (!slotOpen(slot, context.session.status, write.now)) return dutiesErrors.throw('duties_slot_closed')
      const existing = await em.findOne(
        DutySignup,
        { ...write.scope, slotId: slot.id, personId, active: true, deletedAt: null },
        { fields: ['id'] },
      )
      if (existing) return dutiesErrors.throw('duties_already_signed_up')
      if (slot.taken >= slot.capacity) return dutiesErrors.throw('duties_slot_full')
      await assertNoOverlap(em, write, personId, slot)
      const signup = em.create(DutySignup, {
        ...write.scope,
        slotId: slot.id,
        personId,
        sectionId: slot.sectionId,
        slotStartsAt: slot.startsAt,
        slotEndsAt: slot.endsAt,
        status: 'confirmed',
        active: true,
        decidedAt: write.now,
        decidedByPersonId: personId,
      })
      em.persist(signup)
      await em.flush()
      await adjustTaken(em, write.scope, slot.id, 1)
      return signupResult(write, signup, null, SELF_ROLE, [], 'duties.signup.created')
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.signups.create', 'Sign up for a duty'),
}

const withdrawCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.signups.withdraw',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.signups.withdraw', async (em) => {
      const write = await prepareWrite(ctx, em)
      let slot: DutySlot | null = null
      const { entity } = await authorizeWrite<typeof versionedSchema, DutySignup>(ctx, em, rawInput, write, {
        input: versionedSchema,
        resourceKind: SIGNUP_RESOURCE_KIND,
        // Only the volunteer's own sign-up; another person's reads as unknown.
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
      const next = transition(signup.status, 'withdraw')
      if (!next) return dutiesErrors.throw('duties_invalid_transition')
      const sessionStatus = await sessionStatusOf(ctx, write.scope, locked.occurrenceId, em)
      if (!slotOpen(locked, sessionStatus, write.now)) return dutiesErrors.throw('duties_slot_closed')
      const late = afterCutoff({
        startsAt: locked.startsAt,
        cutoffHours: write.on.cutoffHours,
        movedAt: locked.movedAt ?? null,
        signedUpAt: signup.createdAt,
        now: write.now,
      })
      if (late) return dutiesErrors.throw('duties_after_cutoff')
      const before = signupSnapshot(signup)
      endSignup(signup, next, write.now, write.personId)
      await em.flush()
      await adjustTaken(em, write.scope, locked.id, -1)
      return signupResult(write, signup, before, SELF_ROLE, [], 'duties.signup.withdrawn')
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.signups.withdraw', 'Withdraw from a duty'),
}

const releaseCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.signups.release',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.signups.release', async (em) => {
      const write = await prepareWrite(ctx, em)
      let slot: DutySlot | null = null
      const { entity } = await authorizeWrite<typeof versionedSchema, DutySignup>(ctx, em, rawInput, write, {
        input: versionedSchema,
        resourceKind: SIGNUP_RESOURCE_KIND,
        // Only a coordinator of the slot's section (or the club administrator) releases; others read it as unknown.
        loadTarget: async (input, txEm) => {
          const found = await lockedSignupWithSlot(txEm, write.scope, input.id)
          if (!found) return null
          const target = { id: found.slot.occurrenceId, groupId: found.slot.groupId, sectionId: found.slot.sectionId }
          if (!isSectionCoordinator(write.grants, write.scope, target)) return null
          slot = found.slot
          return found.signup
        },
        expectedUpdatedAt: (input) => input.updatedAt,
      })
      const signup = entity as DutySignup
      const locked = slot as unknown as DutySlot
      const next = transition(signup.status, 'release')
      if (!next) return dutiesErrors.throw('duties_invalid_transition')
      const context = await sessionFor(ctx, write, locked.occurrenceId, em, 'duties_signup_not_found')
      if (!slotOpen(locked, context.session.status, write.now)) return dutiesErrors.throw('duties_slot_closed')
      const before = signupSnapshot(signup)
      endSignup(signup, next, write.now, write.personId)
      await em.flush()
      await adjustTaken(em, write.scope, locked.id, -1)
      const actingRole = staffRole(write, context.session)
      const dispatchIds = await notify(ctx, em, write, actingRole, [
        {
          kind: 'released',
          recipients: [signup.personId],
          sourceId: signup.id,
          version: write.now,
          slot: slotRef(locked),
        },
      ])
      return signupResult(write, signup, before, actingRole, dispatchIds, 'duties.signup.released')
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.signups.release', 'Release a duty volunteer'),
}

registerCommand(signUpCommand)
registerCommand(withdrawCommand)
registerCommand(releaseCommand)
