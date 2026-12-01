// `pilot_register backfill` and `status` (pilot register spec *Proposed Solution* 2, *Rollout*; REQ-PR01, REQ-PR04;
// #993). Shell only. `backfill` lists the clubs through the DD-M07 key (`foundation_club_jobs`, exception 2 of the
// spec) and creates each missing row and the club's daily job (`pilot_register:daily`, #994) in that club's own scope
// (idempotent); `status` counts the register's rows.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { clubsWithJobState } from '../data/queries'
import { isProductionInstance } from '../lib/operator-scope'
import { PILOT_STATUSES, type PilotStatus } from '../lib/status'
import { addClub } from './club-events'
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
