// `POST /api/account_links/handoffs/redeem` (guardian account spec DD-GA04, DD-GA05, DD-GA06, BR-GA6, BR-GA7; #1139,
// #1222): after the "Continue as …" tap the host club spends a `link` or `switch` code and signs the person in as its
// own club user. The code alone never opens that user's session: the second-factor gate runs with `stepUp`, so every
// redeem asks for a fresh one-time code e-mailed to this club user's own login address (DD-GA06), whatever the
// person's roles, and only the verified code issues the session. A person holding a second-factor role in any linked
// club keeps that club's rules too (the gate asks `holdsSecondFactorRequirement`, which ORs in the
// `foundation.sessionPolicy` hook, and applies the Google rule of DD-2F06), and a staff role in any linked club
// narrows the session to the staff idle timeout (`issueUserSession`). Sessions stay per club address: nothing is
// shared across hosts. A switch from the admin panel's switcher (E39-S07, #1148) returns to `/backend` only when the
// club's own user holds a staff role there (`switchLanding`); a member there lands on `/club`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { NextResponse } from 'next/server'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import type { AuthService } from '@open-mercato/core/modules/auth/services/authService'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { issueUserSession, jobCommandContext, setSessionCookies, withSecondFactorGate } from '@/modules/foundation'
import { accountLinksErrors } from '../api/errors'
import type { LinkResult } from '../commands/memberships'
import type { ClubScope } from '../data/queries'
import { switchLanding } from '../lib/rules'
import { emitAccountLinksEvent } from '../events'
import { clubDisplay } from './clubs'
import { inspectHandoff } from './handoffs'
import { redeemSwitch } from './links'
import { emailOfUser, sendLinked } from './mails'

const logger = createLogger('account_links.redeem')

/** Where the person lands after a link or a switch without a return path. */
export const LANDING_PATH = '/club'

/**
 * Runs the link command for a checked `link` code and, after the commit, emits `.linked` for each row it wrote and sends
 * the joined club account one "account linked" e-mail (#1220). A refused link throws before either happens; the spent
 * code makes a second redeem impossible, so the mail goes out once.
 */
async function redeemLink(container: AwilixContainer, host: ClubScope, handoffId: string): Promise<string> {
  const { result } = await container
    .resolve<CommandBus>('commandBus')
    .execute<unknown, LinkResult>('account_links.memberships.link', {
      input: { handoffId },
      ctx: jobCommandContext(container, host),
    })
  const emitted: Promise<void>[] = [
    emitAccountLinksEvent(
      'account_links.membership.linked',
      {
        id: result.membershipId,
        tenantId: result.tenantId,
        organizationId: result.organizationId,
        membershipId: result.membershipId,
        linkedVia: 'invitation',
      },
      { persistent: true, tenantId: result.tenantId, organizationId: result.organizationId },
    ),
  ]
  const origin = result.origin
  const originMembershipId = origin.membershipId
  if (originMembershipId) {
    emitted.push(
      emitAccountLinksEvent(
        'account_links.membership.linked',
        {
          id: originMembershipId,
          tenantId: origin.tenantId,
          organizationId: origin.organizationId,
          membershipId: originMembershipId,
          linkedVia: 'origin',
        },
        { persistent: true, tenantId: origin.tenantId, organizationId: origin.organizationId },
      ),
    )
  }
  await Promise.all(emitted).catch((error: unknown) => {
    logger.warn('An account link event could not be emitted', { err: error })
  })
  // The link is committed: a failed read for the mail must not turn it into an error response.
  try {
    const em = container.resolve<EntityManager>('em').fork()
    const [email, joined, from] = await Promise.all([
      emailOfUser(em, host, result.userId),
      clubDisplay(container, host, em),
      clubDisplay(container, { tenantId: origin.tenantId, organizationId: origin.organizationId }, em),
    ])
    if (email) await sendLinked(container, { to: email, scope: host, clubName: joined.name, otherClubName: from.name })
  } catch (error: unknown) {
    logger.warn('The account linked e-mail could not be prepared', { err: error })
  }
  return result.userId
}

/**
 * Redeems `rawCode` on the host club's address and answers the second-factor gate's `pending` answer: the e-mail code
 * to this club user's own address, after which `verify` issues the session and goes to `redirect`. `gateRequest` is an
 * unread copy of the request (the gate reads it).
 */
export async function redeemHandoff(
  container: AwilixContainer,
  host: ClubScope,
  rawCode: unknown,
  gateRequest: Request,
): Promise<Response> {
  const em = container.resolve<EntityManager>('em').fork()
  const link = await inspectHandoff(container, em, rawCode, host, ['link', 'switch'])
  let userId: string
  let returnPath: string | null = null
  if (link.purpose === 'link') {
    userId = await redeemLink(container, host, link.id)
  } else {
    const switched = await redeemSwitch(container, host, rawCode)
    userId = switched.userId
    returnPath = switched.returnPath ?? null
  }
  const user = await findOneWithDecryption(
    em.fork(),
    User,
    { id: userId, tenantId: host.tenantId, organizationId: host.organizationId, deletedAt: null },
    {},
    host,
  )
  if (!user || !user.isConfirmed) return accountLinksErrors.throw('handoff_expired')
  // The roles of this club's own user in this club only (REQ-GA06), read only for a panel return path.
  const roles = returnPath ? await container.resolve<AuthService>('authService').getUserRoles(user, host.tenantId) : []
  const redirect = switchLanding(returnPath, roles, LANDING_PATH)
  return withSecondFactorGate(
    gateRequest,
    async () => {
      const issued = await issueUserSession(container, user, host, { remember: false })
      const response = NextResponse.json({ ok: true, token: issued.token, redirect })
      setSessionCookies(response, issued)
      return response
    },
    { stepUp: true },
  )
}
