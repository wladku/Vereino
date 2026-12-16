// `activities.absence_notice.create|update|end|withdraw` and the job `activities.absence_notice.apply_open` (absence
// notices spec *API, Command, and Error Contracts*, *Applying*, *Un-applying*, DD-AN02, DD-AN03, DD-AN04, DD-AN07,
// DD-AN10; D-059; phase 1, #1420):
// - the person (adult, or a ward with an own account), a guardian, a coach of one of the person's groups, the section's
//   coordinator or the club administrator reports a notice for one session, a range of days or until further notice;
// - writing a notice applies it in the same transaction: each covered session (planned, not started, of a group the
//   person is a participant of) gets the person's "no" through `writeDeclaration` — the roster check, the policy for a
//   minor declaring for themself (a `guardian_only` session is skipped), the declaration events — linked by
//   `absence_notice_id`; a later answer of someone else is never overwritten (DD-AN07);
// - changing, ending ("back from") or withdrawing it un-applies the future sessions it no longer covers, only where the
//   row still holds its declaration; past sessions keep theirs;
// - the job re-applies the open notices of a club after sessions appear or move and after a person joins a group
//   (`subscribers/apply-absence-notices-*.ts`), and every day as a safety net (`activities:absence-notices-daily`);
// - the daily job `activities.absence_notice.daily` asks reporters about the expected return and clears the category
//   and the note after retention (`services/absence-notices-daily.ts`; phase 2, #1421).
// Events carry ids only. A write is not undoable: the correction is withdrawing or changing the notice.
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { isCrudHttpError, notFound } from '@open-mercato/shared/lib/crud/errors'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { z } from 'zod'
import type { ActingRole, CalendarDate } from '@vereino/core'
import {
  authorizeScoped,
  foundationErrors,
  prefetchSessionScope,
  trustedScopeOf,
  type AuthorizeScopedSpec,
  type PrefetchedSessionScope,
  type TargetLock,
  type TrustedScope,
} from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { AbsenceNotice, Attendance, Occurrence } from '../data/entities'
import {
  absenceNoticeApplyOpenSchema,
  absenceNoticeCreateSchema,
  absenceNoticeEndSchema,
  absenceNoticeUpdateSchema,
  absenceNoticeWithdrawSchema,
  absenceNoticesDailySchema,
} from '../data/validators'
import {
  ABSENCE_NOTE_MAX,
  applyDecision,
  endedOn,
  noticeDatesProblem,
  noticeSource,
  reportedAsFor,
  unapplies,
  type AbsenceCategory,
  type AbsenceNoticeKind,
  type AbsenceNoticeStatus,
  type AbsenceReportedAs,
} from '../lib/absence-notices'
import {
  ABSENCE_NOTICE_RESOURCE_KIND,
  NOTICE_KINDS,
  isStaffRole,
  noticeSessions,
  noticeTargets,
  noticeWindow,
  pickNoticeTarget,
  sessionDate,
  type NoticeWindow,
} from '../services/absence-notices'
import { runAbsenceNoticesDaily, type AbsenceNoticesDailyCounts } from '../services/absence-notices-daily'
import { clubClock, findPersons } from '../services/directory'
import { assertStaffMayDeclare, emitDeclared, writeDeclaration, type GuardianNotice } from './attendance'
import {
  activitiesLog,
  emitAfterCommit,
  inWriteTransaction,
  selfPersonId,
  type ActivitiesCommandResult,
} from './shared'

const logger = createLogger('activities').child({ component: 'absence-notices' })

/** At most this many notices of one person in 24 hours (spec *Abuse and failure modes*). */
export const NOTICES_PER_PERSON_PER_DAY = 20

type Scope = { tenantId: string; organizationId: string }

