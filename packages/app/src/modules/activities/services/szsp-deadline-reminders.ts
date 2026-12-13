// The hourly `activities:szsp-deadline-reminders` job's work for one club — its lock part (SZSP copy view spec
// REQ-SZ09, DD-SZ10, DD-SZ11; #1022). SZSP locks a session's attendance list 216 h (green) or 72 h (bronze, silver,
// gold) after its start. From 24 h before that lock, every session of a school team that is not cancelled, not ticked
// "copied to SZSP" and not reminded before is reminded about: the group's coaches and assistants on the session's day
// and the section's coordinators (the club administrators when it has none) get one digest per person and run through
// the foundation dispatch, in the app and by e-mail. Under a club-wide advisory lock the due sessions are re-read, the
// digests queued and `szsp_lock_reminded_at` set in one transaction, so each session is reminded once even when two
// runs overlap; the key `szsp-lock:{personId}:{hash of the session ids}` guards the dispatch too. A club without a
// certification level returns at once. Team names, dates and counts only — no child. Phase 4 (#1023) adds the outline
// part (`services/szsp-outline-reminders.ts`): at bronze and up, planned sessions without an outline 27 h to 3 h
// before their start.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { calendarDateInZone, type CalendarDate } from '@vereino/core'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import { Occurrence } from '../data/entities'
import { SZSP_LOCK_DUE_TEMPLATE } from '../emails/templates'
import { unstaffedWarningRecipients } from '../lib/substitutions'
import type { SzspLevel } from '../lib/szsp'
import {
  szspAttendanceLockAt,
  szspLockDigests,
  szspLockReminderDue,
  szspLockReminderWindow,
  type SzspLockSessionEntry,
} from '../lib/szsp-attendance'
import { szspLockReminderKey } from '../lib/szsp-fingerprint'
import { runSzspOutlineReminders, type SzspOutlineCounts } from './szsp-outline-reminders'
import {
  clubPzpnSchool,
  coachNeededHandlerIds,
  listGroupsInSections,
  rosterOn,
  type ActivitiesScope,
} from './directory'

const FOUNDATION_DISPATCH = 'foundationDispatch'

export type SzspDeadlineCounts = {
  /** Sessions whose attendance lock reminder was due this run. */
  lockSessions: number
  /** Lock digests sent now (or, in a dry run, due and not sent before). */
  lockReminded: number
  /** Runs of the lock or the outline part that failed; the next run retries them. */
  failed: number
} & SzspOutlineCounts

type Options = {
  now: Date
  dryRun: boolean
  onFailure: (error: unknown) => void
}

type DueSession = SzspLockSessionEntry & { date: CalendarDate; lockAt: Date }

/** The school sessions whose lock reminder is due at `now` (the window is on `end_at`, Q-SZ06), by start. */
async function dueSessions(
  em: EntityManager,
  scope: ActivitiesScope,
  level: SzspLevel,
  teamIds: readonly string[],
  now: Date,
): Promise<Occurrence[]> {
  if (teamIds.length === 0) return []
  const { after, until } = szspLockReminderWindow(level, now)
  const rows = await em.find(
    Occurrence,
    {
      ...scope,
      groupId: { $in: [...teamIds] },
      deletedAt: null,
      status: { $ne: 'cancelled' },
      szspCopiedAt: null,
      szspLockRemindedAt: null,
      endAt: { $gt: after, $lte: until },
    },
    { orderBy: { startAt: 'asc', id: 'asc' } },
  )
  return rows.filter((row) => szspLockReminderDue(level, row, now))
}

/** Each due session with its team name and recipients (coordinators of the section on `today`, leaders of the day). */
async function withRecipients(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  sessions: readonly Occurrence[],
  teams: ReadonlyMap<string, { name: string }>,
  school: { level: SzspLevel; timeZone: string },
  today: CalendarDate,
): Promise<DueSession[]> {
  const coordinators = new Map<string, string[]>()
  const result: DueSession[] = []
  for (const session of sessions) {
    let coordinatorIds = coordinators.get(session.sectionId)
    if (!coordinatorIds) {
      coordinatorIds = await coachNeededHandlerIds(ctx.container, scope, session.sectionId, today, em)
      coordinators.set(session.sectionId, coordinatorIds)
    }
    const roster = await rosterOn(ctx.container, scope, session.groupId, session.occurrenceDate, em)
    result.push({
      occurrenceId: session.id,
      groupId: session.groupId,
      team: teams.get(session.groupId)?.name ?? '',
      recipientIds: unstaffedWarningRecipients(coordinatorIds, roster),
      date: calendarDateInZone(session.startAt, school.timeZone),
      lockAt: szspAttendanceLockAt(school.level, session),
    })
  }
  return result
}

