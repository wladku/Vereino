// Pilot seed contributors (pilot club seed spec PL-D04; #968): the step, ledger and contributor types that name the
// EntityManager and the container, and the registration of a module's contributor under the optional token
// `club_core.pilotSeed.<module>`, which `club_core seed-pilot` reads with `hasRegistration`. The plan types, the step
// order and the name checks are pure (`lib/pilot-seed.ts`).
import type { EntityManager } from '@mikro-orm/postgresql'
import { asValue, type AwilixContainer } from 'awilix'
import {
  PILOT_REFRESH_STEPS,
  checkPilotSeedSteps,
  pilotSeedContributorToken,
  type PilotPlan,
  type PilotRefreshFacts,
  type PilotRefreshPlan,
  type PilotRefreshStepName,
  type PilotSeedScope,
  type PilotSeedStepName,
} from '../lib/pilot-seed'

/** What a step works with: the club's scope (from the slug lookup only) and the request container of the run. */
export type PilotSeedContext = { scope: PilotSeedScope; container: AwilixContainer }

/**
 * The run's ledger. A contributor asks it before each record: `ensure` returns the id of a key already seeded (counted
 * `existing`), else adopts a record found by its natural key (`adopt`, counted `existing`), else creates it (`create`,
 * counted `created`); the ledger row is written in `em`, the caller's transaction.
 */
export type PilotSeedLedger = {
  /** The seeded record's id of `key`, or null when the key is not seeded (yet). */
  idOf: (key: string) => string | null
  /** The seeded record's id of `key`; throws when an earlier step did not seed it. */
  requireId: (key: string) => string
  /** The record ids the ledger lists for `entity` (seed and refresh rows alike), e.g. the seeded attendance rows. */
  seededIds: (entity: string) => Set<string>
  ensure: (
    em: EntityManager,
    item: { key: string; module: string; entity: string },
    create: () => Promise<string>,
    adopt?: () => Promise<string | null>,
  ) => Promise<string>
}

export type PilotSeedStep = {
  name: PilotSeedStepName
  /** Runs in `em`'s transaction; a job command it calls runs its own (the ledger then adopts by natural key). */
  apply: (em: EntityManager, ctx: PilotSeedContext, plan: PilotPlan, ledger: PilotSeedLedger) => Promise<void>
}

/**
 * What a refresh run gives a module: the club's scope, the container, and whether it is a dry run (nothing written;
 * the fill only counts what it would write).
 */
export type PilotRefreshContext = PilotSeedContext & { dryRun: boolean }

/** A refresh step (pilot club refresh spec PF-D02, #1608): writes the module's part of the plan, each write only when missing. */
export type PilotRefreshStep = {
  name: PilotRefreshStepName
  apply: (em: EntityManager, ctx: PilotRefreshContext, plan: PilotRefreshPlan, ledger: PilotSeedLedger) => Promise<void>
}

/** What a module seeds, and its check that a club is fresh (no rows of its own) before a first run. */
export type PilotSeedContributor = {
  module: string
  steps: readonly PilotSeedStep[]
  /** Tables of the module that already hold rows for the club (a first run is refused `club_not_fresh`). */
  preflight?: (em: EntityManager, scope: PilotSeedScope) => Promise<string[]>
  /**
   * Refresh: reads what the club holds in the module's own tables into `facts` (#1608). Runs outside a step's
   * transaction; a module that must write before it reads (the activities fill) does so in its own transactions.
   */
  refreshFacts?: (ctx: PilotRefreshContext, facts: PilotRefreshFacts, ledger: PilotSeedLedger) => Promise<void>
  /** Refresh: the module's write steps (names from `PILOT_REFRESH_STEPS`). */
  refreshSteps?: readonly PilotRefreshStep[]
}

/** Validates and registers `contributor`; a malformed one throws when the module loads. */
export function registerPilotSeedContributor(
  container: AwilixContainer,
  contributor: PilotSeedContributor,
): PilotSeedContributor {
  checkPilotSeedSteps(
    contributor.module,
    contributor.steps.map((step) => step.name),
  )
  checkPilotSeedSteps(
    contributor.module,
    (contributor.refreshSteps ?? []).map((step) => step.name),
    PILOT_REFRESH_STEPS,
  )
  const checked = Object.freeze({
    ...contributor,
    steps: Object.freeze([...contributor.steps]),
    ...(contributor.refreshSteps ? { refreshSteps: Object.freeze([...contributor.refreshSteps]) } : {}),
  })
  container.register({ [pilotSeedContributorToken(checked.module)]: asValue(checked) })
  return checked
}