export type AbsenceNoticeSnapshot = {
  id: string
  personId: string
  reportedAs: AbsenceReportedAs
  kind: AbsenceNoticeKind
  occurrenceId: string | null
  startsOn: string
  endsOn: string | null
  expectedReturnOn: string | null
  category: AbsenceCategory | null
  /** Never the note itself (the action log is no place for health data). */
  hasNote: boolean
  status: AbsenceNoticeStatus
  updatedAt: string
}

export function absenceNoticeSnapshot(row: AbsenceNotice): AbsenceNoticeSnapshot {
  return {
    id: row.id,
    personId: row.personId,
    reportedAs: row.reportedAs,
    kind: row.kind,
    occurrenceId: row.occurrenceId ?? null,
    startsOn: row.startsOn,
    endsOn: row.endsOn ?? null,
    expectedReturnOn: row.expectedReturnOn ?? null,
    category: row.category ?? null,
    hasNote: typeof row.note === 'string' && row.note.length > 0,
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
  }
}

type ChangedRow = { row: Attendance; guardianNotice: GuardianNotice }

export type AbsenceNoticeEvent = 'created' | 'updated' | 'ended' | 'withdrawn'

export type AbsenceNoticeCommandResult = ActivitiesCommandResult<AbsenceNotice, AbsenceNoticeSnapshot> & {
  event: AbsenceNoticeEvent
  /** The sessions whose declaration the notice holds after the write. */
  coveredSessions: string[]
  /** Sessions in the range that had already started (skipped). */
  skippedStarted: string[]
  changed: ChangedRow[]
}

// --- Applying and un-applying ---

/** Declaration refusals that skip one session instead of failing the notice (a race, a `guardian_only` policy). */
const SKIPPED_CODES: ReadonlySet<string> = new Set([
  'declaration_guardian_only',
  'declaration_not_participant',
  'declaration_closed',
  'occurrence_not_planned',
])

function skippable(error: unknown): boolean {
  if (!isCrudHttpError(error)) return false
  const code = (error.body as { code?: unknown }).code
  return typeof code === 'string' && SKIPPED_CODES.has(code)
}

/**
 * Applies a notice in the caller's transaction (spec *Applying*): writes or keeps the "no" of every covered session.
 * `actingRole` decides the policy outcome (a minor's own notice follows the club's policy, DD-AN10); the staff feature
 * check was done once by the caller.
 */
async function applyNotice(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  notice: AbsenceNotice,
  actingRole: ActingRole,
  now: Date,
): Promise<{ coveredSessions: string[]; skippedStarted: string[]; changed: ChangedRow[] }> {
  const scope: Scope = { tenantId: notice.tenantId, organizationId: notice.organizationId }
  const { covered, skippedStarted } = await noticeSessions(
    ctx,
    em,
    scope,
    {
      personId: notice.personId,
      kind: notice.kind,
      occurrenceId: notice.occurrenceId ?? null,
      startsOn: notice.startsOn,
      endsOn: notice.endsOn ?? null,
    },
    now,
  )
  const result = {
    coveredSessions: [] as string[],
    skippedStarted: skippedStarted.map((row) => row.id),
    changed: [] as ChangedRow[],
  }
  if (covered.length === 0) return result
  const rows = await em.find(Attendance, {
    ...scope,
    personId: notice.personId,
    occurrenceId: { $in: covered.map((row) => row.id) },
    deletedAt: null,
  })
  const byOccurrence = new Map(rows.map((row) => [row.occurrenceId, row]))
  for (const occurrence of covered) {
    const row = byOccurrence.get(occurrence.id)
    const decision = applyDecision(
      row
        ? {
            declared: row.declared,
            declaredAt: row.declaredAt ?? null,
            absenceNoticeId: row.absenceNoticeId ?? null,
            actual: row.actual ?? null,
          }
        : null,
      notice.id,
      notice.createdAt,
    )
    if (decision === 'skip') continue
    if (decision === 'keep') {
      result.coveredSessions.push(occurrence.id)
      continue
    }
    try {
      const written = await writeDeclaration(ctx, em, {
        occurrence,
        personId: notice.personId,
        declared: 'no',
        actingRole,
        declaredByPersonId: notice.reportedByPersonId ?? null,
        source: noticeSource(notice.reportedAs),
        now,
        notice: { id: notice.id, trusted: true },
      })
      result.coveredSessions.push(occurrence.id)
      result.changed.push({ row: written.entity, guardianNotice: written.guardianNotice })
    } catch (error: unknown) {
      if (!skippable(error)) throw error
    }
  }
  return result
}

