// The outline part of the hourly `activities:szsp-deadline-reminders` job for one club (SZSP copy view spec REQ-SZ10,
// DD-SZ10, DD-SZ13, Q-SZ07; #1023). At bronze, silver and gold SZSP takes a session's outline until 3 h before its
// start. From 24 h before that deadline, every planned session of a school team that has no outline in Vereino — its
// own copy or its series' outline, asked through the optional `trainingOutlinePresence` resolver of `training` — is
// reminded about once: the group's coaches and assistants on the session's day and the section's coordinators (the club
// administrators when it has none) get one digest per person and run through the foundation dispatch, in the app and
// by e-mail. Under a club-wide advisory lock the due sessions are re-read, the digests queued and
// `szsp_outline_reminded_at` set in one transaction; the key `szsp-outline:{personId}:{hash of the session ids}`
// guards the dispatch too. Green level, or a club without `training`, sends nothing. Team names and times only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { calendarDateInZone, type CalendarDate } from '@vereino/core'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import { Occurrence } from '../data/entities'
import { SZSP_OUTLINE_DUE_TEMPLATE } from '../emails/templates'
import { unstaffedWarningRecipients } from '../lib/substitutions'
import type { SzspLevel } from '../lib/szsp'
import { szspOutlineReminderKey } from '../lib/szsp-fingerprint'
import {
  szspOutlineDeadlineAt,
  szspOutlineDigests,
  szspOutlineReminderDue,
  szspOutlineReminderWindow,
  type SzspOutlineSessionEntry,
} from '../lib/szsp-outline'
import { coachNeededHandlerIds, rosterOn, type ActivitiesScope } from './directory'

/** The DI token of the optional outline presence resolver (`training`, DD-SZ13). */
export const TRAINING_OUTLINE_PRESENCE = 'trainingOutlinePresence'

/** The contract `training` registers: the sessions among `sessions` that have an outline of their own or a series one. */
export type TrainingOutlinePresence = {
  withOutline(
    scope: ActivitiesScope,
    sessions: readonly { occurrenceId: string; activityId: string }[],
  ): Promise<ReadonlySet<string>>
}

const FOUNDATION_DISPATCH = 'foundationDispatch'

export type SzspOutlineCounts = {
  /** Sessions whose outline reminder was due this run (no outline). */
  outlineSessions: number
  /** Outline digests sent now (or, in a dry run, due and not sent before). */
  outlineReminded: number
}

type School = { level: SzspLevel; timeZone: string }

/** The planned school sessions in the outline window at `now` that have no outline, by start. */
async function dueSessions(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  level: SzspLevel,
  teamIds: readonly string[],
  now: Date,
): Promise<Occurrence[]> {
  const window = szspOutlineReminderWindow(level, now)
  if (window === null || teamIds.length === 0) return []
  const rows = await em.find(
    Occurrence,
    {
      ...scope,
      groupId: { $in: [...teamIds] },
      deletedAt: null,
      status: 'planned',
      szspOutlineRemindedAt: null,
      startAt: { $gt: window.after, $lte: window.until },
    },
    { orderBy: { startAt: 'asc', id: 'asc' } },
  )
  const due = rows.filter((row) => szspOutlineReminderDue(level, row, now))
  if (due.length === 0) return []
  const presence = ctx.container.resolve<TrainingOutlinePresence>(TRAINING_OUTLINE_PRESENCE)
  const withOutline = await presence.withOutline(
    scope,
    due.map((row) => ({ occurrenceId: row.id, activityId: row.activityId })),
  )
  return due.filter((row) => !withOutline.has(row.id))
}

/** Each due session with its team name, recipients and the group's leaders of the day. */
async function withRecipients(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  sessions: readonly Occurrence[],
  teams: ReadonlyMap<string, { name: string }>,
  today: CalendarDate,
): Promise<SzspOutlineSessionEntry[]> {
  const coordinators = new Map<string, string[]>()
  const result: SzspOutlineSessionEntry[] = []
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
      startAt: session.startAt,
      endAt: session.endAt,
      recipientIds: unstaffedWarningRecipients(coordinatorIds, roster),
      leaderIds: unstaffedWarningRecipients([], roster),
    })
  }
  return result
}

/**
 * Runs the outline part for one club at `now` with its level and school teams; with `dryRun` only counts. Green level
 * and a club without `training` registered return zeros at once.
 */