/** Runs the lock part for one club at `now`; with `dryRun` only counts. */
export async function runSzspDeadlineReminders(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  options: Options,
): Promise<SzspDeadlineCounts> {
  const counts: SzspDeadlineCounts = {
    lockSessions: 0,
    lockReminded: 0,
    outlineSessions: 0,
    outlineReminded: 0,
    failed: 0,
  }
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const school = await clubPzpnSchool(ctx.container, scope, em)
  const level = school.level
  if (level === null || school.sectionIds.size === 0) return counts
  const groups = await listGroupsInSections(ctx.container, scope, [...school.sectionIds], em)
  const teams = new Map(groups.filter((group) => group.kind === 'team').map((group) => [group.id, group]))
  await runLockPart(ctx, em, scope, { level, timeZone: school.timeZone }, teams, options, counts)
  try {
    const outline = await runSzspOutlineReminders(ctx, scope, { level, timeZone: school.timeZone }, teams, options)
    counts.outlineSessions = outline.outlineSessions
    counts.outlineReminded = outline.outlineReminded
  } catch (error: unknown) {
    counts.failed += 1
    options.onFailure(error)
  }
  return counts
}

/** The lock part (#1022): fills `lockSessions` and `lockReminded` of `counts`; a failure counts and is reported. */
async function runLockPart(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  school: { level: SzspLevel; timeZone: string },
  teams: ReadonlyMap<string, { name: string }>,
  options: Options,
  counts: SzspDeadlineCounts,
): Promise<void> {
  const { now } = options
  const { level } = school
  const due = await dueSessions(em, scope, level, [...teams.keys()], now)
  counts.lockSessions = due.length
  if (due.length === 0) return
  const today = calendarDateInZone(now, school.timeZone)
  const entries = await withRecipients(ctx, em, scope, due, teams, school, today)
  const dispatch = ctx.container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  if (options.dryRun) {
    const digests = szspLockDigests(entries)
    const keys = [...digests].map(([personId, digest]) => szspLockReminderKey(personId, digest.occurrenceIds))
    const used = await dispatch.existingKeys(keys, scope)
    counts.lockReminded = keys.filter((key) => !used.has(key)).length
    return
  }
  try {
    const dispatchIds = await remindLocked(ctx, scope, level, school.timeZone, entries, now)
    for (const dispatchId of dispatchIds) await dispatch.publish(dispatchId, scope)
    counts.lockReminded = dispatchIds.length
  } catch (error: unknown) {
    counts.failed += 1
    options.onFailure(error)
  }
}

/**
 * Under the club's advisory lock: re-reads which of `entries` are still due, queues one digest per recipient and
 * stamps `szsp_lock_reminded_at` (without `updated_at`, DD-SZ08), all in one transaction. Returns the new dispatches.
 */
async function remindLocked(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  level: SzspLevel,
  timeZone: string,
  entries: readonly DueSession[],
  now: Date,
): Promise<string[]> {
  const container = ctx.container
  const context = { container, ...scope, scope: [{ kind: 'system_job' as const }] }
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const em = container.resolve<EntityManager>('em').fork()
  return em.transactional(async (tx) => {
    await tx.execute(`select pg_advisory_xact_lock(hashtext('vereino.szsp-lock-reminders:' || ?))`, [
      scope.organizationId,
    ])
    const still = await tx.find(
      Occurrence,
      {
        ...scope,
        id: { $in: entries.map((entry) => entry.occurrenceId) },
        deletedAt: null,
        status: { $ne: 'cancelled' },
        szspCopiedAt: null,
        szspLockRemindedAt: null,
      },
      { fields: ['id'] },
    )
    const stillIds = new Set(still.map((row) => row.id))
    const current = entries.filter((entry) => stillIds.has(entry.occurrenceId))
    if (current.length === 0) return []
    const byId = new Map(current.map((entry) => [entry.occurrenceId, entry]))
    const created: string[] = []
    for (const [personId, digest] of szspLockDigests(current)) {
      const audience = await resolveMembers([{ personId, reason: 'direct' as const }], { ...context, em: tx })
      const recipients = audience.recipients.filter((recipient) => recipient.channels.length > 0)
      if (recipients.length === 0) continue
      const sessions = digest.occurrenceIds.map((id) => byId.get(id) as DueSession)
      const dates = sessions.map((session) => session.date).sort()
      const firstLock = sessions.reduce(
        (min, session) => (session.lockAt < min ? session.lockAt : min),
        sessions[0].lockAt,
      )
      const enqueued = await dispatch.enqueue(
        tx,
        {
          template: SZSP_LOCK_DUE_TEMPLATE,
          params: {
            level,
            periodFrom: dates[0],
            periodTo: dates[dates.length - 1],
            firstLockAt: firstLock.toISOString(),
            timeZone,
            teams: digest.teams,
          },
          recipients,
          source: { module: 'activities', type: 'activities:occurrence', id: digest.occurrenceIds[0] },
          idempotencyKey: szspLockReminderKey(personId, digest.occurrenceIds),
          actor: { userId: null, actingRole: 'system' },
        },
        { ...context, em: tx },
      )
      if (enqueued.created) created.push(enqueued.dispatchId)
    }
    await tx.execute(
      `update "activities_occurrences" set "szsp_lock_reminded_at" = ? where "tenant_id" = ? and "organization_id" = ? and "id" in (${current.map(() => '?').join(', ')})`,
      [now, scope.tenantId, scope.organizationId, ...current.map((entry) => entry.occurrenceId)],
    )
    return created
  })
}
