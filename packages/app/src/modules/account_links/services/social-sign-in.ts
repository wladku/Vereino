// The `account_links.socialSignIn` mapping (guardian account spec phase 2, J-GA03, DD-GA03, REQ-GA03; #1140): a Google
// or Facebook sign-in started on club B's address whose identity link sits on the person's account in club A signs in
// as B's own user. Foundation's `findLinkForSignIn` found the link (D-027) and asks this mapping: it reads the link
// user's own row in the link's club, runs the DD-GA03 read of the account's rows and answers the row of the club whose
// address the sign-in started on — only when that club's user is live. Off while `VEREINO_ACCOUNT_LINKS` is off.
// The answer never opens B's session by itself: foundation marks it `viaLinkedClub` and asks B's own proof, a one-time
// code e-mailed to B's user's login address (DD-GA06, #1222).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { SocialSignInMapping } from '@/modules/foundation'
import { membershipsOfAccount, ownMembership } from '../data/queries'
import { accountLinksEnabled } from '../lib/rules'
import { clubUser } from './links'

export function createSocialSignIn(container: AwilixContainer): SocialSignInMapping {
  return {
    async userInClub(found, tenantId) {
      if (!accountLinksEnabled(process.env)) return null
      const em = container.resolve<EntityManager>('em').fork()
      const own = await ownMembership(
        em,
        { tenantId: found.tenantId, organizationId: found.organizationId },
        found.userId,
      )
      if (!own) return null
      const row = (await membershipsOfAccount(em, own.accountId)).find((other) => other.tenantId === tenantId)
      if (!row) return null
      const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
      return (await clubUser(em, scope, row.userId)) ? { userId: row.userId, ...scope } : null
    },
  }
}
