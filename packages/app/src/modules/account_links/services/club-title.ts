// The `foundation.clubTitle` hook of `account_links` (guardian account spec phase 5, DD-GA12, REQ-GA08; #1143): of the
// recipients of one notification batch, the users with a membership row in their own club — BR-GA4 keeps a row only
// while its account links at least two clubs — and that club's short name. One own-club read of the rows and the
// club's display data; nothing of another club is read.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubTitleHook, ClubTitlePrefix } from '@/modules/foundation'
import { membershipsOfUsers } from '../data/queries'
import { clubDisplay } from './clubs'

export function createClubTitleHook(container: AwilixContainer): ClubTitleHook {
  return {
    async linkedRecipients(userIds, scope): Promise<ClubTitlePrefix> {
      const em = container.resolve<EntityManager>('em').fork()
      const rows = await membershipsOfUsers(em, scope, userIds)
      if (rows.length === 0) return { club: '', userIds: [] }
      const display = await clubDisplay(container, scope, em)
      return { club: display.shortName, userIds: rows.map((row) => row.userId) }
    },
  }
}
