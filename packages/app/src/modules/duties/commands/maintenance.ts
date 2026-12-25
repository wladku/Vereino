// The `duties` commands outside a member's or a coach's sheet (volunteer duty spec REQ-VD01, REQ-VD06, REQ-VD07,
// REQ-VD08, REQ-VD12, REQ-VD13, REQ-VD14; #1126, #1128, #1129): the contacts reveal's audit entry, and the system reactions a job or a subscriber runs with the
// club's trusted scope — duties switched off, a session cancelled, moved or with a new place, a series edited or
// deleted, a club event changed or cancelled (phase 5, REQ-VD16, #1130), and the daily purge. Each is idempotent: it reads the current state and changes only what is still open.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { z } from 'zod'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { authorizeScoped } from '@/modules/foundation'
import { DutySignup, DutySlot } from '../data/entities'
import { emitDutiesEvent, type DutiesEventId } from '../events'
import {
  activityEventSchema,
  clubEventEventSchema,
  contactsRevealSchema,
  jobSchema,
  sessionEventSchema,
} from '../data/validators'
import { dutiesInstanceEnabled, retentionCutoff } from '../lib/rules'
import type { DutiesScope } from '../services/directory'
import { enqueueNotices, publishNotices, type DutyNotice } from '../services/notify'
import {
  closeWhileDisabled,
  endSlots,
  lockedOpenSlots,
  reconcileWithEvents,
  reconcileWithSessions,
  reportIneligibleVolunteers,
  tellVolunteers,
} from '../services/reconcile'
import { expireAssignments } from '../services/assignments'
import { dueTickNotices } from '../services/reminders'
import { dutiesScope, inWriteTransaction } from './shared'

// --- The contacts reveal's audit entry (REQ-VD06): ids only, written by the read route before the read ---

type RevealResult = { scope: DutiesScope; slotId: string; personIds: string[]; actingRole: ActingRole }

const contactsRevealedCommand: CommandHandler<Record<string, unknown>, RevealResult> = {
  id: 'duties.audit.contacts_revealed',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const scope = await dutiesScope(ctx)
    const parsed = contactsRevealSchema.parse(rawInput)
    return { scope, slotId: parsed.slotId, personIds: [...parsed.personIds].sort(), actingRole: parsed.actingRole }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('duties.audit.contacts_revealed', "See the phones of a duty's volunteers"),
      resourceKind: 'duties.contacts_reveal',
      resourceId: result.slotId,
      tenantId: result.scope.tenantId,
      organizationId: result.scope.organizationId,
      snapshotAfter: { slotId: result.slotId, personIds: result.personIds },
      context: { actingRole: result.actingRole },
    }
  },
}

// --- System reactions (club job, subscribers) ---

async function authorizeJob<TSchema extends z.ZodType>(
  input: TSchema,
  rawInput: unknown,
  ctx: CommandRuntimeContext,
  em: EntityManager,
): Promise<{ scope: DutiesScope; parsed: z.output<TSchema> }> {
  const authorized = await authorizeScoped(
    {
      input,
      resourceKind: 'duties.organization',
      allowedKinds: ['system_job'],
      resolveTarget: (_parsed, _entity, trusted) => ({ id: trusted.organizationId, ...trusted }),
      lock: 'none',
      scopeSource: { job: true },
    },
    rawInput,
    ctx,
    em,
  )
  return {
    scope: { tenantId: authorized.tenantId, organizationId: authorized.organizationId },
    parsed: authorized.parsed,
  }
}

export type SystemResult = {
  scope: DutiesScope
  label: string
  counts: Record<string, number>
  dispatchIds: string[]
}

type SystemEvent = { id: DutiesEventId; payload: Record<string, unknown> }

type SystemRun = { counts: Record<string, number>; notices: DutyNotice[]; events?: SystemEvent[] }

/**
 * Without the instance switch (#1263) duties are inactive: a reaction changes nothing and tells nobody (its counts say
 * `inactive: 1`), unless it declares `runsWithoutSwitch` (the daily purge, whose retention step always runs). What it
 * skipped is caught up once the switch is set: the daily job reconciles open slots with their sessions and events, and
 * the tick ends overdue assignments.
 */
const INACTIVE_RUN: SystemRun = { counts: { inactive: 1 }, notices: [] }

