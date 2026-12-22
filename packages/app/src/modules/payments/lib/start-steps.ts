// The `payments` steps of the "Start of the club" checklist (club start checklist spec *Domain Vocabulary* steps 6 and
// 7, DD-CS04, Q-CS04; #1845). Both are optional in the catalogue, so they never hold back the club's "set up" state:
// - `fees`: at least one fee of the club (not deleted);
// - `online_payment`: all three Stripe keys stored and the integration switched on; test or live mode both count.
import type { ClubStartAnswer } from '@vereino/core'

export type PaymentsStartFacts = {
  /** Fees of the club that are not deleted. */
  fees: number
  /** `readStripeKeys(...)`: all three keys stored (`configured`) and the integration switched on (`enabled`). */
  stripe: { configured: boolean; enabled: boolean }
}

export function paymentsStartAnswer(facts: PaymentsStartFacts): ClubStartAnswer {
  return {
    fees: { done: facts.fees > 0 },
    online_payment: { done: facts.stripe.configured && facts.stripe.enabled },
  }
}