/**
 * Un-applies a notice in the caller's transaction (spec *Un-applying*): every future, planned session whose row still
 * holds the notice's declaration and that `stillCovered` no longer keeps goes back to no answer.
 */
async function unapplyNotice(
  em: EntityManager,
  notice: AbsenceNotice,
  stillCovered: (occurrence: Occurrence) => boolean,
  now: Date,
): Promise<ChangedRow[]> {
  const scope: Scope = { tenantId: notice.tenantId, organizationId: notice.organizationId }
  const rows = await em.find(Attendance, { ...scope, absenceNoticeId: notice.id, deletedAt: null })
  if (rows.length === 0) return []
  const occurrences = await em.find(Occurrence, {
    ...scope,
    id: { $in: [...new Set(rows.map((row) => row.occurrenceId))] },
  })
  const byId = new Map(occurrences.map((row) => [row.id, row]))
  const changed: ChangedRow[] = []
  for (const row of rows) {
    const occurrence = byId.get(row.occurrenceId)
    if (!occurrence || occurrence.deletedAt || occurrence.status !== 'planned') continue
    if (occurrence.startAt.getTime() <= now.getTime() || stillCovered(occurrence)) continue
    if (
      !unapplies(
        {
          declared: row.declared,
          declaredAt: row.declaredAt ?? null,
          absenceNoticeId: row.absenceNoticeId ?? null,
          actual: row.actual ?? null,
        },
        notice.id,
      )
    ) {
      continue
    }
    row.declared = 'unknown'
    row.declaredByPersonId = null
    row.declaredAt = null
    row.declarationStatus = 'final'
    row.pendingUntil = null
    row.timeoutOutcome = null
    row.guardianDecidedAt = null
    row.absenceNoticeId = null
    row.source = 'app'
    row.updatedAt = now
    changed.push({ row, guardianNotice: null })
  }
  return changed
}

// --- Validation ---

type NoticeInput = {
  kind: AbsenceNoticeKind
  occurrenceId?: string | null
  startsOn?: CalendarDate
  endsOn?: CalendarDate | null
  expectedReturnOn?: CalendarDate | null
}

type NoticeDates = {
  kind: AbsenceNoticeKind
  occurrenceId: string | null
  startsOn: CalendarDate
  endsOn: CalendarDate | null
  expectedReturnOn: CalendarDate | null
  /** The one session of a `session` notice. */
  occurrence: Occurrence | null
}

/** The dates of a notice: a `session` notice takes its session's date (404 for an unknown session). */
async function resolveDates(em: EntityManager, scope: Scope, input: NoticeInput): Promise<NoticeDates> {
  if (input.kind === 'session') {
    const occurrence = input.occurrenceId
      ? await em.findOne(Occurrence, { id: input.occurrenceId, ...scope, deletedAt: null })
      : null
    if (!input.occurrenceId) return activitiesErrors.throw('activities_absence_notice_invalid_range')
    if (!occurrence) throw notFound('Not found')
    return {
      kind: 'session',
      occurrenceId: occurrence.id,
      startsOn: occurrence.occurrenceDate,
      endsOn: occurrence.occurrenceDate,
      expectedReturnOn: null,
      occurrence,
    }
  }
  if (!input.startsOn) return activitiesErrors.throw('activities_absence_notice_invalid_range')
  return {
    kind: input.kind,
    occurrenceId: null,
    startsOn: input.startsOn,
    endsOn: input.endsOn ?? null,
    expectedReturnOn: input.expectedReturnOn ?? null,
    occurrence: null,
  }
}

