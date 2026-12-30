// `activities.attendance.declare_by_link` and the job `activities.declaration_links.send_reminders` (club spec REQ-017,
// AC-017, TEST-017, *Events, Jobs* row `activities:send-declaration-reminders`; foundation P-10, P-02):
// - a personal link declares for one session without a session: the command redeems the link in its own transaction
//   (`TokenLinkService.redeem`; a rolled-back declaration spends nothing), then `authorizeScoped` checks the person
//   against the link holder's current `self` and `guardian` grants (`{ token }` scope source; 403 `scope_denied` for
//   another family's child) and the shared declaration rules apply with `source = link`. The raw token is in the input,
//   so the audit entry is written without the command payload (`replayable: false`) and the command is not undoable;
// - the evening job sends the link for tomorrow's undeclared `confirm` sessions (`services/declaration-links.ts`).
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { ActingRole, GrantKind } from '@vereino/core'
import { authorizeScoped, trustedScopeOf } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { Occurrence } from '../data/entities'
import {
  attendanceDeclareSchema,
  declareByLinkSchema,
  purgeDeclarationLinksSchema,
  remindUnansweredSchema,
  sendRemindersSchema,
} from '../data/validators'
import { familyReminderRefusal } from '../lib/declaration-links'
import { declarationWindow } from '../lib/policy'
import { activityOf } from '../services/calendar'
import { attendanceSettings } from '../services/directory'
import { calendarFeedService } from '../services/calendar-feeds'
import {
  FamilyReminderAlreadySent,
  declarationLinkService,
  enqueueFamilyReminder,
  familyReminderSentAt,
  publishFamilyReminder,
  sendDeclarationReminders,
  type ReminderCounts,
} from '../services/declaration-links'
import { CHECK_OFF_KINDS, checkOffRole, checkOffTarget } from './check-off'
import { OCCURRENCE_RESOURCE_KIND } from './occurrences'
import {
  ATTENDANCE_RESOURCE_KIND,
  attendanceSnapshot,
  declarationTarget,
  emitDeclared,
  writeDeclaration,
  type DeclareCommandResult,
} from './attendance'
import { activitiesLog, inWriteTransaction, selfPersonId } from './shared'

const logger = createLogger('activities').child({ component: 'declaration-links' })

/** A link declares as the person it was sent to: for themself or for their wards — never as staff. */
export const LINK_DECLARE_KINDS: readonly GrantKind[] = ['self', 'guardian']

const declareByLinkCommand: CommandHandler<Record<string, unknown>, DeclareCommandResult> = {
  id: 'activities.attendance.declare_by_link',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = declareByLinkSchema.parse(rawInput)
    const now = new Date()
    const result = await inWriteTransaction(ctx, 'activities.attendance.declare_by_link', async (em) => {
      const view = await declarationLinkService(ctx.container).redeem(em, input.token)
      if (!view) return activitiesErrors.throw('declaration_link_not_found')
      const link = view.link
      const authorized = await authorizeScoped(
        {
          input: attendanceDeclareSchema,
          resourceKind: ATTENDANCE_RESOURCE_KIND,
          allowedKinds: LINK_DECLARE_KINDS,
          // The session is the link's, never the input's.
          loadTarget: (parsed, txEm: EntityManager, lock) =>
            txEm.findOne(
              Occurrence,
              {
                id: parsed.occurrenceId,
                tenantId: view.tenantId,
                organizationId: view.organizationId,
                deletedAt: null,
              },
              lock,
            ),
          resolveTarget: (parsed, entity) => declarationTarget(entity as Occurrence, parsed.personId),
          lock: 'none',
          scopeSource: {
            token: { personId: link.guardianPersonId, tenantId: view.tenantId, organizationId: view.organizationId },
          },
        },
        { occurrenceId: link.occurrenceId, personId: input.personId, declared: input.declared },
        ctx,
        em,
      )
      return writeDeclaration(ctx, em, {
        occurrence: authorized.entity as Occurrence,
        personId: authorized.parsed.personId,
        declared: authorized.parsed.declared,
        actingRole: authorized.actingRole,
        declaredByPersonId: selfPersonId(authorized.scope) ?? link.guardianPersonId,
        source: 'link',
        now,
      })
    })
    await emitDeclared(result.entity, result.actingRole, result.guardianNotice, null)
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await activitiesLog({
      result,
      resourceKind: ATTENDANCE_RESOURCE_KIND,
      labelKey: 'activities.audit.attendance.declareByLink',
      fallback: 'Declare attendance from a personal link',
      after: attendanceSnapshot(result.entity),
      parent: { resourceKind: 'activities.occurrence', resourceId: result.entity.occurrenceId },
      context: {
        created: result.created,
        declared: result.entity.declared,
        status: result.entity.declarationStatus,
        source: 'link',
      },
    })),
    // The input carries the raw token: keep it out of `action_logs`.
    replayable: false,
  }),
}

