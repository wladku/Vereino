// `activities.occurrences.generate` — the `activities:generate-occurrences` job (club spec DD-10 and *Events, Jobs*
// row; foundation II DD-G07): extends every active series of the organization to the 16-week horizon. It accepts only
// the `system_job` grant of the organization its context names (`jobCommandContext`), so no HTTP route reaches it; the
// worker and the module CLI dispatch it. Each series is extended in its own transaction under the schedule lock; a
// slot that already has a session (generated, detached or cancelled) is never generated again, and the unique slot
// index makes a retried run a no-op. A new session over a conflict the job cannot refuse is created with
// `needs_reschedule` for the coordinator. Not undoable: it only re-derives sessions from the audited series.
//
// `activities.occurrences.warn_unassigned` — the `activities:warn-unassigned-sessions` job (parity spec REQ-A14, Q-A19;
// E10-S07 #272): every 15 minutes the planned sessions without a coach that start within two hours are warned about,
// once per session and recipient (`services/unstaffed-warning.ts`). `system_job` only, like the generator.
//
// `activities.szsp.planning_reminders` — the daily `activities:szsp-planning-reminders` job (SZSP copy view spec
// REQ-SZ04, DD-SZ10; #1020): the digests of school sessions not yet planned in PZPN's SZSP before the planning deadline
// (`services/szsp-reminders.ts`). `system_job` only; idempotent through the dispatch keys; `dryRun` counts.
//
// `activities.szsp.deadline_reminders` — the hourly `activities:szsp-deadline-reminders` job (SZSP copy view spec
// REQ-SZ09, DD-SZ10; #1022): its lock part reminds 24 h before SZSP locks a school session's attendance while it is not
// marked as copied (`services/szsp-deadline-reminders.ts`); its outline part (#1023, REQ-SZ10) reminds at bronze and up
// about planned school sessions without an outline before SZSP's outline deadline (`services/szsp-outline-reminders.ts`).
// `system_job` only; once per session; `dryRun` counts.
//
// `activities.club_event_pictures.release_files` — the daily `activities:release-picture-files` job (#1052; event photos
// spec DD-I12, retention rule R25): releases again the stored files of deleted pictures whose release after the commit
// failed (`services/club-event-pictures.ts`). `system_job` only; a repeated run finds nothing more.
//
// `activities.coach_summary.monthly` — the daily `activities:monthly-coach-summary` job (coach substitutions spec
// REQ-CS08, BR-CS7, Q-CS08; phase 3, #1583): from the 2nd of a month the previous month's coach summary goes to the
// administrators, coordinators and coaches, once per club and month (`services/coach-summary.ts`). `system_job` only;
// `dryRun` counts.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { getTelemetryRuntime } from '@open-mercato/shared/lib/telemetry/runtime'
import {
  addCalendarDays,
  calendarDateInZone,
  expandOccurrences,
  type ActingRole,
  type CalendarDate,
} from '@vereino/core'
import { authorizeScoped } from '@/modules/foundation'
import { Activity, Occurrence } from '../data/entities'
import { lockSchedule } from '../data/queries'
import {
  generateOccurrencesSchema,
  monthlyCoachSummarySchema,
  releasePictureFilesSchema,
  szspDeadlineRemindersSchema,
  szspPlanningRemindersSchema,
  warnUnassignedSchema,
} from '../data/validators'
import { horizonEnd, lastSessionDay } from '../lib/activities-rules'
import { releaseUnreleasedPictureFiles } from '../services/club-event-pictures'
import { runMonthlyCoachSummary, type CoachSummaryCounts } from '../services/coach-summary'
import { clubClock, clubTimeZone } from '../services/directory'
import { findConflicts } from '../services/schedule'
import { activityRule } from '../services/series'
import { runSzspDeadlineReminders, type SzspDeadlineCounts } from '../services/szsp-deadline-reminders'
import { runSzspPlanningReminders, type SzspPlanningCounts } from '../services/szsp-reminders'
import { unstaffedSessions, warnUnstaffedSession } from '../services/unstaffed-warning'
import { emitAfterCommit, inWriteTransaction } from './shared'

