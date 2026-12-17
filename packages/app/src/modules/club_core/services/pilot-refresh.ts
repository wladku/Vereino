// `club_core seed-pilot --refresh` (pilot club refresh spec PF-REQ-01…11, *Proposed Solution* 2–8; #1608): rolls a
// pilot club's living history forward to today. Per club, after the environment allow-list the CLI already checked:
// the club by its slug (the operator's shell-only lookup of `seed-pilot`, Q-PL03), the run's lease, then the facts of
// each module in `PILOT_REFRESH_FACT_MODULES` order (each reads its own tables; `activities` first writes the missing
// series sessions of the 28 days before and after the anchor), the pure plan, and the refresh steps of every
// contributor in `PILOT_REFRESH_STEPS` order, one transaction each, every write keyed `refresh:<anchor>:…` in the seed
// ledger and made only when it is missing. Works on a club without a ledger (seeded by the older scripts) and writes no
// `anchor` row. A dry run reads the facts with the fill planned in memory and prints the plan.
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { calendarDateInZone } from '@vereino/core'
import {
  PILOT_REFRESH_FACT_MODULES,
  PILOT_REFRESH_STEPS,
  emptyPilotRefreshFacts,
  pilotSeedContributorToken,
  pilotSeedModules,
  type PilotRefreshContext,
  type PilotSeedContributor,
  type PilotSeedScope,
} from '@/modules/foundation'
import { ClubSettings } from '../data/entities'
import { lookupClubForOffboarding } from '../data/queries'
import {
  buildRefreshPlan,
  refreshPlanCounts,
  refreshPlanKeys,
  refreshSummary,
  type RefreshSummary,
} from '../lib/pilot-seed/refresh'
import {
  createPilotLedger,
  emOf,
  failureCode,
  ledgerRows,
  releaseLease,
  takeLease,
  type PilotSeedCounts,
} from './pilot-seed'

const logger = createLogger('club_core').child({ component: 'pilot-refresh' })

type ClubIds = { slug: string; tenantId: string; organizationId: string }

export type PilotRefreshOutcome =
  | ({ status: 'refreshed' | 'unchanged'; counts: PilotSeedCounts; filled: number; warnings: string[] } & ClubIds &
      RefreshSummary)
  | ({ status: 'dry-run'; planned: Record<string, number>; alreadyWritten: number; warnings: string[] } & ClubIds &
      RefreshSummary)
  | { status: 'refused'; reason: string; slug: string }
  | ({ status: 'incomplete'; step: string; code: string } & ClubIds)

function contributorsOf(container: AwilixContainer): Map<string, PilotSeedContributor> {
  const contributors = new Map<string, PilotSeedContributor>()
  for (const moduleId of pilotSeedModules()) {
    const token = pilotSeedContributorToken(moduleId)
    if (container.hasRegistration(token)) contributors.set(moduleId, container.resolve<PilotSeedContributor>(token))
  }
  return contributors
}

/** Refreshes the club of `slug`; `now` is the run's clock. */
export async function runPilotRefresh(
  container: AwilixContainer,
  input: { slug: string; dryRun: boolean },
  now: Date = new Date(),
): Promise<PilotRefreshOutcome> {
  const lookupEm = emOf(container)
  const club = await lookupClubForOffboarding(lookupEm, input.slug)
  if (!club) return { status: 'refused', reason: 'club_not_found', slug: input.slug }
  if (club.deletedAt) return { status: 'refused', reason: 'club_deleted', slug: input.slug }
  const scope: PilotSeedScope = { tenantId: club.tenantId, organizationId: club.organizationId }
  const ids: ClubIds = { slug: club.slug, ...scope }
  const settings = await lookupEm.findOneOrFail(ClubSettings, { id: club.settingsId, ...scope })
  const anchorDate = calendarDateInZone(now, settings.timezone)
  const contributors = contributorsOf(container)
  const ctx: PilotRefreshContext = { scope, container, dryRun: input.dryRun }

  if (!input.dryRun && !(await takeLease(container, scope, now))) {
    return { status: 'refused', reason: 'seed_running', slug: club.slug }
  }
  let step = 'facts'
  try {
    const rows = await ledgerRows(emOf(container), scope)
    const ledger = createPilotLedger(scope, rows)
    const facts = emptyPilotRefreshFacts(anchorDate, now.toISOString(), settings.timezone)
    // The club's own fact: parent lifts on or off (the lifts demo needs them on; #1686).
    facts.liftsEnabled = settings.liftsEnabled
    for (const moduleId of PILOT_REFRESH_FACT_MODULES) {
      step = `${moduleId}.facts`
      await contributors.get(moduleId)?.refreshFacts?.(ctx, facts, ledger)
    }
    const planned = buildRefreshPlan(facts)
    if (!planned.ok) return { status: 'refused', reason: planned.reason, slug: club.slug }
    const { plan } = planned
    const warnings = [
      ...pilotSeedModules()
        .filter((moduleId) => !contributors.has(moduleId))
        .map((moduleId) => `module_skipped:${moduleId}`),
      ...plan.warnings,
    ]
    if (input.dryRun) {
      return {
        status: 'dry-run',
        ...ids,
        planned: refreshPlanCounts(plan, facts.filled),
        alreadyWritten: refreshPlanKeys(plan).filter((key) => rows.has(key)).length,
        warnings,
        ...refreshSummary(facts, plan, ledger.idOf),
      }
    }
    const steps = [...contributors.values()].flatMap((contributor) => contributor.refreshSteps ?? [])
    for (const stepName of PILOT_REFRESH_STEPS) {
      const refreshStep = steps.find((entry) => entry.name === stepName)
      if (!refreshStep) continue
      step = stepName
      await emOf(container).transactional((em) => refreshStep.apply(em, ctx, plan, ledger))
    }
    const created = facts.filled > 0 || Object.values(ledger.counts).some((count) => count.created > 0)
    return {
      status: created ? 'refreshed' : 'unchanged',
      ...ids,
      counts: ledger.counts,
      filled: facts.filled,
      warnings,
      ...refreshSummary(facts, plan, ledger.idOf),
    }
  } catch (error: unknown) {
    logger.error('A pilot refresh step failed', { step, organizationId: scope.organizationId, error })
    return { status: 'incomplete', step, code: failureCode(error), ...ids }
  } finally {
    if (!input.dryRun) await releaseLease(container, scope)
  }
}