// --- The reminder job ---

export type RemindersJobResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  now: string
  counts: ReminderCounts
}

const sendRemindersCommand: CommandHandler<Record<string, unknown>, RemindersJobResult> = {
  id: 'activities.declaration_links.send_reminders',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.declaration_links.send_reminders.authorize', (em) =>
      authorizeScoped(
        {
          input: sendRemindersSchema,
          resourceKind: 'activities.organization',
          allowedKinds: ['system_job'],
          resolveTarget: (_parsed, _entity, scope) => ({ id: scope.organizationId, ...scope }),
          lock: 'none',
          scopeSource: { job: true },
        },
        rawInput,
        ctx,
        em,
      ),
    )
    const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
    const now = authorized.parsed.now ? new Date(authorized.parsed.now) : new Date()
    logger.info('Declaration reminders started', { ...scope, now: now.toISOString() })
    const counts = await sendDeclarationReminders(ctx.container, scope, now)
    logger.info('Declaration reminders finished', { ...scope, ...counts })
    return { ...scope, actingRole: authorized.actingRole, now: now.toISOString(), counts }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.jobs.sendReminders', 'Send declaration reminders'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, now: result.now, ...result.counts },
    }
  },
}

// --- A coach's "Remind who has not answered" (#2101) ---

export type RemindUnansweredResult = {
  tenantId: string
  organizationId: string
  occurrenceId: string
  actingRole: ActingRole
  /** False when nobody was left to remind: nothing was written, so the session may still be reminded later. */
  sent: boolean
  unanswered: number
  recipients: number
  /** When the session's reminder was sent (this one, or null when nothing was sent). */
  sentAt: string | null
  dispatchId: string | null
}

/**
 * `activities.declaration_links.remind_unanswered` — "Remind who has not answered" on a session's attendance list: the
 * personal declaration link to the families of the participants without an answer, at most once per session (the
 * dispatch key `familyReminderKey` is the mark; a second request, also a parallel one, answers 409
 * `family_reminder_already_sent`). Read by the check-off grants: a coach of another group gets 403 `scope_denied`, a
 * session of another club 404. A cancelled, done or started session answers 409 `family_reminder_closed`, a session
 * of the `absence_only` kind 409 `family_reminder_not_confirm`. Not undoable: the e-mails are sent. The audit entry
 * holds counts only.
 */