/** The dates (422 `…_invalid_range` / `…_past_start`) and the note (422 `…_note_too_long`). */
async function assertNoticeValid(
  dates: NoticeDates,
  texts: readonly (string | null | undefined)[],
  today: CalendarDate,
  now: Date,
  keepsStart: boolean,
): Promise<void> {
  if (texts.some((text) => typeof text === 'string' && text.length > ABSENCE_NOTE_MAX)) {
    await activitiesErrors.throw('activities_absence_notice_note_too_long', { max: ABSENCE_NOTE_MAX })
  }
  const problem = noticeDatesProblem(dates, today, keepsStart)
  if (problem === 'past_start') await activitiesErrors.throw('activities_absence_notice_past_start')
  if (problem === 'invalid_range') await activitiesErrors.throw('activities_absence_notice_invalid_range')
  // DD-AN03: a one-session notice for a session that has already started is backdating.
  if (!keepsStart && dates.occurrence && dates.occurrence.startAt.getTime() <= now.getTime()) {
    await activitiesErrors.throw('activities_absence_notice_past_start')
  }
}

function textOrNull(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

// --- Authorization ---

async function requireTrusted(ctx: CommandRuntimeContext): Promise<TrustedScope> {
  const trusted = trustedScopeOf(ctx)
  if (!trusted) return foundationErrors.throw('scope_denied')
  return trusted
}

/**
 * The scope check of a notice write: the person target (self, guardian, administrator), else a target per group the
 * person is a participant of in the window (coach, coordinator); staff also need `activities.coach`.
 */
async function authorizeNotice<TSchema extends z.ZodType>(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  spec: {
    input: TSchema
    rawInput: unknown
    personId: string
    window: NoticeWindow
    loadTarget?: (em: EntityManager, lock: TargetLock) => Promise<AbsenceNotice | null>
    expectedUpdatedAt?: (parsed: z.output<TSchema>) => string | null | undefined
  },
  sessionScope: PrefetchedSessionScope | null,
) {
  const trusted = await requireTrusted(ctx)
  const targets = await noticeTargets(ctx, trusted, spec.personId, spec.window, em)
  const target = pickNoticeTarget(sessionScope?.scope ?? [], targets)
  const loadTarget = spec.loadTarget
  const scopedSpec: AuthorizeScopedSpec<TSchema, AbsenceNotice> = {
    input: spec.input,
    resourceKind: ABSENCE_NOTICE_RESOURCE_KIND,
    allowedKinds: NOTICE_KINDS,
    resolveTarget: () => target,
    lock: loadTarget ? 'updated_at' : 'none',
  }
  if (loadTarget) scopedSpec.loadTarget = (_parsed, txEm, lock) => loadTarget(txEm, lock)
  if (spec.expectedUpdatedAt) scopedSpec.expectedUpdatedAt = spec.expectedUpdatedAt
  const authorized = await authorizeScoped(scopedSpec, spec.rawInput, ctx, em, { sessionScope })
  if (isStaffRole(authorized.actingRole)) await assertStaffMayDeclare(ctx, em, authorized.actingRole, trusted)
  return authorized
}

/** Loads a live notice of the trusted club before the scope check (404 for an unknown id or another club's). */
async function existingNotice(ctx: CommandRuntimeContext, em: EntityManager, id: string): Promise<AbsenceNotice> {
  const trusted = await requireTrusted(ctx)
  const row = await em.findOne(AbsenceNotice, { id, ...trusted, deletedAt: null })
  if (!row) throw notFound('Not found')
  return row
}

function lockNotice(ctx: CommandRuntimeContext, id: string) {
  return async (em: EntityManager, lock: TargetLock) =>
    em.findOne(AbsenceNotice, { id, ...(await requireTrusted(ctx)), deletedAt: null }, lock)
}

async function assertActive(row: AbsenceNotice): Promise<void> {
  if (row.status !== 'active') await activitiesErrors.throw('activities_absence_notice_closed', { status: row.status })
}

// --- Events and log ---

async function emitNoticeEvents(result: AbsenceNoticeCommandResult, actorUserId: string | null): Promise<void> {
  const notice = result.entity
  const scope = { tenantId: notice.tenantId, organizationId: notice.organizationId }
  await emitAfterCommit(`activities.absence_notice.${result.event}`, scope, {
    id: notice.id,
    personId: notice.personId,
    occurrenceIds: result.coveredSessions,
    actorUserId,
  })
  for (const { row, guardianNotice } of result.changed) {
    await emitDeclared(row, result.actingRole, guardianNotice, actorUserId)
  }
}

function noticeLog(labelKey: string, fallback: string) {
  return async ({ result }: { result: AbsenceNoticeCommandResult }) => ({
    ...(await activitiesLog({
      result,
      resourceKind: ABSENCE_NOTICE_RESOURCE_KIND,
      labelKey,
      fallback,
      after: absenceNoticeSnapshot(result.entity),
      context: {
        coveredSessions: result.coveredSessions.length,
        skippedStarted: result.skippedStarted.length,
        changedDeclarations: result.changed.length,
      },
    })),
    // No redo input: the raw input holds the free-text note of an absence (#1664).
    replayable: false,
  })
}

// --- Commands ---

const createCommand: CommandHandler<Record<string, unknown>, AbsenceNoticeCommandResult> = {
  id: 'activities.absence_notice.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const now = new Date()
    const input = absenceNoticeCreateSchema.parse(rawInput)
    const sessionScope = await prefetchSessionScope(ctx)
    const result = await inWriteTransaction(ctx, 'activities.absence_notice.create', async (em) => {
      const trusted = await requireTrusted(ctx)
      // A person of another club answers like an unknown one (D-034), before any grant is read.
      if (!(await findPersons(ctx.container, trusted, [input.personId], em)).has(input.personId)) {
        throw notFound('Not found')
      }
      const dates = await resolveDates(em, trusted, input)
      const authorized = await authorizeNotice(
        ctx,
        em,
        { input: absenceNoticeCreateSchema, rawInput, personId: input.personId, window: noticeWindow(dates) },
        sessionScope,
      )
      const { today } = await clubClock(ctx.container, trusted, now, em)
      await assertNoticeValid(dates, [input.note], today, now, false)
      const recent = await em.count(AbsenceNotice, {
        ...trusted,
        personId: input.personId,
        createdAt: { $gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
      })
      if (recent >= NOTICES_PER_PERSON_PER_DAY) {
        await activitiesErrors.throw('activities_absence_notice_rate_limited')
      }
      const notice = em.create(AbsenceNotice, {
        id: randomUUID(),
        ...trusted,
        personId: input.personId,
        reportedByPersonId: selfPersonId(authorized.scope),
        reportedAs: reportedAsFor(authorized.actingRole),
        kind: dates.kind,
        occurrenceId: dates.occurrenceId,
        startsOn: dates.startsOn,
        endsOn: dates.endsOn,
        expectedReturnOn: dates.expectedReturnOn,
        category: input.category,
        note: textOrNull(input.note),
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      em.persist(notice)
      const applied = await applyNotice(ctx, em, notice, authorized.actingRole, now)
      if (dates.kind === 'session' && applied.coveredSessions.length === 0 && applied.skippedStarted.length === 0) {
        // A one-session notice for a session the person does not take part in.
        await activitiesErrors.throw('declaration_not_participant')
      }
      return {
        entity: notice,
        actingRole: authorized.actingRole,
        before: null,
        event: 'created' as const,
        ...applied,
      }
    })
    await emitNoticeEvents(result, ctx.auth?.sub ?? null)
    return result
  },
  buildLog: noticeLog('activities.audit.absenceNotice.create', 'Report an absence'),
}

const updateCommand: CommandHandler<Record<string, unknown>, AbsenceNoticeCommandResult> = {
  id: 'activities.absence_notice.update',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const now = new Date()
    const input = absenceNoticeUpdateSchema.parse(rawInput)
    const sessionScope = await prefetchSessionScope(ctx)
    const result = await inWriteTransaction(ctx, 'activities.absence_notice.update', async (em) => {
      const trusted = await requireTrusted(ctx)
      const existing = await existingNotice(ctx, em, input.id)
      const authorized = await authorizeNotice(
        ctx,
        em,
        {
          input: absenceNoticeUpdateSchema,
          rawInput,
          personId: existing.personId,
          window: noticeWindow(existing),
          loadTarget: lockNotice(ctx, input.id),
          expectedUpdatedAt: (parsed) => parsed.updatedAt,
        },
        sessionScope,
      )
      const notice = authorized.entity as AbsenceNotice
      await assertActive(notice)
      const before = absenceNoticeSnapshot(notice)
      const dates = await resolveDates(em, trusted, input)
      const { today } = await clubClock(ctx.container, trusted, now, em)
      await assertNoticeValid(dates, [input.note], today, now, dates.startsOn === notice.startsOn)
      notice.kind = dates.kind
      notice.occurrenceId = dates.occurrenceId
      notice.startsOn = dates.startsOn
      notice.endsOn = dates.endsOn
      notice.expectedReturnOn = dates.expectedReturnOn
      notice.category = input.category
      if (input.note !== undefined) notice.note = textOrNull(input.note)
      notice.updatedAt = now
      const next = await noticeSessions(
        ctx,
        em,
        trusted,
        {
          personId: notice.personId,
          kind: notice.kind,
          occurrenceId: notice.occurrenceId ?? null,
          startsOn: notice.startsOn,
          endsOn: notice.endsOn ?? null,
        },
        now,
      )
      const keep = new Set(next.covered.map((row) => row.id))
      const unapplied = await unapplyNotice(em, notice, (occurrence) => keep.has(occurrence.id), now)
      const applied = await applyNotice(ctx, em, notice, authorized.actingRole, now)
      return {
        entity: notice,
        actingRole: authorized.actingRole,
        before,
        event: 'updated' as const,
        ...applied,
        changed: [...unapplied, ...applied.changed],
      }
    })
    await emitNoticeEvents(result, ctx.auth?.sub ?? null)
    return result
  },
  buildLog: noticeLog('activities.audit.absenceNotice.update', 'Change an absence notice'),
}

const endCommand: CommandHandler<Record<string, unknown>, AbsenceNoticeCommandResult> = {
  id: 'activities.absence_notice.end',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const now = new Date()
    const input = absenceNoticeEndSchema.parse(rawInput)
    const sessionScope = await prefetchSessionScope(ctx)
    const result = await inWriteTransaction(ctx, 'activities.absence_notice.end', async (em) => {
      const trusted = await requireTrusted(ctx)
      const existing = await existingNotice(ctx, em, input.id)
      const authorized = await authorizeNotice(
        ctx,
        em,
        {
          input: absenceNoticeEndSchema,
          rawInput,
          personId: existing.personId,
          window: noticeWindow(existing),
          loadTarget: lockNotice(ctx, input.id),
          expectedUpdatedAt: (parsed) => parsed.updatedAt,
        },
        sessionScope,
      )
      const notice = authorized.entity as AbsenceNotice
      await assertActive(notice)
      const before = absenceNoticeSnapshot(notice)
      const { today, timeZone } = await clubClock(ctx.container, trusted, now, em)
      const endsOn = endedOn({ startsOn: notice.startsOn, endsOn: notice.endsOn ?? null }, input.backOn ?? today)
      if (endsOn === null) return activitiesErrors.throw('activities_absence_notice_invalid_range')
      notice.endsOn = endsOn
      notice.status = 'ended'
      notice.closedAt = now
      notice.closedByPersonId = selfPersonId(authorized.scope)
      notice.updatedAt = now
      const changed = await unapplyNotice(
        em,
        notice,
        (occurrence) => notice.kind !== 'session' && sessionDate(occurrence, timeZone) <= endsOn,
        now,
      )
      const covered = await em.find(
        Attendance,
        { ...trusted, absenceNoticeId: notice.id, deletedAt: null },
        { fields: ['occurrenceId'] },
      )
      return {
        entity: notice,
        actingRole: authorized.actingRole,
        before,
        event: 'ended' as const,
        coveredSessions: covered
          .map((row) => row.occurrenceId)
          .filter((id) => !changed.some((c) => c.row.occurrenceId === id)),
        skippedStarted: [],
        changed,
      }
    })
    await emitNoticeEvents(result, ctx.auth?.sub ?? null)
    return result
  },
  buildLog: noticeLog('activities.audit.absenceNotice.end', 'End an absence notice'),
}

const withdrawCommand: CommandHandler<Record<string, unknown>, AbsenceNoticeCommandResult> = {
  id: 'activities.absence_notice.withdraw',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const now = new Date()
    const input = absenceNoticeWithdrawSchema.parse(rawInput)
    const sessionScope = await prefetchSessionScope(ctx)
    const result = await inWriteTransaction(ctx, 'activities.absence_notice.withdraw', async (em) => {
      const existing = await existingNotice(ctx, em, input.id)
      const authorized = await authorizeNotice(
        ctx,
        em,
        {
          input: absenceNoticeWithdrawSchema,
          rawInput,
          personId: existing.personId,
          window: noticeWindow(existing),
          loadTarget: lockNotice(ctx, input.id),
          expectedUpdatedAt: (parsed) => parsed.updatedAt,
        },
        sessionScope,
      )
      const notice = authorized.entity as AbsenceNotice
      await assertActive(notice)
      if (typeof input.reason === 'string' && input.reason.length > ABSENCE_NOTE_MAX) {
        await activitiesErrors.throw('activities_absence_notice_note_too_long', { max: ABSENCE_NOTE_MAX })
      }
      const before = absenceNoticeSnapshot(notice)
      notice.status = 'withdrawn'
      notice.closedAt = now
      notice.closedByPersonId = selfPersonId(authorized.scope)
      notice.closeReason = textOrNull(input.reason)
      notice.updatedAt = now
      const changed = await unapplyNotice(em, notice, () => false, now)
      return {
        entity: notice,
        actingRole: authorized.actingRole,
        before,
        event: 'withdrawn' as const,
        coveredSessions: [],
        skippedStarted: [],
        changed,
      }
    })
    await emitNoticeEvents(result, ctx.auth?.sub ?? null)
    return result
  },
  buildLog: noticeLog('activities.audit.absenceNotice.withdraw', 'Withdraw an absence notice'),
}

