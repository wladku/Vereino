// `club_core seed-pilot` (pilot club seed spec *Proposed Solution*, PL-REQ-01…06, PL-REQ-12; #968): turns a club that
// `create-club` just made into a pilot club with fictional people. Guards in order, before any write: the environment
// allow-list and the profile (checked by the CLI before the app boots), the club by its slug (the operator's shell-only
// lookup, Q-PL03), the lease of the run, and on a first run a fresh club. Then every module's contributor
// (`club_core.pilotSeed.<module>`, read with `hasRegistration`) runs its steps in the fixed order of `PILOT_SEED_STEPS`,
// one transaction per step, and records each seeded row in the ledger (`club_core_pilot_seed_items`). The plan is
// rebuilt from the anchor (the first run's date), so a re-run on any day writes nothing.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { isCrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { calendarDateInZone } from '@vereino/core'
import {
  PILOT_SEED_STEPS,
  pilotSeedContributorToken,
  pilotSeedModules,
  type PilotPlan,
  type PilotSeedContributor,
  type PilotSeedLedger,
  type PilotSeedScope,
} from '@/modules/foundation'
import { ClubSettings, PilotSeedItem } from '../data/entities'
import { lookupClubForOffboarding } from '../data/queries'
import { buildPilotPlan, pilotPlanCounts, pilotPlanKeys } from '../lib/pilot-seed/plan'
import type { PilotProfile } from '../lib/pilot-seed/profile'
import { pilotSummary, type PilotSummary } from '../lib/pilot-seed/summary'

const logger = createLogger('club_core').child({ component: 'pilot-seed' })

const ANCHOR_KEY = 'anchor'
const LEASE_KEY = 'lease'
const LEASE_MINUTES = 30

export type PilotSeedCounts = Record<string, { created: number; existing: number }>

export type PilotSeedOutcome =
  | ({ status: 'seeded' | 'unchanged'; counts: PilotSeedCounts; warnings: string[] } & PilotSummary)
  | {
      status: 'dry-run'
      slug: string
      tenantId: string
      organizationId: string
      anchorDate: string
      planned: Record<string, number>
      alreadySeeded: number
      warnings: string[]
    }
  | { status: 'refused'; reason: string; slug: string; tables?: string[] }
  | { status: 'incomplete'; step: string; code: string; slug: string; tenantId: string; organizationId: string }

export type LedgerRow = { recordId: string | null; value: string | null; entity: string }

export function emOf(container: AwilixContainer): EntityManager {
  return container.resolve<EntityManager>('em').fork()
}

export async function ledgerRows(em: EntityManager, scope: PilotSeedScope): Promise<Map<string, LedgerRow>> {
  const rows = await em.find(PilotSeedItem, { ...scope, deletedAt: null })
  return new Map(
    rows.map((row) => [row.itemKey, { recordId: row.recordId ?? null, value: row.value ?? null, entity: row.entity }]),
  )
}

/** The ledger of one run over the rows read at its start; `counts` grows with every `ensure`. */
export function createPilotLedger(
  scope: PilotSeedScope,
  rows: Map<string, LedgerRow>,
): PilotSeedLedger & { counts: PilotSeedCounts } {
  const counts: PilotSeedCounts = {}
  const count = (entity: string, kind: 'created' | 'existing') => {
    counts[entity] ??= { created: 0, existing: 0 }
    counts[entity][kind] += 1
  }
  const idOf = (key: string) => rows.get(key)?.recordId ?? null
  return {
    counts,
    idOf,
    seededIds(entity) {
      const ids = new Set<string>()
      for (const row of rows.values()) if (row.entity === entity && row.recordId) ids.add(row.recordId)
      return ids
    },
    requireId(key) {
      const id = idOf(key)
      if (!id) throw new Error(`[internal] pilot seed, a key no earlier step seeded: ${key}`)
      return id
    },
    async ensure(em, item, create, adopt) {
      const seeded = idOf(item.key)
      if (seeded) {
        count(item.entity, 'existing')
        return seeded
      }
      const adopted = adopt ? await adopt() : null
      const recordId = adopted ?? (await create())
      em.persist(
        em.create(PilotSeedItem, { ...scope, itemKey: item.key, module: item.module, entity: item.entity, recordId }),
      )
      await em.flush()
      rows.set(item.key, { recordId, value: null, entity: item.entity })
      count(item.entity, adopted ? 'existing' : 'created')
      return recordId
    },
  }
}

/** The registered contributors, and a warning per module of `PILOT_SEED_STEPS` that registers none. */
function contributorsOf(container: AwilixContainer): { contributors: PilotSeedContributor[]; warnings: string[] } {
  const contributors: PilotSeedContributor[] = []
  const warnings: string[] = []
  for (const moduleId of pilotSeedModules()) {
    const token = pilotSeedContributorToken(moduleId)
    if (container.hasRegistration(token)) contributors.push(container.resolve<PilotSeedContributor>(token))
    else warnings.push(`module_skipped:${moduleId}`)
  }
  return { contributors, warnings }
}

