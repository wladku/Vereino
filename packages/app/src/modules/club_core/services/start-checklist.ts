// The "Start of the club" checklist (club start checklist spec *Architecture and Data Flow*, DD-CS02, DD-CS06,
// REQ-CS02, REQ-CS07; #1843): asks every owning module's optional contributor `clubStartSteps.<module>` in parallel,
// each on its own fork of the EntityManager and with a 3 s limit, and folds the answers with the `@vereino/core`
// catalogue. A module without a contributor (switched off) contributes no line; a failing or slow one gives its lines
// `unknown`. `club_core` reads no other module's table here: only the contributors do, each its own.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import {
  CLUB_START_MODULES,
  CLUB_START_STEPS,
  clubStartStepsToken,
  foldClubStartAnswers,
  type ClubStartModule,
  type ClubStartModuleOutcome,
  type ClubStartScope,
  type ClubStartStep,
  type ClubStartStepsContributor,
} from '@vereino/core'
import {
  CLUB_START_CONTRIBUTOR_TIMEOUT_MS,
  checklistResponse,
  settleWithin,
  type ClubStartChecklistResponse,
} from '../lib/start-checklist'

const logger = createLogger('club_core').child({ component: 'start-checklist' })

export type ClubStartChecklistOptions = {
  /** The catalogue to fold with; the route passes the default, a test passes its own (AC-CS03). */
  catalogue?: readonly ClubStartStep[]
  timeoutMs?: number
}

/** The checklist of the club `scope` (always the session's trusted scope). */
export async function readClubStartChecklist(
  container: AwilixContainer,
  scope: ClubStartScope,
  options: ClubStartChecklistOptions = {},
): Promise<ClubStartChecklistResponse> {
  const catalogue = options.catalogue ?? CLUB_START_STEPS
  const timeoutMs = options.timeoutMs ?? CLUB_START_CONTRIBUTOR_TIMEOUT_MS
  const em = container.resolve<EntityManager>('em')
  const registered = CLUB_START_MODULES.filter((module) => container.hasRegistration(clubStartStepsToken(module)))
  const settled = await Promise.all(
    registered.map(async (module) => {
      const outcome = await settleWithin(async () => {
        const contributor = container.resolve<ClubStartStepsContributor<EntityManager>>(clubStartStepsToken(module))
        return contributor.steps(em.fork(), { tenantId: scope.tenantId, organizationId: scope.organizationId })
      }, timeoutMs)
      return [module, outcome] as const
    }),
  )
  const outcomes: Partial<Record<ClubStartModule, ClubStartModuleOutcome>> = {}
  for (const [module, outcome] of settled) {
    outcomes[module] = outcome
    if (outcome.status === 'failed') {
      logger.warn('A start checklist contributor failed or timed out; its steps read unknown', { module })
    }
  }
  const folded = foldClubStartAnswers(catalogue, outcomes)
  for (const { module, key } of folded.dropped) {
    logger.warn('A start checklist contributor answered a step it does not own; dropped', { module, key })
  }
  return checklistResponse(folded)
}