// --- The job: re-apply open notices ---

export type ApplyOpenResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  counts: { notices: number; applied: number; unapplied: number; failed: number }
}

/**
 * The role a notice is re-applied in without a session: the person's own notice keeps the policy for a minor
 * (DD-AN10), any other is final like a guardian's.
 */
function replayRole(reportedAs: AbsenceReportedAs): ActingRole {
  return reportedAs === 'self' ? 'self' : 'guardian'
}

const applyOpenCommand: CommandHandler<Record<string, unknown>, ApplyOpenResult> = {
  id: 'activities.absence_notice.apply_open',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.absence_notice.apply_open.authorize', (em) =>
      authorizeScoped(
        {
          input: absenceNoticeApplyOpenSchema,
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
    const scope: Scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
    const now = new Date()
    const counts = { notices: 0, applied: 0, unapplied: 0, failed: 0 }
    const reader = ctx.container.resolve<EntityManager>('em').fork()
    const { today } = await clubClock(ctx.container, scope, now, reader)
    const notices = await reader.find(
      AbsenceNotice,
      {
        ...scope,
        deletedAt: null,
        status: 'active',
        $or: [{ endsOn: null }, { endsOn: { $gte: today } }],
        ...(authorized.parsed.personId ? { personId: authorized.parsed.personId } : {}),
      },
      { fields: ['id'], orderBy: { createdAt: 'asc', id: 'asc' } },
    )
    const changedRows: ChangedRow[] = []
    for (const { id } of notices) {
      try {
        const changed = await inWriteTransaction(ctx, 'activities.absence_notice.apply_open', async (em) => {
          const notice = await em.findOne(
            AbsenceNotice,
            { id, ...scope, deletedAt: null, status: 'active' },
            { lockMode: LockMode.PESSIMISTIC_WRITE },
          )
          if (!notice) return { applied: [] as ChangedRow[], unapplied: [] as ChangedRow[] }
          const next = await noticeSessions(
            ctx,
            em,
            scope,
            {
              personId: notice.personId,
              kind: notice.kind,
              occurrenceId: notice.occurrenceId ?? null,
              startsOn: notice.startsOn,
              endsOn: notice.endsOn ?? null,
            },
            now,
          )
          const keep = new Set(next.covered.map((row) => row.id))
          const unapplied = await unapplyNotice(em, notice, (occurrence) => keep.has(occurrence.id), now)
          const applied = await applyNotice(ctx, em, notice, replayRole(notice.reportedAs), now)
          return { applied: applied.changed, unapplied }
        })
        counts.notices += 1
        counts.applied += changed.applied.length
        counts.unapplied += changed.unapplied.length
        changedRows.push(...changed.applied, ...changed.unapplied)
      } catch (error: unknown) {
        counts.failed += 1
        logger.warn('Re-applying an absence notice failed; the next trigger retries it', { ...scope, id, err: error })
      }
    }
    for (const { row, guardianNotice } of changedRows) await emitDeclared(row, 'system', guardianNotice, null)
    return { ...scope, actingRole: authorized.actingRole, counts }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.absenceNotice.applyOpen', 'Re-apply open absence notices'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, ...result.counts },
    }
  },
}

