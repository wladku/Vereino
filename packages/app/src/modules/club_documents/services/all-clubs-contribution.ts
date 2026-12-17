// The `club_documents` part of "All clubs" (participation declarations spec phase 2, REQ-PD12, D-054; #1698):
// `account_links` calls it once per linked club, in that club's scope, as that club's own user
// (`account_links.allClubs.club_documents`, read with `hasRegistration`, registered in `di.ts`). It answers only the
// number of documents awaiting the caller's confirmation there (for themself or their wards) — the count of that club's
// Today card — with that club's documents page; never a title, a child or a text. Only for a user holding
// `club_documents.confirm` in that club.
import type { EntityManager } from '@mikro-orm/postgresql'
import { scopeContract } from '@/modules/foundation'
import type { AllClubsContributor } from '../../account_links/services/all-clubs'
import { pendingCount } from './views'

/** The token `account_links` reads (`allClubsContributorToken('club_documents')`). */
export const CLUB_DOCUMENTS_ALL_CLUBS_CONTRIBUTOR = 'account_links.allClubs.club_documents'

export function createClubDocumentsAllClubsContributor(): AllClubsContributor {
  return {
    async actions(subject) {
      if (!(await subject.holds(['club_documents.confirm']))) return []
      const grants = await scopeContract.resolve(subject.ctx)
      const { container } = subject.ctx
      const em = container.resolve<EntityManager>('em').fork()
      const count = await pendingCount(container, em, subject.scope, grants, subject.now)
      if (count === 0) return []
      return [{ kind: 'documents_unconfirmed', count, detail: null, dueDate: null, path: '/club/documents' }]
    },
  }
}
