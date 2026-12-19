// The daily steps of one club (`pilot_register:daily`; pilot register spec *Proposed Solution* 5, DD-PR05; #994, #995):
// the monthly snapshot, the status move, then (phase 4, #1027; only while `VEREINO_PILOT_LAPSE_RULE` is on) the lapse
// step, then (club access state spec, #1529) the club access state sync — `club_core` stores the club's state and sends
// the club administrators' notices due today — and the operator's copies of the reminder and the lapse notice, each a
// system command with a job context in the club's own scope (so they log in the
// operator scope and touch only that club's row). Used by the club job worker and by the shell command
// `pilot_register daily`. Without the operator scope it logs `configuration_missing` and does nothing. A failure of the
// snapshot (`groups` missing) throws before the status move, so the job records the problem and retries the whole day:
// every step is idempotent. The usage counts are not a step here: they belong to the Enterprise module
// `usage_statistics` since #1750 (D-063 point 4).
import type { AwilixContainer } from 'awilix'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { jobCommandContext } from '@/modules/foundation'
import type { PilotCommandResult } from '../commands/pilots'
import { syncAccessState } from './access-state-sync'
import { operatorScopeOf, type ClubScope } from './register'

const logger = createLogger('pilot_register').child({ component: 'daily' })

export type DailyStep = { done: boolean; skipped: string | null }

export type DailyResult =
  | { status: 'configuration_missing' }
  | {
      status: 'ok'
      snapshot: DailyStep & { month: string | null; activePlayers: number | null; tierLabel: string | null }
      advance: DailyStep & { to: string | null }
      lapse: DailyStep & { stage: string | null; startedOn: string | null; deleteAfter: string | null }
      /** The club access state (#1529): whether the club has one, whether it changed, the club notices sent. */
      sync: DailyStep & { hasState: boolean; changed: boolean; notices: { kind: string; recipients: number }[] }
      /** The operator's copy of the end reminder (the club's is in `sync.notices`). */
      reminder: DailyStep & { days: number | null; operator: string | null }
      /** The operator's copy of the lapse notice (the club's is in `sync.notices`). */
      lapseNotice: DailyStep & { notice: string | null; operator: string | null }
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

export async function runDaily(container: AwilixContainer, club: ClubScope): Promise<DailyResult> {
  if (!(await operatorScopeOf(container))) {
    logger.warn('Pilot register daily job skipped: configuration_missing (VEREINO_OPERATOR_*)')
    return { status: 'configuration_missing' }
  }
  const snapshot = await step(container, club, 'pilot_register.pilots.record_snapshot')
  const advance = await step(container, club, 'pilot_register.pilots.advance_status')
  const lapse = await step(container, club, 'pilot_register.pilots.advance_lapse')
  const sync = await syncAccessState(container, club)
  const reminder = await step(container, club, 'pilot_register.pilots.mark_reminder_sent')
  const lapseNotice = await step(container, club, 'pilot_register.pilots.mark_lapse_notice_sent')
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
      operator: reminder.reminder?.operator ?? null,
    },
    lapse: {
      done: lapse.row !== null,
      skipped: lapse.skipped ?? null,
      stage: lapse.lapse?.stage ?? null,
      startedOn: lapse.lapse?.startedOn ?? null,
      deleteAfter: lapse.lapse?.deleteAfter ?? null,
    },
    sync: {
      done: sync.skipped === null,
      skipped: sync.skipped,
      hasState: sync.hasState,
      changed: sync.changed,
      notices: sync.notices,
    },
    lapseNotice: {
      done: lapseNotice.row !== null,
      skipped: lapseNotice.skipped ?? null,
      notice: lapseNotice.notice?.notice ?? null,
      operator: lapseNotice.notice?.operator ?? null,
    },
  }
}
