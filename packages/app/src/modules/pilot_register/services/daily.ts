// The daily steps of one club (`pilot_register:daily`; pilot register spec *Proposed Solution* 5, DD-PR05; #994, #995):
// the monthly snapshot, the status move, the reminder, then (phase 4, #1027; only while `VEREINO_PILOT_LAPSE_RULE` is
// on) the lapse step and the lapse notice, each a system command with a job context in the club's own scope (so they log in the
// operator scope and touch only that club's row). Used by the club job worker and by the shell command
// `pilot_register daily`. Without the operator scope it logs `configuration_missing` and does nothing. A failure of the
// snapshot (`groups` missing) throws before the status move, so the job records the problem and retries the whole day:
// every step is idempotent. The usage step (operator usage statistics, #1396, DD-US04) runs last and isolated: it
// never reads the staging pilot mark's effects into the earlier steps, and its failure (a contributor that threw, or
// the step itself) is returned as `usage.problem`, which the worker raises as the job's problem after every earlier
// step has done its work. Phase 2 (#1397): after the counts, `pilot_register.usage.update_quiet` moves the quiet flag of
// a watched row and enqueues its e-mail; its failure joins `usage.problem` the same way.
import type { AwilixContainer } from 'awilix'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { jobCommandContext } from '@/modules/foundation'
import type { PilotCommandResult } from '../commands/pilots'
import type { RecordUsageResult, UpdateQuietResult } from '../commands/usage'
import { operatorScopeOf, type ClubScope } from './register'

const logger = createLogger('pilot_register').child({ component: 'daily' })

export type DailyStep = { done: boolean; skipped: string | null }

export type DailyResult =
  | { status: 'configuration_missing' }
  | {
      status: 'ok'
      snapshot: DailyStep & { month: string | null; activePlayers: number | null; tierLabel: string | null }
      advance: DailyStep & { to: string | null }
      reminder: DailyStep & { days: number | null; recipients: number; operator: string | null }
      lapse: DailyStep & { stage: string | null; startedOn: string | null; deleteAfter: string | null }
      lapseNotice: DailyStep & { notice: string | null; recipients: number; operator: string | null }
      usage: DailyStep & {
        days: string[]
        written: number
        failed: string[]
        problem: string | null
        /** Phase 2 (#1397): the quiet flag's move on this run. */
        quiet: QuietOutcome
      }
    }

async function step(container: AwilixContainer, club: ClubScope, command: string): Promise<PilotCommandResult> {
  const { result } = await container
    .resolve<CommandBus>('commandBus')
    .execute<Record<string, unknown>, PilotCommandResult>(command, {
      input: {},
      ctx: jobCommandContext(container, club),
    })
  return result
}

async function usageCommand<T>(container: AwilixContainer, club: ClubScope, command: string): Promise<T | Error> {
  try {
    const { result } = await container
      .resolve<CommandBus>('commandBus')
      .execute<Record<string, unknown>, T>(command, { input: {}, ctx: jobCommandContext(container, club) })
    return result
  } catch (error: unknown) {
    logger.error('Pilot register usage step failed', { command, error: String(error) })
    return error instanceof Error ? error : new Error(String(error))
  }
}

export type QuietOutcome = {
  done: boolean
  skipped: string | null
  quietSince: string | null
  notice: string | null
  operator: string | null
}

function quietOf(result: UpdateQuietResult | Error): QuietOutcome {
  if (result instanceof Error) return { done: false, skipped: null, quietSince: null, notice: null, operator: null }
  return {
    done: result.skipped === null,
    skipped: result.skipped,
    quietSince: result.quietSince,
    notice: result.notice,
    operator: result.operator,
  }
}

function usageOf(result: RecordUsageResult | Error, quiet: UpdateQuietResult | Error) {
  const problems = [
    ...(result instanceof Error
      ? [result.message]
      : result.failed.length > 0
        ? [`usage contributors failed: ${result.failed.join(', ')}`]
        : []),
    ...(quiet instanceof Error ? [`quiet step: ${quiet.message}`] : []),
  ]
  const recorded =
    result instanceof Error
      ? { done: false, skipped: null, days: [], written: 0, failed: [] }
      : {
          done: result.skipped === null,
          skipped: result.skipped,
          days: result.days,
          written: result.written,
          failed: result.failed,
        }
  return { ...recorded, problem: problems.length > 0 ? problems.join('; ') : null, quiet: quietOf(quiet) }
}

export async function runDaily(container: AwilixContainer, club: ClubScope): Promise<DailyResult> {
  if (!(await operatorScopeOf(container))) {
    logger.warn('Pilot register daily job skipped: configuration_missing (VEREINO_OPERATOR_*)')
    return { status: 'configuration_missing' }
  }
  const snapshot = await step(container, club, 'pilot_register.pilots.record_snapshot')
  const advance = await step(container, club, 'pilot_register.pilots.advance_status')
  const reminder = await step(container, club, 'pilot_register.pilots.mark_reminder_sent')
  const lapse = await step(container, club, 'pilot_register.pilots.advance_lapse')
  const lapseNotice = await step(container, club, 'pilot_register.pilots.mark_lapse_notice_sent')
  const usage = await usageCommand<RecordUsageResult>(container, club, 'pilot_register.usage.record_day')
  // The quiet flag reads the counts just stored (#1397); it runs even when a contributor failed (the flag then reads the
  // latest stored staff value).
  const quiet = await usageCommand<UpdateQuietResult>(container, club, 'pilot_register.usage.update_quiet')
  return {
    status: 'ok',
    snapshot: {
      done: snapshot.row !== null,
      skipped: snapshot.skipped ?? null,
      month: snapshot.snapshot?.month ?? null,
      activePlayers: snapshot.snapshot?.activePlayers ?? null,
      tierLabel: snapshot.snapshot?.tierLabel ?? null,
    },
    advance: { done: advance.row !== null, skipped: advance.skipped ?? null, to: advance.row?.status ?? null },
    reminder: {
      done: reminder.row !== null,
      skipped: reminder.skipped ?? null,
      days: reminder.reminder?.days ?? null,
      recipients: reminder.reminder?.recipients ?? 0,
      operator: reminder.reminder?.operator ?? null,
    },
    lapse: {
      done: lapse.row !== null,
      skipped: lapse.skipped ?? null,
      stage: lapse.lapse?.stage ?? null,
      startedOn: lapse.lapse?.startedOn ?? null,
      deleteAfter: lapse.lapse?.deleteAfter ?? null,
    },
    lapseNotice: {
      done: lapseNotice.row !== null,
      skipped: lapseNotice.skipped ?? null,
      notice: lapseNotice.notice?.notice ?? null,
      recipients: lapseNotice.notice?.recipients ?? 0,
      operator: lapseNotice.notice?.operator ?? null,
    },
    usage: usageOf(usage, quiet),
  }
}
