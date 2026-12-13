// `pilot_register.pilots.sync_access_state` (club access state spec *Proposed Solution* 5, REQ-AS07, DD-AS03; #1529):
// the register as the writer of the club access state. A system command run with a job context in one club's scope
// (the daily job's step, the post-commit sync after an operator decision or a lifecycle subscriber, the shell's
// `access-state sync`): it reads that club's register row in the operator scope, maps it to the state
// (`lib/access-state-map.ts`) and runs `club_core.access_state.set` in the same club scope — the register's only way
// to what a club sees. The state write is never gated; `club_core` decides and sends the club notices. It logs nothing
// in the operator scope (the state's audit entry is in the club's tenant).
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandBus, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { trustedScopeOf } from '@/modules/foundation'
import { z } from 'zod'
import { ACCESS_STATE_SOURCE, accessStateOf } from '../lib/access-state-map'
import { operatorContactAddress } from '../lib/reminders'
import type { SyncAccessStateResult } from '../services/access-state-sync'
import { findClubPilot, operatorScopeOf } from '../services/register'

const syncSchema = z.object({ notify: z.boolean().optional() }).strict()

type SetResult = { changed: boolean; notices: { kind: string; recipients: number }[] }

const syncAccessStateCommand: CommandHandler<Record<string, unknown>, SyncAccessStateResult> = {
  id: 'pilot_register.pilots.sync_access_state',
  async execute(rawInput, ctx) {
    const input = syncSchema.parse(rawInput)
    const club = trustedScopeOf(ctx, { job: true })
    if (!club) throw new Error('[internal] pilot_register system commands run with a job context of one club')
    const scope = await operatorScopeOf(ctx.container)
    if (!scope) return { skipped: 'configuration_missing', hasState: false, changed: false, notices: [] }
    const row = await findClubPilot(ctx.container.resolve<EntityManager>('em').fork(), scope, club.organizationId)
    const state =
      row && row.clubTenantId === club.tenantId
        ? accessStateOf(
            {
              counted: row.counted,
              clubDeleted: row.clubDeletedAt !== null && row.clubDeletedAt !== undefined,
              status: row.status,
              endDate: row.endDate ?? null,
              firstPaidMonth: row.firstPaidMonth ?? null,
              firstPaidMonthOverridden: row.firstPaidMonthOverridden,
              lapseStage: row.lapseStage ?? null,
              lapseStartedOn: row.lapseStartedOn ?? null,
            },
            operatorContactAddress(process.env),
          )
        : null
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<Record<string, unknown>, SetResult>('club_core.access_state.set', {
        input: { source: ACCESS_STATE_SOURCE, state, ...(input.notify === false ? { notify: false } : {}) },
        ctx,
      })
    return {
      skipped: null,
      hasState: state !== null,
      changed: result.changed,
      notices: result.notices.map((notice) => ({ kind: notice.kind, recipients: notice.recipients })),
    }
  },
}

registerCommand(syncAccessStateCommand)