const remindUnansweredCommand: CommandHandler<Record<string, unknown>, RemindUnansweredResult> = {
  id: 'activities.declaration_links.remind_unanswered',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const now = new Date()
    const result = await inWriteTransaction(ctx, 'activities.declaration_links.remind_unanswered', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: remindUnansweredSchema,
          resourceKind: OCCURRENCE_RESOURCE_KIND,
          allowedKinds: CHECK_OFF_KINDS,
          // The session in the trusted organization: another club's id is 404 before anything is read.
          loadTarget: (parsed, txEm, lock) => {
            const trusted = trustedScopeOf(ctx)
            return trusted
              ? txEm.findOne(Occurrence, { id: parsed.id, ...trusted, deletedAt: null }, lock)
              : Promise.resolve(null)
          },
          resolveTarget: (_parsed, entity) => checkOffTarget(entity as Occurrence),
          // A reminder changes nothing on the session, so it needs no lock token.
          lock: 'none',
        },
        rawInput,
        ctx,
        em,
      )
      const occurrence = authorized.entity as Occurrence
      const scope = { tenantId: occurrence.tenantId, organizationId: occurrence.organizationId }
      const actingRole = checkOffRole(authorized.actingRole)
      const [settings, activity] = await Promise.all([
        attendanceSettings(ctx.container, scope, em),
        activityOf(em, scope, occurrence.activityId),
      ])
      const kind = settings.declarationKinds[activity?.type ?? 'other'] ?? 'confirm'
      const refusal = familyReminderRefusal(kind, declarationWindow(occurrence, now))
      if (refusal) await activitiesErrors.throw(refusal)
      try {
        const enqueued = await enqueueFamilyReminder(ctx.container, em, {
          scope,
          occurrence,
          grants: authorized.scope,
          actor: { userId: ctx.auth?.sub ?? null, actingRole },
        })
        return { ...scope, occurrenceId: occurrence.id, actingRole, ...enqueued }
      } catch (error: unknown) {
        if (error instanceof FamilyReminderAlreadySent) {
          const sentAt = await familyReminderSentAt(ctx.container, scope, occurrence.id)
          return activitiesErrors.throw('family_reminder_already_sent', { sentAt: sentAt?.toISOString() ?? null })
        }
        throw error
      }
    })
    const scope = { tenantId: result.tenantId, organizationId: result.organizationId }
    if (result.dispatchId) await publishFamilyReminder(ctx.container, result.dispatchId, scope)
    const sentAt = result.dispatchId ? await familyReminderSentAt(ctx.container, scope, result.occurrenceId) : null
    return {
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      occurrenceId: result.occurrenceId,
      actingRole: result.actingRole,
      sent: result.dispatchId !== null,
      unanswered: result.unanswered,
      recipients: result.recipients,
      sentAt: sentAt?.toISOString() ?? null,
      dispatchId: result.dispatchId,
    }
  },
  async buildLog({ result }) {
    if (!result.sent) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.remindUnanswered', 'Remind the families who have not answered'),
      resourceKind: OCCURRENCE_RESOURCE_KIND,
      resourceId: result.occurrenceId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, unanswered: result.unanswered, recipients: result.recipients },
      replayable: false,
    }
  },
}

// --- The purge job (engineering standards S9.5; `docs/compliance/retention.md` row R9; #525) ---

export type PurgeDeclarationLinksResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  now: string
  deleted: number
  /** Calendar subscription feed spec *Retention* (#1827): the dead calendar feeds deleted in the same run. */
  deletedCalendarFeeds: number
}

/**
 * `activities.declaration_links.purge_dead` — the daily `activities:purge-declaration-links` job: deletes the club's
 * declaration links that expired (or were deleted) at least 30 days ago (`DEAD_LINK_RETENTION_DAYS`); a valid link, or
 * one dead for less, is kept. A repeated run deletes nothing more. Not undoable: the link is dead and its raw token
 * exists nowhere. A run that deleted nothing leaves no audit entry.
 */
const purgeDeclarationLinksCommand: CommandHandler<Record<string, unknown>, PurgeDeclarationLinksResult> = {
  id: 'activities.declaration_links.purge_dead',
  isUndoable: false,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'activities.declaration_links.purge_dead', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: purgeDeclarationLinksSchema,
          resourceKind: 'activities.organization',
          allowedKinds: ['system_job'],
          resolveTarget: (_parsed, _entity, scope) => ({ id: scope.organizationId, ...scope }),
          lock: 'none',
          scopeSource: { job: true },
        },
        rawInput,
        ctx,
        em,
      )
      const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
      const now = authorized.parsed.now ? new Date(authorized.parsed.now) : new Date()
      const deleted = await declarationLinkService(ctx.container).purgeDead(em, scope, now)
      // The calendar feeds' dead addresses go in the same daily job (no new job key; spec *Retention*).
      const deletedCalendarFeeds = await calendarFeedService(ctx.container).purgeDead(em, scope, now)
      logger.info('Dead declaration links purged', { ...scope, now: now.toISOString(), deleted, deletedCalendarFeeds })
      return { ...scope, actingRole: authorized.actingRole, now: now.toISOString(), deleted, deletedCalendarFeeds }
    })
  },
  async buildLog({ result }) {
    if (result.deleted === 0 && result.deletedCalendarFeeds === 0) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate(
        'activities.audit.jobs.purgeDeclarationLinks',
        'Delete the declaration links dead for 30 days',
      ),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: {
        actingRole: result.actingRole,
        now: result.now,
        deleted: result.deleted,
        deletedCalendarFeeds: result.deletedCalendarFeeds,
      },
    }
  },
}

registerCommand(declareByLinkCommand)
registerCommand(sendRemindersCommand)
registerCommand(purgeDeclarationLinksCommand)
registerCommand(remindUnansweredCommand)
