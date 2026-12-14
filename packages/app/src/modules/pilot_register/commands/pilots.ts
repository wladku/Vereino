// Commands of the pilot register (pilot register spec *API, Command, and Error Contracts*, *Audit*; REQ-PR01…REQ-PR05;
// #993). Every command writes only rows of the operator scope (`VEREINO_OPERATOR_*`) and logs there, so a club's own
// audit log never shows a register entry and the operator's history is complete.
//
// - `pilot_register.pilots.create_for_club`, `.capture_start`, `.club_deleted`, `.record_snapshot` (#994): system commands, run with a job context
//   in one club's scope (the subscribers, `backfill`); the club comes from that context only and they touch only the
//   row of that club. Idempotent.
// - `pilot_register.pilots.advance_status`, `.mark_reminder_sent`: the daily job's status move and reminder (#995),
//   the same kind of system command; nothing acts outside production (`registerMayAct`).
// - `pilot_register.pilots.advance_lapse`, `.mark_lapse_notice_sent` (phase 4, #1027): the daily job's lapse step and
//   lapse notice, only while the operator switch `VEREINO_PILOT_LAPSE_RULE` is on; at the read-only stage the job sets
//   the club's offboarding notice through `club_core.clubs.offboard` (90 days), which lets the administrator export.
// - `pilot_register.pilots.update`, `.mark_paid`, `.extend`, `.end`: the operator's, from the operator routes; each
//   checks the session is of the operator tenant, the row's version (`updatedAt`, 409 `version_conflict`) and the
//   transition (409 `pilot_invalid_transition`), records the reason in the log and is undoable. A decision that leaves
//   `no_decision` clears a lapse (whatever the switch) and, when the club was read-only, withdraws the offboarding
//   notice the lapse set (not for `end`: a club marked ended is leaving). An undo does not bring a cleared lapse back:
//   a club still undecided starts a new grace on the next daily run.
// - The club access state (#1529): after the commit of every command above that changed a row of a live club, and of
//   the operator's decisions, `pilot_register.pilots.sync_access_state` writes the club's state (`club_core`) without
//   notices; the daily job syncs with notices. The reminder and lapse-notice steps send only the operator's copy.
// - `pilot_register.pilots.set_staging_pilot` (operator usage statistics, #1396, DD-US11): marks or unmarks a not
//   counted row as a staging pilot with a reason; marking is refused (409 `staging_pilot_not_allowed`) on a production
//   instance and on a counted row. It changes only the mark: `counted`, dates, status, reminders and the lapse stay.
//   Not undoable; the opposite action (with its own reason) takes the mark back.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { trustedScopeOf } from '@/modules/foundation'
import { pilotRegisterErrors } from '../api/errors'
import { PilotRecord, PilotSnapshotRecord } from '../data/entities'
import {
  captureStartSchema,
  clubDeletedSchema,
  createForClubSchema,
  dailyStepSchema,
  pilotEndSchema,
  pilotExtendSchema,
  pilotMarkPaidSchema,
  pilotStagingPilotSchema,
  pilotUpdateSchema,
  recordSnapshotSchema,
} from '../data/validators'
import { emitPilotRegisterEvent, type PilotRegisterEventId } from '../events'
import {
  dueLapseNotice,
  isLapseRuleEnabled,
  lapseClearedBy,
  lapseMove,
  lapseNoticeField,
  lapseRestricts,
  noLapseNotices,
  type LapseNotice,
  type LapseStage,
} from '../lib/lapse'
import { isProductionInstance, registerMayAct, type OperatorScope } from '../lib/operator-scope'
import {
  applyEnd,
  applyExtend,
  applyMarkPaid,
  applyUpdate,
  patchOf,
  type PilotChange,
  type PilotFields,
} from '../lib/pilot-changes'
import { daysLeft, effectiveFirstPaidMonth, storedEndDate } from '../lib/pilot-dates'
import { clubToday } from '../lib/pilot-view'
import { dueReminder, operatorReminderAddress, reminderSentField, type ReminderDays } from '../lib/reminders'
import { dailyStatus, statusOnStart } from '../lib/status'
import { stagingPilotRefusal } from '../lib/staging-pilot'
import { previousMonth, tierFor } from '../lib/tiers'
import {
  PILOT_RESOURCE_KIND,
  clubIdentity,
  findClubPilot,
  findPilot,
  newPilotRow,
  operatorScopeOf,
  type ClubScope,
} from '../services/register'
import { syncAfterCommit } from '../services/access-state-sync'
import { holdsClubAdmin, setOffboardingNotice } from '../services/lapse'
import { enqueueLapseNotice } from '../services/lapse-notices'
import { enqueueReminder, publishReminder, type ReminderOutcome } from '../services/reminders'
import { activePlayersOf, hasSnapshot, liveTiers } from '../services/snapshots'

