// Monthly snapshots and size tiers of the pilot register (pilot register spec *Data Models* → `pilot_register_snapshots`,
// `pilot_register_tiers`; REQ-PR06, REQ-PR07; #994). Reads of the operator scope only (exception 1 of the spec); the
// club side is the one integer `groups` returns through the optional DI service `groupsActiveParticipantCount`, read in
// the club's own scope by the daily job (DD-PR06).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { PilotSnapshotRecord, PilotTierRecord } from '../data/entities'
import type { OperatorScope } from '../lib/operator-scope'
import { sortTiers, type CountedMonth } from '../lib/tiers'
import type { ClubScope } from './register'

/** The token `groups` registers (`groups/services/active-participant-count.ts`); optional, read with `hasRegistration`. */
export const GROUPS_ACTIVE_PARTICIPANT_COUNT = 'groupsActiveParticipantCount'

/** The shape `pilot_register` expects of it: one integer for a club and a window of dates. */
type ActiveParticipantCount = {
  count(em: EntityManager, scope: ClubScope, window: { from: string; to: string }): Promise<number>
}

export type SnapshotView = { month: string; activePlayers: number; tierLabel: string | null; takenAt: string }

export type TierView = { id: string; label: string; minActivePlayers: number; createdAt: string; updatedAt: string }

export type TierList = { items: TierView[]; total: number; page: number; pageSize: number; totalPages: number }

export type LatestSnapshot = { count: number; tier: string | null }

function emOf(container: AwilixContainer): EntityManager {
  return container.resolve<EntityManager>('em').fork()
}

/** A `date` column as `YYYY-MM-DD` (the driver may hand a `Date` or a string). */
export function dateOnly(value: string | Date): string {
  return typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10)
}

export function snapshotView(row: PilotSnapshotRecord): SnapshotView {
  return {
    month: dateOnly(row.month),
    activePlayers: row.activePlayers,
    tierLabel: row.tierLabel ?? null,
    takenAt: row.takenAt.toISOString(),
  }
}

export function tierView(row: PilotTierRecord): TierView {
  return {
    id: row.id,
    label: row.label,
    minActivePlayers: row.minActivePlayers,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** Every live tier of the operator scope, lowest threshold first. */
export async function liveTiers(em: EntityManager, scope: OperatorScope): Promise<PilotTierRecord[]> {
  return sortTiers(await em.find(PilotTierRecord, { ...scope, deletedAt: null }))
}

/** `GET /api/pilot_register/tiers`: the tiers, lowest threshold first, paged. */
export async function listTiers(
  container: AwilixContainer,
  scope: OperatorScope,
  paging: { page: number; pageSize: number },
): Promise<TierList> {
  const tiers = (await liveTiers(emOf(container), scope)).map(tierView)
  const start = (paging.page - 1) * paging.pageSize
  return {
    items: tiers.slice(start, start + paging.pageSize),
    total: tiers.length,
    page: paging.page,
    pageSize: paging.pageSize,
    totalPages: Math.max(1, Math.ceil(tiers.length / paging.pageSize)),
  }
}

/** The snapshots of one pilot, newest month first. */
export async function pilotSnapshots(
  container: AwilixContainer,
  scope: OperatorScope,
  pilotId: string,
): Promise<SnapshotView[]> {
  const rows = await emOf(container).find(
    PilotSnapshotRecord,
    { ...scope, pilotId, deletedAt: null },
    { orderBy: { month: 'desc' } },
  )
  return rows.map(snapshotView)
}

/** The latest snapshot of each pilot of the scope (the list's count and tier columns). */
export async function latestSnapshots(
  container: AwilixContainer,
  scope: OperatorScope,
): Promise<Map<string, LatestSnapshot>> {
  const rows = await emOf(container).find(
    PilotSnapshotRecord,
    { ...scope, deletedAt: null },
    { orderBy: { pilotId: 'asc', month: 'desc' }, fields: ['id', 'pilotId', 'month', 'activePlayers', 'tierLabel'] },
  )
  const latest = new Map<string, LatestSnapshot>()
  for (const row of rows) {
    if (!latest.has(row.pilotId)) latest.set(row.pilotId, { count: row.activePlayers, tier: row.tierLabel ?? null })
  }
  return latest
}

/** True when the pilot already has the snapshot of `month`. */
export async function hasSnapshot(
  em: EntityManager,
  scope: OperatorScope,
  pilotId: string,
  month: string,
): Promise<boolean> {
  return (await em.count(PilotSnapshotRecord, { ...scope, pilotId, month, deletedAt: null })) > 0
}

/**
 * The club's active players of `month`, read in the club's own scope through `groups`; null when `groups` is not
 * installed (no snapshot that day, the job records the problem). A failure of `groups` throws.
 */
export async function activePlayersOf(
  container: AwilixContainer,
  club: ClubScope,
  month: CountedMonth,
): Promise<number | null> {
  if (!container.hasRegistration(GROUPS_ACTIVE_PARTICIPANT_COUNT)) return null
  const service = container.resolve<ActiveParticipantCount>(GROUPS_ACTIVE_PARTICIPANT_COUNT)
  return service.count(emOf(container), club, { from: month.from, to: month.to })
}
