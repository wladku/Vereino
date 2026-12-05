// The `people` part of "All clubs" (guardian account spec phase 3, DD-GA08, J-GA04; #1141): `account_links` calls it
// once per linked club, in that club's scope, as that club's own user (`account_links.allClubs.people`, read with
// `hasRegistration`, registered in `di.ts`). It answers the caller's wards whose club regulations consent is not given
// today — the rule of the staff list's "Missing consents" (REQ-L10, #309) — with the ward's page, where the guardian
// gives it. Only for a user holding `people.self` in that club; the wards are the guardian grants of that club's scope
// contract, so another family's child never appears. Staff items (a coach's pending invitations) are not member
// items and stay out (Q-GA07).
import type { EntityManager } from '@mikro-orm/postgresql'
import { scopeContract } from '@/modules/foundation'
import type { AllClubsContributor } from '../../account_links/services/all-clubs'
import { clubToday } from './club-clock'
import { effectiveConsentsOf } from './person-directory'

/** The token `account_links` reads (`allClubsContributorToken('people')`). */
export const PEOPLE_ALL_CLUBS_CONTRIBUTOR = 'account_links.allClubs.people'

export function createPeopleAllClubsContributor(): AllClubsContributor {
  return {
    async actions(subject) {
      if (!(await subject.holds(['people.self']))) return []
      const grants = await scopeContract.resolve(subject.ctx)
      const wardIds = [
        ...new Set(grants.filter((grant) => grant.kind === 'guardian').flatMap((grant) => [...(grant.ids ?? [])])),
      ].sort()
      if (wardIds.length === 0) return []
      const { container } = subject.ctx
      const em = container.resolve<EntityManager>('em').fork()
      const today = await clubToday(container, subject.scope, subject.now, em)
      const consents = await effectiveConsentsOf(em, subject.scope, wardIds, today)
      const missing = wardIds.filter((wardId) => !consents.get(wardId)?.regulations)
      if (missing.length === 0) return []
      return [
        {
          kind: 'consents_missing',
          count: missing.length,
          detail: null,
          dueDate: null,
          // One ward: their page, where the consent is given; several: Today, which lists every ward.
          path: missing.length === 1 ? `/club/wards/${missing[0]}` : '/club',
        },
      ]
    },
  }
}