/** What the history shows for each command (`context.action`). */
export type PilotLogAction =
  | 'create'
  | 'start'
  | 'club_deleted'
  | 'snapshot'
  | 'update'
  | 'mark_paid'
  | 'extend'
  | 'end'
  | 'advance'
  | 'reminder'
  | 'lapse'
  | 'lapse_notice'
  | 'staging_pilot'

/** A row as the log keeps it; the lapse fields (phase 4) are shown in the history but never restored by an undo. */
export type PilotSnapshot = PilotFields & {
  id: string
  clubDeletedAt: string | null
  lapseStage?: LapseStage | null
  lapseStartedOn?: string | null
  stagingPilot?: boolean
  stagingPilotSince?: string | null
}

export type PilotCommandResult = {
  /** Null when a system command found nothing to do (no row, not counted, already started …). */
  row: PilotRecord | null
  before: PilotSnapshot | null
  action: PilotLogAction
  reason: string | null
  scope: OperatorScope
  skipped?: string
  /** Extra log context (the reminder's days). */
  context?: Record<string, unknown>
  /** The reminder that was enqueued (`mark_reminder_sent`). */
  reminder?: { days: ReminderDays } & ReminderOutcome
  /** `record_snapshot`: the stored month, count and tier (the log's context and the event's payload). */
  snapshot?: { month: string; activePlayers: number; tierLabel: string | null }
  /** `advance_lapse`: the stage reached and, at a restricting stage, the club's offboarding notice. */
  lapse?: { stage: LapseStage; startedOn: string; deleteAfter: string | null }
  /** `mark_lapse_notice_sent`: the notice that was enqueued. */
  notice?: { notice: LapseNotice } & ReminderOutcome
  /** An operator decision that cleared a lapse: the stage it had (the offboarding notice is withdrawn after the commit). */
  clearedLapse?: LapseStage
}

function skipped(action: PilotLogAction, scope: OperatorScope, reason: string): PilotCommandResult {
  return { row: null, before: null, action, reason: null, scope, skipped: reason }
}

function fieldsOf(row: PilotRecord): PilotFields {
  return {
    counted: row.counted,
    status: row.status,
    startDate: row.startDate ?? null,
    lengthMonths: row.lengthMonths,
    endDate: row.endDate ?? null,
    firstPaidMonth: row.firstPaidMonth ?? null,
    firstPaidMonthOverridden: row.firstPaidMonthOverridden,
    agreedTierLabel: row.agreedTierLabel ?? null,
    decidedAt: row.decidedAt ?? null,
    reminder30SentAt: row.reminder30SentAt ?? null,
    reminder7SentAt: row.reminder7SentAt ?? null,
    note: row.note ?? null,
  }
}

export function pilotSnapshot(row: PilotRecord): PilotSnapshot {
  return {
    id: row.id,
    ...fieldsOf(row),
    clubDeletedAt: row.clubDeletedAt ? row.clubDeletedAt.toISOString() : null,
    lapseStage: row.lapseStage ?? null,
    lapseStartedOn: row.lapseStartedOn ?? null,
    stagingPilot: row.stagingPilot,
    stagingPilotSince: row.stagingPilotSince ?? null,
  }
}

/** Clears the row's lapse (stage, start, notices); returns the stage it had, or null when there was none. */
function clearLapse(row: PilotRecord): LapseStage | null {
  const stage = row.lapseStage ?? null
  if (!stage) return null
  row.lapseStage = null
  row.lapseStartedOn = null
  Object.assign(row, noLapseNotices())
  return stage
}

function assign(row: PilotRecord, fields: PilotFields): void {
  row.counted = fields.counted
  row.status = fields.status
  row.startDate = fields.startDate
  row.lengthMonths = fields.lengthMonths
  row.endDate = fields.endDate
  row.firstPaidMonth = fields.firstPaidMonth
  row.firstPaidMonthOverridden = fields.firstPaidMonthOverridden
  row.agreedTierLabel = fields.agreedTierLabel
  row.decidedAt = fields.decidedAt
  row.reminder30SentAt = fields.reminder30SentAt
  row.reminder7SentAt = fields.reminder7SentAt
  row.note = fields.note
}

/** Writes a snapshot back (undo); the snapshot's dates are ISO strings after the log round trip. */
function restore(row: PilotRecord, before: PilotSnapshot): void {
  const asDate = (value: Date | string | null) => (value ? new Date(value) : null)
  assign(row, {
    ...before,
    decidedAt: asDate(before.decidedAt),
    reminder30SentAt: asDate(before.reminder30SentAt),
    reminder7SentAt: asDate(before.reminder7SentAt),
  })
  row.clubDeletedAt = asDate(before.clubDeletedAt)
  row.updatedAt = new Date()
}

