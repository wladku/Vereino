// The `communication` part of "All clubs" (guardian account spec phase 3, DD-GA08, J-GA04; #1141): `account_links`
// calls it once per linked club, in that club's scope, as that club's own user (`account_links.allClubs.communication`,
// read with `hasRegistration`, registered in `di.ts`). It answers the number of the user's own threads with an unread
// message — the count of the Messages tile (`GET /api/communication/threads/unread-count`) — with the inbox page. Only
// for a user holding `communication.view` in that club.
import type { AllClubsContributor } from '../../account_links/services/all-clubs'
import { unreadCount, viewerOf } from './threads'

/** The token `account_links` reads (`allClubsContributorToken('communication')`). */
export const COMMUNICATION_ALL_CLUBS_CONTRIBUTOR = 'account_links.allClubs.communication'

export function createCommunicationAllClubsContributor(): AllClubsContributor {
  return {
    async actions(subject) {
      if (!(await subject.holds(['communication.view']))) return []
      const viewer = await viewerOf(subject.ctx)
      if (!viewer) return []
      const count = await unreadCount(viewer)
      return count > 0 ? [{ kind: 'messages_unread', count, detail: null, dueDate: null, path: '/club/messages' }] : []
    },
  }
}