// --- The daily job: return checks and retention ---

export type AbsenceNoticesDailyResult = {
  tenantId: string
  organizationId: string
  actingRole: ActingRole
  now: string
  dryRun: boolean
  counts: AbsenceNoticesDailyCounts
}

const dailyCommand: CommandHandler<Record<string, unknown>, AbsenceNoticesDailyResult> = {
  id: 'activities.absence_notice.daily',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const authorized = await inWriteTransaction(ctx, 'activities.absence_notice.daily.authorize', (em) =>
      authorizeScoped(
        {
          input: absenceNoticesDailySchema,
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
    const scope: Scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
    const now = authorized.parsed.now ? new Date(authorized.parsed.now) : new Date()
    const dryRun = authorized.parsed.dryRun === true
    const counts = await runAbsenceNoticesDaily(ctx.container, scope, { now, dryRun })
    logger.info('Absence notices daily run finished', { ...scope, now: now.toISOString(), dryRun, ...counts })
    return { ...scope, actingRole: authorized.actingRole, now: now.toISOString(), dryRun, counts }
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('activities.audit.absenceNotice.daily', 'Absence notices: return checks and retention'),
      resourceKind: 'activities.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { actingRole: result.actingRole, now: result.now, dryRun: result.dryRun, ...result.counts },
    }
  },
}

registerCommand(createCommand)
registerCommand(updateCommand)
registerCommand(endCommand)
registerCommand(withdrawCommand)
registerCommand(applyOpenCommand)
registerCommand(dailyCommand)
