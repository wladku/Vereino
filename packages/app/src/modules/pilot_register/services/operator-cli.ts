// `pilot_register backfill` and `status` (pilot register spec *Proposed Solution* 2, *Rollout*; REQ-PR01, REQ-PR04;
// #993). Shell only. `backfill` lists the clubs through the DD-M07 key (`foundation_club_jobs`, exception 2 of the
// spec) and creates each missing row and the club's daily job (`pilot_register:daily`, #994) in that club's own scope
// (idempotent); `status` counts the register's rows; `lapse-status` (phase 4, #1027) the lapse stages.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { clubsWithJobState } from '../data/queries'
import { LAPSE_STAGES, deleteClubCommands, isLapseRuleEnabled, type LapseStage } from '../lib/lapse'
import { isProductionInstance } from '../lib/operator-scope'
import { PILOT_STATUSES, type PilotStatus } from '../lib/status'
import { addClub } from './club-events'
import { lapseRestrictionsActive } from './lapse'
import { listPilots, operatorScopeOf } from './register'

export type BackfillResult =
  { status: 'configuration_missing' } | { status: 'done'; clubs: number; created: number; existing: number }

export async function backfillRegister(container: AwilixContainer): Promise<BackfillResult> {
  const scope = await operatorScopeOf(container)
  if (!scope) return { status: 'configuration_missing' }
  const clubs = (await clubsWithJobState(container.resolve<EntityManager>('em').fork())).filter(
    (club) => club.tenantId !== scope.tenantId,
  )
  let created = 0
  for (const club of clubs) {
    const result = await addClub(container, club)
    if (result?.created) created += 1
  }
  return { status: 'done', clubs: clubs.length, created, existing: clubs.length - created }
}

export type RegisterStatus =
  | { status: 'configuration_missing' }
  | {
      status: 'ok'
      production: boolean
      rows: number
      counted: number
      byStatus: Record<PilotStatus, number>
      endingIn30Days: { club: string; slug: string | null; endDate: string | null; daysLeft: number | null }[]
      warnings: string[]
    }

export async function registerStatus(container: AwilixContainer, now: Date = new Date()): Promise<RegisterStatus> {
  const scope = await operatorScopeOf(container)
  if (!scope) return { status: 'configuration_missing' }
  const all = await listPilots(container, scope, { counted: 'all', page: 1, pageSize: 100_000 }, now)
  const byStatus = Object.fromEntries(PILOT_STATUSES.map((status) => [status, 0])) as Record<PilotStatus, number>
  for (const view of all.items) byStatus[view.status] += 1
  const counted = all.items.filter((view) => view.counted).length
  const ending = await listPilots(
    container,
    scope,
    { counted: 'true', endingWithinDays: 30, page: 1, pageSize: 100_000 },
    now,
  )
  const production = isProductionInstance(process.env)
  const warnings: string[] = []
  if (production && all.total > 0 && counted === 0) {
    warnings.push(
      'every row is not counted on a production instance: check VEREINO_ENVIRONMENT when the rows were created',
    )
  }
  return {
    status: 'ok',
    production,
    rows: all.total,
    counted,
    byStatus,
    endingIn30Days: ending.items.map((view) => ({
      club: view.clubName,
      slug: view.clubSlug,
      endDate: view.endDate,
      daysLeft: view.daysLeft,
    })),
    warnings,
  }
}

export type LapseStatus =
  | { status: 'configuration_missing' }
  | {
      status: 'ok'
      /** `VEREINO_PILOT_LAPSE_RULE=on`; off = no stage moves and both guards inert (stored stages stay for the record). */
      switchOn: boolean
      /** Whether the guards and the job act on this instance (switch on and production or the runner's allow flag). */
      active: boolean
      byStage: Record<LapseStage, number>
      dueForDeletion: {
        club: string
        slug: string | null
        deletionDate: string | null
        dryRun: string | null
        delete: string | null
      }[]
    }

/**
 * `pilot_register lapse-status` (phase 4, #1027): the switch, the counted rows per lapse stage and the clubs due for
 * deletion with their deletion date and the operator's `delete-club` commands (dry run first). Deletes nothing.
 */
export async function lapseStatus(container: AwilixContainer): Promise<LapseStatus> {
  const scope = await operatorScopeOf(container)
  if (!scope) return { status: 'configuration_missing' }
  const all = await listPilots(container, scope, { counted: 'true', page: 1, pageSize: 100_000 })
  const byStage = Object.fromEntries(LAPSE_STAGES.map((stage) => [stage, 0])) as Record<LapseStage, number>
  for (const view of all.items) if (view.lapseStage) byStage[view.lapseStage] += 1
  return {
    status: 'ok',
    switchOn: isLapseRuleEnabled(process.env),
    active: lapseRestrictionsActive(process.env),
    byStage,
    dueForDeletion: all.items
      .filter((view) => view.lapseStage === 'due_for_deletion' && !view.clubDeletedAt)
      .map((view) => {
        const commands = deleteClubCommands(view.clubSlug)
        return {
          club: view.clubName,
          slug: view.clubSlug,
          deletionDate: view.deletionDate,
          dryRun: commands?.dryRun ?? null,
          delete: commands?.delete ?? null,
        }
      }),
  }
}