function systemCommand<TSchema extends z.ZodType>(spec: {
  id: string
  input: TSchema
  labelKey: string
  fallback: string
  runsWithoutSwitch?: boolean
  run: (args: {
    ctx: CommandRuntimeContext
    em: EntityManager
    scope: DutiesScope
    parsed: z.output<TSchema>
    now: Date
  }) => Promise<SystemRun>
}): CommandHandler<Record<string, unknown>, SystemResult> {
  return {
    id: spec.id,
    isUndoable: false,
    async execute(rawInput, ctx) {
      const result = await inWriteTransaction<SystemResult & { events: SystemEvent[] }>(ctx, spec.id, async (em) => {
        const { scope, parsed } = await authorizeJob(spec.input, rawInput, ctx, em)
        const stamp = (parsed as { now?: string }).now
        const now = stamp ? new Date(stamp) : new Date()
        const active = spec.runsWithoutSwitch === true || dutiesInstanceEnabled(process.env)
        const { counts, notices, events } = active ? await spec.run({ ctx, em, scope, parsed, now }) : INACTIVE_RUN
        await em.flush()
        const dispatchIds = await enqueueNotices(
          ctx.container,
          em,
          scope,
          { userId: null, actingRole: 'system', personId: null },
          notices,
        )
        return { scope, label: spec.id, counts, dispatchIds, events: events ?? [] }
      })
      for (const event of result.events) {
        await emitDutiesEvent(event.id, { ...event.payload, ...result.scope }, { persistent: true, ...result.scope })
      }
      await publishNotices(ctx.container, result.scope, result.dispatchIds)
      return { scope: result.scope, label: result.label, counts: result.counts, dispatchIds: result.dispatchIds }
    },
    async buildLog({ result }) {
      const { translate } = await resolveTranslations()
      return {
        actionLabel: translate(spec.labelKey, spec.fallback),
        resourceKind: 'duties.organization',
        resourceId: result.scope.organizationId,
        tenantId: result.scope.tenantId,
        organizationId: result.scope.organizationId,
        snapshotAfter: result.counts,
        context: { actingRole: 'system' },
      }
    },
  }
}

const reconcileDisabledCommand = systemCommand({
  id: 'duties.reconcile_disabled',
  input: jobSchema,
  labelKey: 'duties.audit.reconcile_disabled',
  fallback: 'Close duty slots while duties are off',
  async run({ em, scope, now }) {
    const closed = await closeWhileDisabled(em, scope, now)
    return { counts: { closed: closed.slots }, notices: closed.notices }
  },
})

const purgeCommand = systemCommand({
  id: 'duties.purge_expired',
  input: jobSchema,
  labelKey: 'duties.audit.purge_expired',
  fallback: 'Delete old duty slots and reconcile open ones',
  runsWithoutSwitch: true,
  async run({ ctx, em, scope, now }): Promise<SystemRun> {
    // Q-VD05: slots and their sign-ups are deleted 13 months after the slot ended.
    const cutoff = retentionCutoff(now)
    const old = (await em.find(DutySlot, { ...scope, endsAt: { $lt: cutoff } }, { fields: ['id'] })).map(
      (row) => row.id,
    )
    const signups = old.length > 0 ? await em.nativeDelete(DutySignup, { ...scope, slotId: { $in: old } }) : 0
    const slots = old.length > 0 ? await em.nativeDelete(DutySlot, { ...scope, id: { $in: old } }) : 0
    // #1263: without the instance switch only the retention step runs; the reconciliation waits for the switch.
    if (!dutiesInstanceEnabled(process.env)) {
      return { counts: { deletedSlots: slots, deletedSignups: signups, inactive: 1 }, notices: [] }
    }
    // REQ-VD01: the "duties off" reconciliation; REQ-VD07: open slots checked against their sessions.
    const closed = await closeWhileDisabled(em, scope, now)
    const open = await lockedOpenSlots(em, scope, now)
    const reconciled = await reconcileWithSessions(ctx.container, em, scope, open, now)
    // REQ-VD16: open slots on a club event as a whole checked against their events.
    const events = await reconcileWithEvents(ctx.container, em, scope, open, now)
    // #1217 (*Transitions*): volunteers no longer eligible for a slot still open are reported to its coordinators,
    // once per sign-up; their sign-ups stay as they are.
    const ineligible = await reportIneligibleVolunteers(ctx.container, em, scope, open, now)
    return {
      counts: {
        deletedSlots: slots,
        deletedSignups: signups,
        closed: closed.slots,
        cancelled: reconciled.cancelled + events.cancelled,
        shifted: reconciled.shifted,
        ineligible: ineligible.reported,
      },
      notices: [...closed.notices, ...reconciled.notices, ...events.notices, ...ineligible.notices],
    }
  },
})