// One component per job (#1606), so a job's log lines carry its own tag.
const activitiesLogger = createLogger('activities')
const logger = activitiesLogger.child({ component: 'generate-occurrences' })
const unassignedLogger = activitiesLogger.child({ component: 'warn-unassigned-sessions' })
const szspPlanningLogger = activitiesLogger.child({ component: 'szsp-planning-reminders' })
const szspDeadlineLogger = activitiesLogger.child({ component: 'szsp-deadline-reminders' })
const pictureFilesLogger = activitiesLogger.child({ component: 'release-picture-files' })
const coachSummaryLogger = activitiesLogger.child({ component: 'monthly-coach-summary' })

export type GenerateCounts = { processed: number; skipped: number; failed: number; created: number; flagged: number }

export type GenerateJobResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  today: CalendarDate
  counts: GenerateCounts
}

type ExtendOutcome = { createdIds: string[]; flagged: number } | null

/** Extends one series from the day after `generated_until` to the horizon end; null when nothing was due. */
async function extendSeries(
  ctx: CommandRuntimeContext,
  activityId: string,
  scope: { tenantId: string; organizationId: string },
  clock: { today: CalendarDate; timeZone: string },
): Promise<ExtendOutcome> {
  return inWriteTransaction(ctx, 'activities.occurrences.generate.series', async (em) => {
    await lockSchedule(em, scope.organizationId)
    const activity = await em.findOne(Activity, { id: activityId, ...scope, deletedAt: null, isActive: true })
    const rule = activity ? await activityRule(activity) : null
    if (!activity || !rule) return null
    const after = activity.generatedUntil ? [addCalendarDays(activity.generatedUntil, 1)] : []
    const candidatesFrom = [clock.today, activity.startsOn, ...after].sort().at(-1) as CalendarDate
    const end = horizonEnd(clock.today)
    const last = lastSessionDay(rule, activity.startsOn, activity.endsOn ?? null)
    const to = last !== null && last < end ? last : end
    if (candidatesFrom > to) return null
    const generated = expandOccurrences(
      rule,
      {
        startsOn: activity.startsOn,
        startTime: activity.defaultStartTime,
        endTime: activity.defaultEndTime,
        timeZone: clock.timeZone,
      },
      { from: candidatesFrom, to },
    )
    const taken = await em.find(
      Occurrence,
      { ...scope, activityId, deletedAt: null, occurrenceDate: { $gte: candidatesFrom, $lte: to } },
      { fields: ['id', 'occurrenceDate'] },
    )
    const takenSlots = new Set(taken.map((row) => row.occurrenceDate))
    const fresh = generated.filter((session) => !takenSlots.has(session.date))
    const coachPersonId = activity.defaultCoachPersonId ?? null
    const report = await findConflicts(
      ctx.container,
      em,
      scope,
      {
        candidates: fresh.map((session) => ({ key: session.date, startAt: session.startAt, endAt: session.endAt })),
        placeId: activity.defaultPlaceId,
        coachPersonId,
      },
      'save',
    )
    const conflicting = new Set(report.conflicts.map((conflict) => conflict.key))
    const createdIds: string[] = []
    for (const session of fresh) {
      const id = randomUUID()
      em.persist(
        em.create(Occurrence, {
          id,
          ...scope,
          activityId,
          groupId: activity.groupId,
          sectionId: activity.sectionId,
          occurrenceDate: session.date,
          startAt: session.startAt,
          endAt: session.endAt,
          placeId: activity.defaultPlaceId,
          // A series never carries a typed venue (REQ-A08, `venue_requires_one_off`); copied for completeness.
          venueName: activity.venueName ?? null,
          venueAddress: activity.venueAddress ?? null,
          coachPersonId,
          gatheringMinutesBefore: activity.gatheringMinutesBefore ?? null,
          confirmByMinutesBefore: activity.confirmByMinutesBefore ?? null,
          needsReschedule: conflicting.has(session.date),
        }),
      )
      createdIds.push(id)
    }
    activity.generatedUntil = to
    await em.flush()
    return { createdIds, flagged: conflicting.size }
  })
}