export async function runSzspOutlineReminders(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  school: School,
  teams: ReadonlyMap<string, { name: string }>,
  options: { now: Date; dryRun: boolean },
): Promise<SzspOutlineCounts> {
  const counts: SzspOutlineCounts = { outlineSessions: 0, outlineReminded: 0 }
  if (!ctx.container.hasRegistration(TRAINING_OUTLINE_PRESENCE)) return counts
  const { now } = options
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const due = await dueSessions(ctx, em, scope, school.level, [...teams.keys()], now)
  counts.outlineSessions = due.length
  if (due.length === 0) return counts
  const today = calendarDateInZone(now, school.timeZone)
  const entries = await withRecipients(ctx, em, scope, due, teams, today)
  const dispatch = ctx.container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  if (options.dryRun) {
    const keys = [...szspOutlineDigests(entries)].map(([personId, digest]) =>
      szspOutlineReminderKey(
        personId,
        digest.sessions.map((session) => session.occurrenceId),
      ),
    )
    const used = await dispatch.existingKeys(keys, scope)
    counts.outlineReminded = keys.filter((key) => !used.has(key)).length
    return counts
  }
  const dispatchIds = await remindLocked(ctx, scope, school, entries, now)
  for (const dispatchId of dispatchIds) await dispatch.publish(dispatchId, scope)
  counts.outlineReminded = dispatchIds.length
  return counts
}

/**
 * Under the club's advisory lock: re-reads which of `entries` are still due, queues one digest per recipient and
 * stamps `szsp_outline_reminded_at` (without `updated_at`, DD-SZ08), all in one transaction. Returns the new dispatches.
 */
async function remindLocked(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  school: School,
  entries: readonly SzspOutlineSessionEntry[],
  now: Date,
): Promise<string[]> {
  const container = ctx.container
  const context = { container, ...scope, scope: [{ kind: 'system_job' as const }] }
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const em = container.resolve<EntityManager>('em').fork()
  return em.transactional(async (tx) => {
    await tx.execute(`select pg_advisory_xact_lock(hashtext('vereino.szsp-outline-reminders:' || ?))`, [
      scope.organizationId,
    ])
    const still = await tx.find(
      Occurrence,
      {
        ...scope,
        id: { $in: entries.map((entry) => entry.occurrenceId) },
        deletedAt: null,
        status: 'planned',
        szspOutlineRemindedAt: null,
      },
      { fields: ['id'] },
    )
    const stillIds = new Set(still.map((row) => row.id))
    const current = entries.filter((entry) => stillIds.has(entry.occurrenceId))
    if (current.length === 0) return []
    const created: string[] = []
    for (const [personId, digest] of szspOutlineDigests(current)) {
      const audience = await resolveMembers([{ personId, reason: 'direct' as const }], { ...context, em: tx })
      const recipients = audience.recipients.filter((recipient) => recipient.channels.length > 0)
      if (recipients.length === 0) continue
      const occurrenceIds = digest.sessions.map((session) => session.occurrenceId)
      const enqueued = await dispatch.enqueue(
        tx,
        {
          template: SZSP_OUTLINE_DUE_TEMPLATE,
          params: {
            level: school.level,
            timeZone: school.timeZone,
            perspective: digest.leadsFirst ? 'coach' : 'coordinator',
            sessions: digest.sessions.map((session) => ({
              occurrenceId: session.occurrenceId,
              groupId: session.groupId,
              team: session.team,
              startAt: session.startAt.toISOString(),
              endAt: session.endAt.toISOString(),
              deadlineAt: (szspOutlineDeadlineAt(school.level, session.startAt) as Date).toISOString(),
            })),
          },
          recipients,
          source: { module: 'activities', type: 'activities:occurrence', id: occurrenceIds[0] },
          idempotencyKey: szspOutlineReminderKey(personId, occurrenceIds),
          actor: { userId: null, actingRole: 'system' },
        },
        { ...context, em: tx },
      )
      if (enqueued.created) created.push(enqueued.dispatchId)
    }
    await tx.execute(
      `update "activities_occurrences" set "szsp_outline_reminded_at" = ? where "tenant_id" = ? and "organization_id" = ? and "id" in (${current.map(() => '?').join(', ')})`,
      [now, scope.tenantId, scope.organizationId, ...current.map((entry) => entry.occurrenceId)],
    )
    return created
  })
}
