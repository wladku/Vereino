// "Delete account" (Google Play spec DD-GP06, REQ-GP06; E40-S03 #1192): the facts the page and the command decide on,
// read in the club's scope for the session's own person: the blockers (the club's last active administrator, cash of
// a cash handover still held — the `payments` notice `cash_held` through the departure contributor), the person's age
// and whether the login has a Google/Facebook link. With the command's EntityManager inside its transaction, or with
// a fork for the page's read.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CalendarDate } from '@vereino/core'
import { userLinkCount } from '@/modules/foundation'
import {
  accountDeleteBlockers,
  accountDeletionView,
  type AccountDeleteBlocker,
  type AccountDeletionView,
} from '../lib/account-deletion'
import { mayFileDepartureRequest } from '../lib/departure-rules'
import { isLastClubAdmin } from './account-guards'
import { paymentNotices } from './erasure'

type ClubScope = { tenantId: string; organizationId: string }

/** The blockers of the person's deletion on `today`, in a fixed order. One query at a time: `em` may be a transaction. */
export async function accountDeletionBlockers(
  em: EntityManager,
  container: AwilixContainer,
  scope: ClubScope,
  personId: string,
  today: CalendarDate,
): Promise<AccountDeleteBlocker[]> {
  const lastClubAdmin = await isLastClubAdmin(em, container, scope, personId, today)
  const notices = await paymentNotices(em, container, scope, personId, today)
  return accountDeleteBlockers({ lastClubAdmin, cashHeld: notices.some((notice) => notice.code === 'cash_held') })
}

/** What `GET /api/people/me/account` answers for the session's person and user. */
export async function accountDeletionState(
  container: AwilixContainer,
  scope: ClubScope,
  person: { id: string; birthDate: string | null },
  userId: string,
  today: CalendarDate,
): Promise<AccountDeletionView> {
  const em = container.resolve<EntityManager>('em').fork()
  const blockers = await accountDeletionBlockers(em, container, scope, person.id, today)
  return accountDeletionView({
    blockers,
    adult: mayFileDepartureRequest(person.birthDate, today),
    socialLinkCount: await userLinkCount(container, scope, userId),
  })
}
