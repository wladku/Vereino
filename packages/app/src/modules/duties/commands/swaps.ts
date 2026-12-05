// The phase 3 commands of `duties` (volunteer duty spec REQ-VD11, REQ-VD13, VD-D09, *Proposed Solution* 5 and 9; #1128):
// after the cut-off a volunteer asks for a swap instead of withdrawing — the sign-up becomes `swap_requested`, still
// holds the place (Q-VD09: the volunteer stays responsible until someone takes over or the coordinator releases them),
// and the circle and the section's coordinators are told; any eligible person not on the slot takes it over in one
// step under the slot's row lock (a new `confirmed` sign-up, the request ends as `swapped`); and the session's staff
// send "Poproś o pomoc" to the eligible people not on a slot with free places, at most once per slot every 6 hours.
// A slot on a club event as a whole (phase 5, #1130) works the same through its target: the people of every part's
// group are its circle, and its coordinator asks for help. Not undoable: they notify other families.
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { dutiesErrors } from '../api/errors'
import { DutySignup, type DutySlot } from '../data/entities'
import { markHelpRequested } from '../data/queries'
import { signUpSchema, versionedSchema } from '../data/validators'
import { accessOf, type SlotAccess } from '../lib/eligibility'
import { afterCutoff, helpTooSoon, nextHelpRequestAt, slotOpen, transition } from '../lib/rules'
import { slotCircle, slotCoordinators, slotDay } from '../services/circle'
import { endSignup, slotRef } from '../services/reconcile'
import {
  SELF_ROLE,
  SIGNUP_RESOURCE_KIND,
  SLOT_RESOURCE_KIND,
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
  slotSnapshot,
  targetOfSlot,
  type DutiesCommandResult,
  type SlotTarget,
} from './shared'

const requestSwapCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.signups.request_swap',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.signups.request_swap', async (em) => {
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
      const next = transition(signup.status, 'request_swap')
      if (!next) return dutiesErrors.throw('duties_invalid_transition')
      const target = await targetOfSlot(ctx, write, locked, em, 'duties_signup_not_found')
      if (!slotOpen(locked, target.status, write.now)) return dutiesErrors.throw('duties_slot_closed')
      const late = afterCutoff({
        startsAt: locked.startsAt,
        cutoffHours: write.on.cutoffHours,
        movedAt: locked.movedAt ?? null,
        signedUpAt: signup.createdAt,
        now: write.now,
      })
      // Before the cut-off the volunteer simply withdraws.
      if (!late) return dutiesErrors.throw('duties_before_cutoff')
      const before = signupSnapshot(signup)
      signup.status = next
      signup.decidedAt = write.now
      signup.decidedByPersonId = write.personId
      signup.updatedAt = write.now
      await em.flush()
      const circle = await slotCircle(em, write.scope, target, locked)
      const day = slotDay(target.session, locked, write.on.timeZone)
      const coordinators = await slotCoordinators(ctx.container, write.scope, day, locked, em)
      const dispatchIds = await notify(ctx, em, write, SELF_ROLE, [
        {
          kind: 'swap_requested',
          recipients: [...circle, ...coordinators],
          sourceId: signup.id,
          version: write.now,
          slot: slotRef(locked),
        },
      ])
      return {
        kind: 'signup',
        id: signup.id,
        status: signup.status,
        updatedAt: signup.updatedAt.toISOString(),
        scope: write.scope,
        actingRole: SELF_ROLE,
        before,
        after: signupSnapshot(signup),
        dispatchIds,
        events: [
          {
            id: 'duties.signup.swap_requested',
            payload: { id: signup.id, slotId: signup.slotId, status: signup.status },
          },
        ],
      } satisfies DutiesCommandResult
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.signups.request_swap', 'Ask for a duty swap'),
}

const takeOverCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.signups.take_over',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.signups.take_over', async (em) => {
      const write = await prepareWrite(ctx, em)
      type Eligible = { slot: DutySlot; target: SlotTarget; access: SlotAccess }
      let loaded: Eligible | null = null
      const { entity } = await authorizeWrite<typeof versionedSchema, DutySignup>(ctx, em, rawInput, write, {
        input: versionedSchema,
        resourceKind: SIGNUP_RESOURCE_KIND,
        // The slot's row lock (taken first) serializes the take-overs: the second one finds the request `swapped`.
        // Eligibility here, before the version check, so a person outside the slot's audience reads the request as
        // unknown (404) whatever version they send, never 409 (#1174).
        loadTarget: async (input, txEm) => {
          const found = await lockedSignupWithSlot(txEm, write.scope, input.id)
          if (!found || !write.personId) return null
          const target = await targetOfSlot(ctx, write, found.slot, txEm, 'duties_signup_not_found')
          const access = accessOf(await target.audience(found.slot.audience), write.personId)
          if (access === 'none') return null
          loaded = { slot: found.slot, target, access }
          return found.signup
        },
        expectedUpdatedAt: (input) => input.updatedAt,
      })
      const original = entity as DutySignup
      const { slot: locked, target, access } = loaded as unknown as Eligible
      const personId = write.personId as string
      if (access === 'minor') return dutiesErrors.throw('duties_minor_read_only')
      const next = transition(original.status, 'swap')
      if (!next) return dutiesErrors.throw('duties_invalid_transition')
      if (!slotOpen(locked, target.status, write.now)) return dutiesErrors.throw('duties_slot_closed')
      const existing = await em.findOne(
        DutySignup,
        { ...write.scope, slotId: locked.id, personId, active: true, deletedAt: null },
        { fields: ['id'] },
      )
      if (existing) return dutiesErrors.throw('duties_already_signed_up')
      await assertNoOverlap(em, write, personId, locked)
      const before = signupSnapshot(original)
      // One place out, one in: `taken` stays as it is.
      endSignup(original, next, write.now, personId)
      const replacement = em.create(DutySignup, {
        ...write.scope,
        slotId: locked.id,
        personId,
        sectionId: locked.sectionId,
        slotStartsAt: locked.startsAt,
        slotEndsAt: locked.endsAt,
        status: 'confirmed',
        active: true,
        decidedAt: write.now,
        decidedByPersonId: personId,
      })
      em.persist(replacement)
      // The id comes from the database (`gen_random_uuid()`): link the request to its replacement after the insert.
      await em.flush()
      original.replacedBySignupId = replacement.id
      await em.flush()
      const day = slotDay(target.session, locked, write.on.timeZone)
      const coordinators = await slotCoordinators(ctx.container, write.scope, day, locked, em)
      const dispatchIds = await notify(ctx, em, write, SELF_ROLE, [
        {
          kind: 'swapped',
          recipients: [original.personId, ...coordinators],
          sourceId: original.id,
          version: write.now,
          slot: slotRef(locked),
        },
      ])
      return {
        kind: 'signup',
        id: replacement.id,
        status: replacement.status,
        updatedAt: replacement.updatedAt.toISOString(),
        scope: write.scope,
        actingRole: SELF_ROLE,
        before,
        after: { original: signupSnapshot(original), replacement: signupSnapshot(replacement) },
        dispatchIds,
        events: [
          {
            id: 'duties.signup.swapped',
            payload: {
              id: original.id,
              slotId: original.slotId,
              status: original.status,
              replacedBySignupId: replacement.id,
            },
          },
          {
            id: 'duties.signup.created',
            payload: { id: replacement.id, slotId: replacement.slotId, status: replacement.status },
          },
        ],
      } satisfies DutiesCommandResult
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.signups.take_over', 'Take over a duty'),
}

const requestHelpCommand: CommandHandler<Record<string, unknown>, DutiesCommandResult> = {
  id: 'duties.slots.request_help',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'duties.slots.request_help', async (em) => {
      const write = await prepareWrite(ctx, em)
      const { parsed } = await authorizeWrite(ctx, em, rawInput, write, {
        input: signUpSchema,
        resourceKind: SLOT_RESOURCE_KIND,
      })
      // The row lock serializes two staff members pressing the button at once: the second one sees the first request.
      const slot = await lockedSlot(em, write.scope, parsed.id)
      if (!slot) return dutiesErrors.throw('duties_slot_not_found')
      // Staff of the session, or for a slot on a club event as a whole its coordinator (who manage its slots).
      const target = await targetOfSlot(ctx, write, slot, em, 'duties_slot_not_found')
      if (!target.manage) return dutiesErrors.throw('duties_slot_not_found')
      if (!slotOpen(slot, target.status, write.now)) return dutiesErrors.throw('duties_slot_closed')
      if (slot.taken >= slot.capacity) return dutiesErrors.throw('duties_slot_full')
      const last = slot.lastHelpRequestAt ?? null
      if (helpTooSoon(last, write.now)) {
        const nextAt = nextHelpRequestAt(last) as Date
        return dutiesErrors.throw('duties_help_too_soon', { nextAt: nextAt.toISOString() })
      }
      const before = slotSnapshot(slot)
      await markHelpRequested(em, write.scope, slot.id, write.now)
      const recipients = await slotCircle(em, write.scope, target, slot)
      const actingRole = target.actingRole
      const dispatchIds = await notify(ctx, em, write, actingRole, [
        { kind: 'help_requested', recipients, sourceId: slot.id, version: write.now, slot: slotRef(slot) },
      ])
      return {
        kind: 'slot',
        id: slot.id,
        status: slot.status,
        updatedAt: slot.updatedAt.toISOString(),
        scope: write.scope,
        actingRole,
        before,
        after: { ...slotSnapshot(slot), lastHelpRequestAt: write.now.toISOString(), recipients: recipients.length },
        dispatchIds,
        recipientCount: recipients.length,
        nextHelpRequestAt: nextHelpRequestAt(write.now)?.toISOString() ?? null,
        events: [
          {
            id: 'duties.slot.help_requested',
            payload: {
              id: slot.id,
              occurrenceId: slot.occurrenceId ?? null,
              clubEventId: slot.clubEventId ?? null,
              recipients: recipients.length,
            },
          },
        ],
      } satisfies DutiesCommandResult
    })
    await afterCommit(ctx, result)
    return result
  },
  buildLog: ({ result }) => dutiesLog(result, 'duties.audit.slots.request_help', 'Ask for help with a duty'),
}

registerCommand(requestSwapCommand)
registerCommand(takeOverCommand)
registerCommand(requestHelpCommand)