const sessionCancelledCommand = systemCommand({
  id: 'duties.session.cancelled',
  input: sessionEventSchema,
  labelKey: 'duties.audit.session.cancelled',
  fallback: 'Cancel the duty slots of a cancelled session',
  async run({ em, scope, parsed, now }) {
    const slots = await lockedOpenSlots(em, scope, now, { occurrenceId: parsed.occurrenceId })
    const ended = await endSlots(em, scope, slots, 'cancelled', 'cancelled', now)
    // #1948: a session settled as not held after its end tells no volunteer.
    return { counts: { cancelled: slots.length }, notices: parsed.quiet === true ? [] : ended.notices }
  },
})

const sessionChangedCommand = systemCommand({
  id: 'duties.session.changed',
  input: sessionEventSchema,
  labelKey: 'duties.audit.session.changed',
  fallback: 'Align the duty slots of a changed session',
  async run({ ctx, em, scope, parsed, now }) {
    const slots = await lockedOpenSlots(em, scope, now, { occurrenceId: parsed.occurrenceId })
    const kinds = parsed.kinds ?? ['time']
    const notices: DutyNotice[] = []
    let shifted = 0
    if (kinds.includes('time')) {
      const reconciled = await reconcileWithSessions(ctx.container, em, scope, slots, now)
      notices.push(...reconciled.notices)
      shifted = reconciled.shifted
    }
    if (kinds.includes('place')) {
      // The version of the change keys the notice, so a redelivered event tells nobody twice.
      const version = parsed.version ? new Date(parsed.version) : now
      const stamp = Number.isNaN(version.getTime()) ? now : version
      for (const slot of slots.filter((row) => row.status === 'open')) {
        notices.push(...(await tellVolunteers(em, scope, slot, 'place_changed', stamp)))
      }
    }
    return { counts: { slots: slots.length, shifted }, notices }
  },
})

const activityChangedCommand = systemCommand({
  id: 'duties.activity.changed',
  input: activityEventSchema,
  labelKey: 'duties.audit.activity.changed',
  fallback: 'Align the duty slots of an edited or deleted series',
  async run({ ctx, em, scope, parsed, now }) {
    const slots = await lockedOpenSlots(em, scope, now, { activityId: parsed.activityId })
    const reconciled = await reconcileWithSessions(ctx.container, em, scope, slots, now)
    return {
      counts: { slots: slots.length, cancelled: reconciled.cancelled, shifted: reconciled.shifted },
      notices: reconciled.notices,
    }
  },
})

// Phase 3 (REQ-VD12, REQ-VD13; #1128): the 15-minute `duties:tick` — reminders and the "still unfilled" notice.
const sendRemindersCommand = systemCommand({
  id: 'duties.send_reminders',
  input: jobSchema,
  labelKey: 'duties.audit.send_reminders',
  fallback: 'Send duty reminders',
  async run({ ctx, em, scope, now }) {
    const due = await dueTickNotices(ctx.container, em, scope, now)
    return { counts: due.counts, notices: due.notices }
  },
})

// Phase 4 (REQ-VD14, VD-D05, #1129): the same tick ends the assignments nobody answered by their deadline (or by the
// slot's start), frees their places and tells whoever assigned them.
const expireAssignmentsCommand = systemCommand({
  id: 'duties.expire_assignments',
  input: jobSchema,
  labelKey: 'duties.audit.expire_assignments',
  fallback: 'End unanswered duty assignments',
  async run({ em, scope, now }) {
    const expired = await expireAssignments(em, scope, now)
    return { counts: { expired: expired.signups.length }, notices: expired.notices, events: expired.events }
  },
})

const clubEventChangedCommand = systemCommand({
  id: 'duties.club_event.changed',
  input: clubEventEventSchema,
  labelKey: 'duties.audit.club_event.changed',
  fallback: 'Check the duty slots of a changed or cancelled club event',
  async run({ ctx, em, scope, parsed, now }) {
    const slots = await lockedOpenSlots(em, scope, now, { clubEventId: parsed.clubEventId })
    const reconciled = await reconcileWithEvents(ctx.container, em, scope, slots, now)
    return { counts: { slots: slots.length, cancelled: reconciled.cancelled }, notices: reconciled.notices }
  },
})

registerCommand(contactsRevealedCommand)
registerCommand(sendRemindersCommand)
registerCommand(expireAssignmentsCommand)
registerCommand(reconcileDisabledCommand)
registerCommand(purgeCommand)
registerCommand(sessionCancelledCommand)
registerCommand(sessionChangedCommand)
registerCommand(activityChangedCommand)
registerCommand(clubEventChangedCommand)