export async function inTransaction<T>(
  ctx: CommandRuntimeContext,
  label: string,
  phase: (em: EntityManager) => Promise<T>,
) {
  const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
  const box: { value?: T } = {}
  await withAtomicFlush(
    em,
    [
      async () => {
        box.value = await phase(em)
      },
    ],
    { transaction: true, label },
  )
  return box.value as T
}

/** The operator scope, or 503 `configuration_missing`. */
async function requireOperatorScope(ctx: CommandRuntimeContext): Promise<OperatorScope> {
  const scope = await operatorScopeOf(ctx.container)
  if (!scope) return pilotRegisterErrors.throw('configuration_missing')
  return scope
}

/** The operator scope for an operator command: the session must belong to the operator tenant (403 otherwise). */
export async function operatorSession(ctx: CommandRuntimeContext): Promise<OperatorScope> {
  const scope = await requireOperatorScope(ctx)
  if (!ctx.auth?.sub || ctx.auth.tenantId !== scope.tenantId) return pilotRegisterErrors.throw('operator_only')
  return scope
}

/** The club of a system command: the job context's own scope, never input. */
function jobClub(ctx: CommandRuntimeContext): ClubScope {
  const club = trustedScopeOf(ctx, { job: true })
  if (!club) throw new Error('[internal] pilot_register system commands run with a job context of one club')
  return club
}

function sameVersion(row: PilotRecord, updatedAt: string): boolean {
  const sent = new Date(updatedAt)
  return !Number.isNaN(sent.getTime()) && sent.getTime() === row.updatedAt.getTime()
}

/** Loads and locks the row for an operator write: 404 for no row, 409 for a stale version. */
async function lockedForWrite(em: EntityManager, scope: OperatorScope, id: string, updatedAt: string) {
  const row = await findPilot(em, scope, id, { lock: true })
  if (!row) return pilotRegisterErrors.throw('pilot_not_found')
  if (!sameVersion(row, updatedAt)) return pilotRegisterErrors.throw('version_conflict')
  return row
}

async function applied(change: PilotChange): Promise<PilotFields> {
  if (!change.ok) return pilotRegisterErrors.throw(change.error)
  return change.fields
}

async function emitFor(result: PilotCommandResult, event: PilotRegisterEventId): Promise<void> {
  const row = result.row
  if (!row) return
  await emitPilotRegisterEvent(
    event,
    {
      id: row.id,
      tenantId: row.tenantId,
      organizationId: row.organizationId,
      clubOrganizationId: row.clubOrganizationId,
      status: row.status,
      startDate: row.startDate ?? null,
      endDate: row.endDate ?? null,
    },
    { persistent: true },
  )
}

const ACTION_LABELS: Record<PilotLogAction, string> = {
  create: 'Club added to the pilot register',
  start: 'Pilot started at the first sign-in',
  club_deleted: 'Club deleted',
  snapshot: 'Monthly count recorded',
  update: 'Pilot changed',
  mark_paid: 'Marked as paid',
  extend: 'Pilot extended',
  end: 'Marked as ended',
  advance: 'Status moved by the daily job',
  reminder: 'Reminder sent',
  lapse: 'Lapse stage moved by the daily job',
  lapse_notice: 'Lapse notice sent',
  staging_pilot: 'Staging pilot mark changed',
}