/** Takes the run's lease in its own transaction; false when another run holds a live one. */
export async function takeLease(container: AwilixContainer, scope: PilotSeedScope, now: Date): Promise<boolean> {
  return emOf(container).transactional(async (em) => {
    await em.execute(`select pg_advisory_xact_lock(hashtext('club_core.pilot_seed:' || ?))`, [scope.organizationId])
    const lease = await em.findOne(PilotSeedItem, { ...scope, itemKey: LEASE_KEY, deletedAt: null })
    if (lease?.value && new Date(lease.value).getTime() > now.getTime()) return false
    const expiry = new Date(now.getTime() + LEASE_MINUTES * 60_000).toISOString()
    if (lease) {
      lease.value = expiry
      lease.updatedAt = new Date()
    } else {
      em.persist(
        em.create(PilotSeedItem, {
          ...scope,
          itemKey: LEASE_KEY,
          module: 'club_core',
          entity: 'PilotSeedItem',
          value: expiry,
        }),
      )
    }
    await em.flush()
    return true
  })
}

/** Ends the run's lease: the row goes, so a refused or finished run leaves no trace of it. */
export async function releaseLease(container: AwilixContainer, scope: PilotSeedScope): Promise<void> {
  await emOf(container).nativeDelete(PilotSeedItem, { ...scope, itemKey: LEASE_KEY })
}

async function writeAnchor(container: AwilixContainer, scope: PilotSeedScope, anchorDate: string): Promise<void> {
  const em = emOf(container)
  await em
    .persist(
      em.create(PilotSeedItem, {
        ...scope,
        itemKey: ANCHOR_KEY,
        module: 'club_core',
        entity: 'PilotSeedItem',
        value: anchorDate,
      }),
    )
    .flush()
}

/** The error code of a failed step: a module error's `code`, else `unexpected`. */
export function failureCode(error: unknown): string {
  if (isCrudHttpError(error) && typeof error.body.code === 'string') return error.body.code
  return 'unexpected'
}

/** Seeds the club of `slug` from `profile` (both already validated); `now` is the run's clock. */
export async function runPilotSeed(
  container: AwilixContainer,
  input: { slug: string; profile: PilotProfile; dryRun: boolean },
  now: Date = new Date(),
): Promise<PilotSeedOutcome> {
  const lookupEm = emOf(container)
  const club = await lookupClubForOffboarding(lookupEm, input.slug)
  if (!club) return { status: 'refused', reason: 'club_not_found', slug: input.slug }
  if (club.deletedAt) return { status: 'refused', reason: 'club_deleted', slug: input.slug }
  const scope: PilotSeedScope = { tenantId: club.tenantId, organizationId: club.organizationId }
  const settings = await lookupEm.findOneOrFail(ClubSettings, { id: club.settingsId, ...scope })
  const rows = await ledgerRows(lookupEm, scope)
  const anchorDate = rows.get(ANCHOR_KEY)?.value ?? calendarDateInZone(now, settings.timezone)
  const plan: PilotPlan = buildPilotPlan(club.slug, input.profile, anchorDate)
  const { contributors, warnings } = contributorsOf(container)

  if (input.dryRun) {
    return {
      status: 'dry-run',
      slug: club.slug,
      ...scope,
      anchorDate,
      planned: pilotPlanCounts(plan),
      alreadySeeded: pilotPlanKeys(plan).filter((key) => rows.has(key)).length,
      warnings,
    }
  }

  if (!(await takeLease(container, scope, now))) return { status: 'refused', reason: 'seed_running', slug: club.slug }
  try {
    if (!rows.has(ANCHOR_KEY)) {
      const tables: string[] = []
      for (const contributor of contributors) {
        if (contributor.preflight) tables.push(...(await contributor.preflight(emOf(container), scope)))
      }
      if (tables.length > 0) return { status: 'refused', reason: 'club_not_fresh', slug: club.slug, tables }
      await writeAnchor(container, scope, anchorDate)
    }
    const ledger = createPilotLedger(scope, rows)
    for (const stepName of PILOT_SEED_STEPS) {
      const step = contributors.flatMap((contributor) => contributor.steps).find((entry) => entry.name === stepName)
      if (!step) continue
      try {
        await emOf(container).transactional((em) => step.apply(em, { scope, container }, plan, ledger))
      } catch (error: unknown) {
        logger.error('A pilot seed step failed', { step: stepName, organizationId: scope.organizationId, error })
        return { status: 'incomplete', step: stepName, code: failureCode(error), slug: club.slug, ...scope }
      }
    }
    const created = Object.values(ledger.counts).some((count) => count.created > 0)
    return {
      status: created ? 'seeded' : 'unchanged',
      counts: ledger.counts,
      warnings,
      ...pilotSummary(plan, scope, ledger.idOf),
    }
  } finally {
    await releaseLease(container, scope)
  }
}
