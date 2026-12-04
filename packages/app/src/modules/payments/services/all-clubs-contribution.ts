// The `payments` part of "All clubs" (guardian account spec phase 3, DD-GA08, J-GA04; #1141): `account_links` calls it
// once per linked club, in that club's scope, as that club's own user (`account_links.allClubs.payments`, read with
// `hasRegistration`, registered in `di.ts`). It answers the payer's open charges — the summary of the Payments tile
// (`GET /api/payments/my-charges/summary`): their number, the open total and the nearest due date — with the club's
// payments page. Read only: paying stays on each club's own page (no money flow across clubs). Only for a user holding
// `payments.view_own` in that club; the R10 gate's refusal (a minor, an account not linked to a person) answers
// nothing, as the tile shows nothing then.
import { isCrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import type { AllClubsContributor } from '../../account_links/services/all-clubs'
import { formatZloty } from '../lib/charge-ledger'
import { payerOf } from './checkout'
import { myPaymentsSummary } from './payer-overview'

/** The token `account_links` reads (`allClubsContributorToken('payments')`). */
export const PAYMENTS_ALL_CLUBS_CONTRIBUTOR = 'account_links.allClubs.payments'

export function createPaymentsAllClubsContributor(): AllClubsContributor {
  return {
    async actions(subject) {
      if (!(await subject.holds(['payments.view_own']))) return []
      let payer: Awaited<ReturnType<typeof payerOf>>
      try {
        payer = await payerOf(subject.ctx)
      } catch (error: unknown) {
        // The R10 gate refuses this user here (403 `payments_minor`, `scope_unlinked`): nothing to pay in this club.
        if (isCrudHttpError(error) && error.status === 403) return []
        throw error
      }
      const summary = await myPaymentsSummary(subject.ctx.container, payer)
      if (summary.state !== 'due' || summary.openCount < 1) return []
      return [
        {
          kind: 'charges_open',
          count: summary.openCount,
          detail: formatZloty(summary.openTotal),
          dueDate: summary.nearestDueDate,
          path: '/club/payments',
        },
      ]
    },
  }
}