const generateOccurrencesCommand: CommandHandler<Record<string, unknown>, GenerateJobResult> = {
  id: 'activities.occurrences.generate',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.occurrences.generate.authorize', (em) =>
      authorizeScoped(
        {
          input: generateOccurrencesSchema,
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
    const clock = await clubClock(ctx.container, scope)
    const today = authorized.parsed.today ?? clock.today
    const end = horizonEnd(today)
    const em = ctx.container.resolve<EntityManager>('em').fork()
    const due = await em.find(
      Activity,
      {
        ...scope,
        deletedAt: null,
        isActive: true,
        recurrenceRule: { $ne: null },
        $or: [{ generatedUntil: null }, { generatedUntil: { $lt: end } }],
      },
      { fields: ['id'], orderBy: { id: 'asc' } },
    )
    const counts: GenerateCounts = { processed: 0, skipped: 0, failed: 0, created: 0, flagged: 0 }
    logger.info('Session generation started', { ...scope, today, due: due.length })
    for (const { id } of due) {
      try {
        const outcome = await extendSeries(ctx, id, scope, { today, timeZone: clock.timeZone })
        if (!outcome) {
          counts.skipped += 1
          continue
        }
        counts.processed += 1
        counts.created += outcome.createdIds.length
        counts.flagged += outcome.flagged
        if (outcome.createdIds.length > 0) {
          await emitAfterCommit('activities.occurrence.generated', scope, {
            id,
            createdIds: outcome.createdIds,
            updatedIds: [],
            removedIds: [],
          })
        }
      } catch (error: unknown) {
        counts.failed += 1
        logger.warn('Session generation failed for one series; the next run retries it', { ...scope, err: error })
        getTelemetryRuntime()?.reportError(error, { module: 'activities', code: 'activities.generate.failed' })
      }
    }
    logger.info('Session generation finished', { ...scope, today, ...counts })
    return { ...scope, actingRole: authorized.actingRole, today, counts }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.jobs.generate', 'Generate sessions'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, today: result.today, ...result.counts },
    }
  },
}

registerCommand(generateOccurrencesCommand)

export type WarnUnassignedCounts = { sessions: number; warned: number; notified: number; failed: number }

export type WarnUnassignedJobResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  now: string
  counts: WarnUnassignedCounts
}

const warnUnassignedCommand: CommandHandler<Record<string, unknown>, WarnUnassignedJobResult> = {
  id: 'activities.occurrences.warn_unassigned',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.occurrences.warn_unassigned.authorize', (em) =>
      authorizeScoped(
        {
          input: warnUnassignedSchema,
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
    const em = ctx.container.resolve<EntityManager>('em').fork()
    const due = await unstaffedSessions(em, scope, now)
    const counts: WarnUnassignedCounts = { sessions: due.length, warned: 0, notified: 0, failed: 0 }
    for (const { id } of due) {
      try {
        const notified = await warnUnstaffedSession(ctx.container, scope, id, now)
        if (notified.length > 0) counts.warned += 1
        counts.notified += notified.length
      } catch (error: unknown) {
        counts.failed += 1
        unassignedLogger.warn('The unstaffed warning failed for one session; the next run retries it', {
          ...scope,
          occurrenceId: id,
          err: error,
        })
        getTelemetryRuntime()?.reportError(error, { module: 'activities', code: 'activities.warn_unassigned.failed' })
      }
    }
    unassignedLogger.info('Unstaffed session warnings finished', { ...scope, now: now.toISOString(), ...counts })
    return { ...scope, actingRole: authorized.actingRole, now: now.toISOString(), counts }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.jobs.warnUnassigned', 'Warn about sessions without a coach'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, now: result.now, ...result.counts },
    }
  },
}

registerCommand(warnUnassignedCommand)

export type SzspPlanningJobResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  today: CalendarDate
  dryRun: boolean
  counts: SzspPlanningCounts
}

const szspPlanningRemindersCommand: CommandHandler<Record<string, unknown>, SzspPlanningJobResult> = {
  id: 'activities.szsp.planning_reminders',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.szsp.planning_reminders.authorize', (em) =>
      authorizeScoped(
        {
          input: szspPlanningRemindersSchema,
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
    const today = authorized.parsed.today ?? calendarDateInZone(new Date(), await clubTimeZone(ctx.container, scope))
    const dryRun = authorized.parsed.dryRun === true
    const counts = await runSzspPlanningReminders(ctx, scope, {
      today,
      dryRun,
      onFailure: (error) => {
        szspPlanningLogger.warn('An SZSP planning digest failed for one recipient; the next run retries it', {
          ...scope,
          err: error,
        })
        getTelemetryRuntime()?.reportError(error, { module: 'activities', code: 'activities.szsp_planning.failed' })
      },
    })
    szspPlanningLogger.info('SZSP planning reminders finished', { ...scope, today, dryRun, ...counts })
    return { ...scope, actingRole: authorized.actingRole, today, dryRun, counts }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.jobs.szspPlanning', 'Remind about sessions to plan in SZSP'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, today: result.today, dryRun: result.dryRun, ...result.counts },
    }
  },
}

