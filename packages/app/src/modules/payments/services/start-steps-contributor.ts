// `clubStartSteps.payments` (club start checklist spec *Domain Vocabulary* steps 6 and 7, DD-CS02, DD-CS04, Q-CS04;
// #1845): the fees and online payment steps of the "Start of the club" widget, read in the club's own scope. The fees
// are `payments`' own rows; the online payment reads the stored Stripe keys through `readStripeKeys`, whose result
// carries only `configured`, `enabled`, the mode and the last four characters. Only booleans leave; the rules are in
// `lib/start-steps.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubStartStepsContributor } from '@vereino/core'
import { Fee } from '../data/entities'
import { paymentsStartAnswer } from '../lib/start-steps'
import { readStripeKeys } from './stripe-keys'

export function createPaymentsStartStepsContributor(
  container: AwilixContainer,
): ClubStartStepsContributor<EntityManager> {
  return {
    async steps(em, scope) {
      const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const [fees, stripe] = await Promise.all([
        em.count(Fee, { ...clubScope, deletedAt: null }),
        readStripeKeys(container, clubScope),
      ])
      return paymentsStartAnswer({ fees, stripe })
    },
  }
}