async function pilotLog({ result }: { result: PilotCommandResult }) {
  if (!result.row) return null
  const { translate } = await resolveTranslations()
  return {
    actionLabel: translate(`pilot_register.history.actions.${result.action}`, ACTION_LABELS[result.action]),
    resourceKind: PILOT_RESOURCE_KIND,
    resourceId: result.row.id,
    // The operator scope, whoever ran the command (a subscriber runs in a club's scope).
    tenantId: result.scope.tenantId,
    organizationId: result.scope.organizationId,
    snapshotBefore: result.before,
    snapshotAfter: pilotSnapshot(result.row),
    context: {
      action: result.action,
      ...(result.reason ? { reason: result.reason } : {}),
      ...(result.snapshot ? { snapshot: result.snapshot } : {}),
      ...(result.clearedLapse ? { clearedLapse: result.clearedLapse } : {}),
      ...result.context,
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// System commands (subscribers, `backfill`)

const createForClubCommand: CommandHandler<Record<string, unknown>, PilotCommandResult> = {
  id: 'pilot_register.pilots.create_for_club',
  async execute(rawInput, ctx) {
    createForClubSchema.parse(rawInput)
    const scope = await requireOperatorScope(ctx)
    const club = jobClub(ctx)
    const identity = await clubIdentity(ctx.container, club)
    const result = await inTransaction(ctx, 'pilot_register.pilots.create_for_club', async (em) => {
      const existing = await findClubPilot(em, scope, club.organizationId, { lock: true })
      if (existing)
        return { row: null, before: null, action: 'create' as const, reason: null, scope, skipped: 'exists' }
      const row = em.create(PilotRecord, newPilotRow(scope, club, identity, isProductionInstance(process.env)))
      em.persist(row)
      return { row, before: null, action: 'create' as const, reason: null, scope }
    })
    if (result.row) await syncAfterCommit(ctx.container, club)
    await emitFor(result, 'pilot_register.pilot.created')
    return result
  },
  buildLog: pilotLog,
}

const captureStartCommand: CommandHandler<Record<string, unknown>, PilotCommandResult> = {
  id: 'pilot_register.pilots.capture_start',
  async execute(rawInput, ctx) {
    const input = captureStartSchema.parse(rawInput)
    const scope = await requireOperatorScope(ctx)
    const club = jobClub(ctx)
    const skip = (skipped: string): PilotCommandResult => ({
      row: null,
      before: null,
      action: 'start',
      reason: null,
      scope,
      skipped,
    })
    // Nothing acts outside production (a staging copy of the production database captures nothing).
    if (!registerMayAct(process.env)) return skip('not_production')
    const peek = await findClubPilot(ctx.container.resolve<EntityManager>('em').fork(), scope, club.organizationId)
    if (!peek || !peek.counted || peek.status !== 'awaiting_activation') return skip('not_awaiting')
    if (!(await holdsClubAdmin(ctx.container, club, input.userId))) return skip('not_club_admin')
    const result = await inTransaction(ctx, 'pilot_register.pilots.capture_start', async (em) => {
      const row = await findClubPilot(em, scope, club.organizationId, { lock: true })
      if (!row || !row.counted || row.status !== 'awaiting_activation') return skip('not_awaiting')
      const before = pilotSnapshot(row)
      row.startDate = clubToday(new Date(), row.clubTimeZone)
      row.status = statusOnStart(row.status)
      row.endDate = storedEndDate(row.startDate, row.lengthMonths)
      row.firstPaidMonth = effectiveFirstPaidMonth(
        row.endDate,
        row.firstPaidMonth ?? null,
        row.firstPaidMonthOverridden,
      )
      row.updatedAt = new Date()
      return { row, before, action: 'start' as const, reason: null, scope }
    })
    if (result.row) await syncAfterCommit(ctx.container, club)
    await emitFor(result, 'pilot_register.pilot.started')
    return result
  },
  buildLog: pilotLog,
}

const clubDeletedCommand: CommandHandler<Record<string, unknown>, PilotCommandResult> = {
  id: 'pilot_register.pilots.club_deleted',
  async execute(rawInput, ctx) {
    clubDeletedSchema.parse(rawInput)
    const scope = await requireOperatorScope(ctx)
    const club = jobClub(ctx)
    const result = await inTransaction(ctx, 'pilot_register.pilots.club_deleted', async (em) => {
      const row = await findClubPilot(em, scope, club.organizationId, { lock: true })
      if (!row || row.clubDeletedAt) {
        return { row: null, before: null, action: 'club_deleted' as const, reason: null, scope, skipped: 'nothing' }
      }
      const before = pilotSnapshot(row)
      const now = new Date()
      row.clubDeletedAt = now
      // A deleted club leaves the "Do usunięcia" list; its offboarding is done.
      clearLapse(row)
      if (row.status !== 'ended') {
        row.status = 'ended'
        row.decidedAt = row.decidedAt ?? now
      }
      row.updatedAt = now
      return { row, before, action: 'club_deleted' as const, reason: 'club deleted', scope }
    })
    await emitFor(result, 'pilot_register.pilot.status_changed')
    return result
  },
  buildLog: pilotLog,
}

/**
 * The monthly snapshot (phase 2, REQ-PR06, J-PR03; #994), run by the daily job in one club's scope: when the counted
 * row of that club has no snapshot of the previous calendar month (the club's time zone), it reads the club's active
 * players of that month from `groups` (in the club's scope, outside the operator transaction) and stores the count with
 * the tier the current thresholds give. Idempotent: the row lock and the unique (pilot, month) keep it to one. Nothing
 * acts outside production. Without `groups` it throws, so the job records a problem and retries.
 */
const recordSnapshotCommand: CommandHandler<Record<string, unknown>, PilotCommandResult> = {
  id: 'pilot_register.pilots.record_snapshot',
  async execute(rawInput, ctx) {
    recordSnapshotSchema.parse(rawInput)
    const scope = await requireOperatorScope(ctx)
    const club = jobClub(ctx)
    const skip = (skipped: string): PilotCommandResult => ({
      row: null,
      before: null,
      action: 'snapshot',
      reason: null,
      scope,
      skipped,
    })
    if (!registerMayAct(process.env)) return skip('not_production')
    const peekEm = ctx.container.resolve<EntityManager>('em').fork()
    const peek = await findClubPilot(peekEm, scope, club.organizationId)
    if (!peek || !peek.counted || peek.clubDeletedAt) return skip('not_counted')
    const month = previousMonth(clubToday(new Date(), peek.clubTimeZone))
    if (await hasSnapshot(peekEm, scope, peek.id, month.month)) return skip('exists')
    const activePlayers = await activePlayersOf(ctx.container, club, month)
    if (activePlayers === null) {
      throw new Error('[internal] groupsActiveParticipantCount is not registered: no snapshot today')
    }
    const result = await inTransaction(ctx, 'pilot_register.pilots.record_snapshot', async (em) => {
      const row = await findClubPilot(em, scope, club.organizationId, { lock: true })
      if (!row || !row.counted || row.clubDeletedAt) return skip('not_counted')
      if (await hasSnapshot(em, scope, row.id, month.month)) return skip('exists')
      const tierLabel = tierFor(activePlayers, await liveTiers(em, scope))
      em.persist(
        em.create(PilotSnapshotRecord, {
          tenantId: scope.tenantId,
          organizationId: scope.organizationId,
          pilotId: row.id,
          month: month.month,
          activePlayers,
          tierLabel,
          takenAt: new Date(),
        }),
      )
      const snapshot = { month: month.month, activePlayers, tierLabel }
      return { row, before: pilotSnapshot(row), action: 'snapshot' as const, reason: null, scope, snapshot }
    })
    if (result.row && result.snapshot) {
      await emitPilotRegisterEvent(
        'pilot_register.pilot.snapshot_recorded',
        {
          id: result.row.id,
          tenantId: result.row.tenantId,
          organizationId: result.row.organizationId,
          clubOrganizationId: result.row.clubOrganizationId,
          ...result.snapshot,
        },
        { persistent: true },
      )
    }
    return result
  },
  buildLog: pilotLog,
}

// ---------------------------------------------------------------------------------------------------------------------
// The daily job's steps (`pilot_register:daily`, #995)

const advanceStatusCommand: CommandHandler<Record<string, unknown>, PilotCommandResult> = {
  id: 'pilot_register.pilots.advance_status',
  async execute(rawInput, ctx) {
    dailyStepSchema.parse(rawInput)
    const scope = await requireOperatorScope(ctx)
    const club = jobClub(ctx)
    if (!registerMayAct(process.env)) return skipped('advance', scope, 'not_production')
    const result = await inTransaction(ctx, 'pilot_register.pilots.advance_status', async (em) => {
      const row = await findClubPilot(em, scope, club.organizationId, { lock: true })
      if (!row || !row.counted) return skipped('advance', scope, 'not_counted')
      const now = new Date()
      const next = dailyStatus(row.status, daysLeft(row.endDate ?? null, clubToday(now, row.clubTimeZone)))
      if (next === row.status) return skipped('advance', scope, 'unchanged')
      const before = pilotSnapshot(row)
      row.status = next
      row.updatedAt = now
      return { row, before, action: 'advance' as const, reason: null, scope }
    })
    await emitFor(result, 'pilot_register.pilot.status_changed')
    return result
  },
  buildLog: pilotLog,
}

const markReminderSentCommand: CommandHandler<Record<string, unknown>, PilotCommandResult> = {
  id: 'pilot_register.pilots.mark_reminder_sent',
  async execute(rawInput, ctx) {
    dailyStepSchema.parse(rawInput)
    const scope = await requireOperatorScope(ctx)
    const club = jobClub(ctx)
    // Nothing acts outside production: a staging copy of the production database e-mails nobody.
    if (!registerMayAct(process.env)) return skipped('reminder', scope, 'not_production')
    // The club's own identifiers (its language and name), read in its scope before the transaction.
    const identity = await clubIdentity(ctx.container, club)
    const result = await inTransaction(ctx, 'pilot_register.pilots.mark_reminder_sent', async (em) => {
      const row = await findClubPilot(em, scope, club.organizationId, { lock: true })
      if (!row || !row.counted) return skipped('reminder', scope, 'not_counted')
      const now = new Date()
      const today = clubToday(now, row.clubTimeZone)
      const days = dueReminder({
        status: row.status,
        daysLeft: daysLeft(row.endDate ?? null, today),
        reminder30SentAt: row.reminder30SentAt ?? null,
        reminder7SentAt: row.reminder7SentAt ?? null,
      })
      if (!days || !row.endDate) return skipped('reminder', scope, 'not_due')
      const outcome = await enqueueReminder(ctx.container, em, {
        pilotId: row.id,
        club,
        identity,
        days,
        endDate: row.endDate,
        operatorEmail: operatorReminderAddress(process.env),
        // The monthly count and tier come with phase 2 (#994); the operator e-mail shows "—" until then.
        latestCount: null,
        latestTier: null,
      })
      const before = pilotSnapshot(row)
      row[reminderSentField(days)] = now
      row.updatedAt = now
      return {
        row,
        before,
        action: 'reminder' as const,
        reason: null,
        scope,
        context: { days, operator: outcome.operator },
        reminder: { days, ...outcome },
      }
    })
    await publishReminder(ctx.container, club, result.reminder?.dispatchIds ?? [])
    return result
  },
  buildLog: pilotLog,
}

// ---------------------------------------------------------------------------------------------------------------------
// The daily job's lapse step (phase 4, #1027; only while `VEREINO_PILOT_LAPSE_RULE` is on)

/**
 * Moves the lapse of the club's counted `no_decision` row (`lib/lapse.ts` → `lapseMove`): the grace starts on the first
 * run after the end, then read-only after 14 days and due for deletion after 90 more. Entering a restricting stage
 * sets the club's offboarding notice (`club_core.clubs.offboard`, 90 days, kept when already given), so the club
 * administrator can export the club and the operator's `delete-club` becomes possible after the 90 days. Nothing is
 * deleted. A fresh lapse starts with no notice sent.
 */
const advanceLapseCommand: CommandHandler<Record<string, unknown>, PilotCommandResult> = {
  id: 'pilot_register.pilots.advance_lapse',
  async execute(rawInput, ctx) {
    dailyStepSchema.parse(rawInput)
    const scope = await requireOperatorScope(ctx)
    const club = jobClub(ctx)
    if (!isLapseRuleEnabled(process.env)) return skipped('lapse', scope, 'switch_off')
    if (!registerMayAct(process.env)) return skipped('lapse', scope, 'not_production')
    const result = await inTransaction(ctx, 'pilot_register.pilots.advance_lapse', async (em) => {
      const row = await findClubPilot(em, scope, club.organizationId, { lock: true })
      if (!row) return skipped('lapse', scope, 'not_counted')
      const now = new Date()
      const move = lapseMove(
        {
          counted: row.counted,
          status: row.status,
          endDate: row.endDate ?? null,
          lapseStage: row.lapseStage ?? null,
          lapseStartedOn: row.lapseStartedOn ?? null,
          clubDeleted: row.clubDeletedAt !== null && row.clubDeletedAt !== undefined,
        },
        clubToday(now, row.clubTimeZone),
      )
      if (!move) return skipped('lapse', scope, 'unchanged')
      const before = pilotSnapshot(row)
      if (!row.lapseStartedOn) Object.assign(row, noLapseNotices())
      row.lapseStage = move.stage
      row.lapseStartedOn = move.startedOn
      row.updatedAt = now
      return {
        row,
        before,
        action: 'lapse' as const,
        reason: null,
        scope,
        context: { lapseStage: move.stage, lapseStartedOn: move.startedOn },
        lapse: { stage: move.stage, startedOn: move.startedOn, deleteAfter: null },
      }
    })
    if (result.row && result.lapse && lapseRestricts(result.lapse.stage)) {
      const notice = await setOffboardingNotice(ctx.container, club, false)
      result.lapse.deleteAfter = notice?.deleteAfter ?? null
    }
    return result
  },
  buildLog: pilotLog,
}

/** Sends the lapse notice due today once (`lib/lapse.ts` → `dueLapseNotice`) and records it on the row. */
const markLapseNoticeSentCommand: CommandHandler<Record<string, unknown>, PilotCommandResult> = {
  id: 'pilot_register.pilots.mark_lapse_notice_sent',
  async execute(rawInput, ctx) {
    dailyStepSchema.parse(rawInput)
    const scope = await requireOperatorScope(ctx)
    const club = jobClub(ctx)
    if (!isLapseRuleEnabled(process.env)) return skipped('lapse_notice', scope, 'switch_off')
    if (!registerMayAct(process.env)) return skipped('lapse_notice', scope, 'not_production')
    const identity = await clubIdentity(ctx.container, club)
    const result = await inTransaction(ctx, 'pilot_register.pilots.mark_lapse_notice_sent', async (em) => {
      const row = await findClubPilot(em, scope, club.organizationId, { lock: true })
      if (!row || !row.counted || row.clubDeletedAt) return skipped('lapse_notice', scope, 'not_counted')
      const now = new Date()
      const today = clubToday(now, row.clubTimeZone)
      const notice = dueLapseNotice(
        {
          stage: row.lapseStage ?? null,
          lapseStartedOn: row.lapseStartedOn ?? null,
          sent: {
            lapseGraceNoticeSentAt: row.lapseGraceNoticeSentAt ?? null,
            lapseReadOnlyNoticeSentAt: row.lapseReadOnlyNoticeSentAt ?? null,
            lapseDeletion30SentAt: row.lapseDeletion30SentAt ?? null,
            lapseDeletion7SentAt: row.lapseDeletion7SentAt ?? null,
          },
        },
        today,
      )
      if (!notice || !row.endDate || !row.lapseStartedOn) return skipped('lapse_notice', scope, 'not_due')
      const outcome = await enqueueLapseNotice(ctx.container, em, {
        pilotId: row.id,
        club,
        identity,
        notice,
        endDate: row.endDate,
        lapseStartedOn: row.lapseStartedOn,
        operatorEmail: operatorReminderAddress(process.env),
      })
      const before = pilotSnapshot(row)
      row[lapseNoticeField(notice)] = now
      row.updatedAt = now
      return {
        row,
        before,
        action: 'lapse_notice' as const,
        reason: null,
        scope,
        context: { notice, operator: outcome.operator },
        notice: { notice, ...outcome },
      }
    })
    await publishReminder(ctx.container, club, result.notice?.dispatchIds ?? [])
    return result
  },
  buildLog: pilotLog,
}

// ---------------------------------------------------------------------------------------------------------------------
// Operator commands

type OperatorWrite = {
  id: string
  action: Exclude<
    PilotLogAction,
    | 'create'
    | 'start'
    | 'club_deleted'
    | 'snapshot'
    | 'advance'
    | 'reminder'
    | 'lapse'
    | 'lapse_notice'
    | 'staging_pilot'
  >
  event: PilotRegisterEventId
  run(
    row: PilotRecord,
    input: Record<string, unknown>,
    now: Date,
  ): Promise<{ fields: PilotFields; reason: string | null }>
  parse(rawInput: Record<string, unknown>): { id: string; updatedAt: string } & Record<string, unknown>
}

/**
 * After a decision cleared a restricting lapse: withdraws the club's offboarding notice the lapse set, in the club's
 * scope (full access at once; the guards already let the club through, the row has no stage). Not for a club marked
 * ended: it is leaving, and its notice stays for the operator's offboarding.
 */
async function withdrawLapseNotice(ctx: CommandRuntimeContext, result: PilotCommandResult): Promise<void> {
  const row = result.row
  if (!row || !lapseRestricts(result.clearedLapse ?? null) || row.status === 'ended') return
  await setOffboardingNotice(
    ctx.container,
    { tenantId: row.clubTenantId, organizationId: row.clubOrganizationId },
    true,
  )
}

/**
 * The club of a changed row for the post-commit access state sync, or null: no change, or a deleted club (its state
 * row went with the club's tables). An undo is not synced (its replay transaction commits later); the daily job
 * repairs the state.
 */
function liveClubOf(row: PilotRecord | null): ClubScope | null {
  if (!row || row.clubDeletedAt) return null
  return { tenantId: row.clubTenantId, organizationId: row.clubOrganizationId }
}

/** Re-checks an undo on the operator scope inside the replay transaction and returns the row. */
async function replayRow(ctx: CommandRuntimeContext, id: string | null | undefined): Promise<PilotRecord> {
  const scope = await operatorSession(ctx)
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] pilot_register undo needs the replay transaction and the row id')
  const row = await findPilot(em, scope, id, { lock: true })
  if (!row) return pilotRegisterErrors.throw('pilot_not_found')
  return row
}

function operatorCommand(spec: OperatorWrite): CommandHandler<Record<string, unknown>, PilotCommandResult> {
  return {
    id: spec.id,
    isUndoable: true,
    atomicReplay: true,
    async execute(rawInput, ctx) {
      const input = spec.parse(rawInput)
      const scope = await operatorSession(ctx)
      const result = await inTransaction(ctx, spec.id, async (em) => {
        const row = await lockedForWrite(em, scope, input.id, input.updatedAt)
        const before = pilotSnapshot(row)
        const { fields, reason } = await spec.run(row, input, new Date())
        assign(row, fields)
        const clearedLapse = lapseClearedBy(row.status) ? clearLapse(row) : null
        row.updatedAt = new Date()
        return { row, before, action: spec.action, reason, scope, ...(clearedLapse ? { clearedLapse } : {}) }
      })
      await withdrawLapseNotice(ctx, result)
      await syncAfterCommit(ctx.container, liveClubOf(result.row))
      await emitFor(result, spec.event)
      return result
    },
    buildLog: pilotLog,
    async authorizeReplay({ ctx, logEntry }) {
      await replayRow(ctx, logEntry.resourceId)
    },
    async undo({ ctx, logEntry }) {
      const before = logEntry.snapshotBefore as PilotSnapshot | null | undefined
      if (!before?.id) throw new Error('[internal] missing pilot snapshot for undo')
      const row = await replayRow(ctx, before.id)
      restore(row, before)
      await ctx.transactionalEm?.flush()
    },
  }
}

const updateCommand = operatorCommand({
  id: 'pilot_register.pilots.update',
  action: 'update',
  event: 'pilot_register.pilot.updated',
  parse: (raw) => pilotUpdateSchema.parse(raw),
  async run(row, raw, now) {
    const input = pilotUpdateSchema.parse(raw)
    return { fields: await applied(applyUpdate(fieldsOf(row), patchOf(input), now)), reason: input.reason }
  },
})

const markPaidCommand = operatorCommand({
  id: 'pilot_register.pilots.mark_paid',
  action: 'mark_paid',
  event: 'pilot_register.pilot.status_changed',
  parse: (raw) => pilotMarkPaidSchema.parse(raw),
  async run(row, raw, now) {
    const input = pilotMarkPaidSchema.parse(raw)
    const fields = await applied(applyMarkPaid(fieldsOf(row), input, now))
    return { fields, reason: input.reason && input.reason !== '' ? input.reason : null }
  },
})

const extendCommand = operatorCommand({
  id: 'pilot_register.pilots.extend',
  action: 'extend',
  event: 'pilot_register.pilot.status_changed',
  parse: (raw) => pilotExtendSchema.parse(raw),
  async run(row, raw, now) {
    const input = pilotExtendSchema.parse(raw)
    const today = clubToday(now, row.clubTimeZone)
    return { fields: await applied(applyExtend(fieldsOf(row), input.months, today)), reason: input.reason }
  },
})

const endCommand = operatorCommand({
  id: 'pilot_register.pilots.end',
  action: 'end',
  event: 'pilot_register.pilot.status_changed',
  parse: (raw) => pilotEndSchema.parse(raw),
  async run(row, raw, now) {
    const input = pilotEndSchema.parse(raw)
    return { fields: await applied(applyEnd(fieldsOf(row), now)), reason: input.reason }
  },
})

/**
 * The staging pilot mark (operator usage statistics, #1396, DD-US11, REQ-US06): the operator's, with the row's version
 * and a reason. Marking needs a not counted row on a non-production instance; unmarking is always allowed. Setting the
 * mark a row already has changes nothing (no log entry).
 */
const setStagingPilotCommand: CommandHandler<Record<string, unknown>, PilotCommandResult> = {
  id: 'pilot_register.pilots.set_staging_pilot',
  async execute(rawInput, ctx) {
    const input = pilotStagingPilotSchema.parse(rawInput)
    const scope = await operatorSession(ctx)
    const result = await inTransaction(ctx, 'pilot_register.pilots.set_staging_pilot', async (em) => {
      const row = await lockedForWrite(em, scope, input.id, input.updatedAt)
      if (input.stagingPilot && stagingPilotRefusal(row, isProductionInstance(process.env))) {
        return pilotRegisterErrors.throw('staging_pilot_not_allowed')
      }
      if (row.stagingPilot === input.stagingPilot) return skipped('staging_pilot', scope, 'unchanged')
      const before = pilotSnapshot(row)
      const now = new Date()
      row.stagingPilot = input.stagingPilot
      row.stagingPilotSince = input.stagingPilot ? clubToday(now, row.clubTimeZone) : null
      row.updatedAt = now
      return { row, before, action: 'staging_pilot' as const, reason: input.reason, scope }
    })
    await syncAfterCommit(ctx.container, liveClubOf(result.row))
    await emitFor(result, 'pilot_register.pilot.updated')
    return result
  },
  buildLog: pilotLog,
}

registerCommand(createForClubCommand)
registerCommand(captureStartCommand)
registerCommand(clubDeletedCommand)
registerCommand(recordSnapshotCommand)
registerCommand(advanceStatusCommand)
registerCommand(markReminderSentCommand)
registerCommand(advanceLapseCommand)
registerCommand(markLapseNoticeSentCommand)
registerCommand(updateCommand)
registerCommand(markPaidCommand)
registerCommand(extendCommand)
registerCommand(endCommand)
registerCommand(setStagingPilotCommand)