registerCommand(szspPlanningRemindersCommand)

export type SzspDeadlineJobResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  now: string
  dryRun: boolean
  counts: SzspDeadlineCounts
}

const szspDeadlineRemindersCommand: CommandHandler<Record<string, unknown>, SzspDeadlineJobResult> = {
  id: 'activities.szsp.deadline_reminders',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.szsp.deadline_reminders.authorize', (em) =>
      authorizeScoped(
        {
          input: szspDeadlineRemindersSchema,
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
    const dryRun = authorized.parsed.dryRun === true
    const counts = await runSzspDeadlineReminders(ctx, scope, {
      now,
      dryRun,
      onFailure: (error) => {
        szspDeadlineLogger.warn('The SZSP deadline reminders failed for a club; the next run retries them', {
          ...scope,
          err: error,
        })
        getTelemetryRuntime()?.reportError(error, { module: 'activities', code: 'activities.szsp_deadline.failed' })
      },
    })
    szspDeadlineLogger.info('SZSP deadline reminders finished', { ...scope, now: now.toISOString(), dryRun, ...counts })
    return { ...scope, actingRole: authorized.actingRole, now: now.toISOString(), dryRun, counts }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.jobs.szspDeadline', 'Remind about SZSP deadlines'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, now: result.now, dryRun: result.dryRun, ...result.counts },
    }
  },
}

registerCommand(szspDeadlineRemindersCommand)

export type ReleasePictureFilesJobResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  now: string
  found: number
  released: number
}

const releasePictureFilesCommand: CommandHandler<Record<string, unknown>, ReleasePictureFilesJobResult> = {
  id: 'activities.club_event_pictures.release_files',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.club_event_pictures.release_files.authorize', (em) =>
      authorizeScoped(
        {
          input: releasePictureFilesSchema,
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
    const { found, released } = await releaseUnreleasedPictureFiles(ctx, scope, now)
    if (found > 0) pictureFilesLogger.info('Unreleased picture files released again', { ...scope, found, released })
    return { ...scope, actingRole: authorized.actingRole, now: now.toISOString(), found, released }
  },
  async buildLog({ result }) {
    if (result.found === 0) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.jobs.releasePictureFiles', 'Release the files of deleted pictures'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, now: result.now, found: result.found, released: result.released },
    }
  },
}

registerCommand(releasePictureFilesCommand)

export type MonthlyCoachSummaryJobResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  now: string
  dryRun: boolean
  counts: CoachSummaryCounts
}

const monthlyCoachSummaryCommand: CommandHandler<Record<string, unknown>, MonthlyCoachSummaryJobResult> = {
  id: 'activities.coach_summary.monthly',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.coach_summary.monthly.authorize', (em) =>
      authorizeScoped(
        {
          input: monthlyCoachSummarySchema,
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
    const dryRun = authorized.parsed.dryRun === true
    const counts = await runMonthlyCoachSummary(ctx.container, scope, now, dryRun)
    if (counts.month && !counts.alreadySent) {
      coachSummaryLogger.info('Monthly coach summary finished', { ...scope, now: now.toISOString(), dryRun, ...counts })
    }
    return { ...scope, actingRole: authorized.actingRole, now: now.toISOString(), dryRun, counts }
  },
  async buildLog({ result }) {
    // Only the run that sent the month's summary is audited; the daily runs before and after it change nothing.
    if (result.dryRun || !result.counts.month || result.counts.alreadySent) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.jobs.monthlyCoachSummary', 'Send the monthly coach summary'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, now: result.now, ...result.counts },
    }
  },
}

registerCommand(monthlyCoachSummaryCommand)
