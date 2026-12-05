// `POST /api/account_links/handoffs/redeem` (guardian account spec DD-GA04, DD-GA05, BR-GA6, BR-GA7; #1139): after
// the "Continue as …" tap the host club spends a `link` or `switch` code and signs the person in as its own club user.
// The session goes through the same second-factor gate as a password sign-in, so a person holding a second-factor role
// in any linked club passes the second factor here too (the gate asks `holdsSecondFactorRequirement`, which ORs in the
// `foundation.sessionPolicy` hook), and a staff role in any linked club narrows the session to the staff idle timeout
// (`issueUserSession`). Sessions stay per club address: nothing is shared across hosts.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { NextResponse } from 'next/server'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { issueUserSession, jobCommandContext, setSessionCookies, withSecondFactorGate } from '@/modules/foundation'
import { accountLinksErrors } from '../api/errors'
import type { LinkResult } from '../commands/memberships'
import type { ClubScope } from '../data/queries'
import { emitAccountLinksEvent } from '../events'
import { inspectHandoff } from './handoffs'
import { redeemSwitch } from './links'

const logger = createLogger('account_links.redeem')

/** Where the person lands after a link or a switch without a return path. */
export const LANDING_PATH = '/club'

/** Runs the link command for a checked `link` code and emits `.linked` for each row it wrote, after the commit. */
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
  return result.userId
}

/**
 * Redeems `rawCode` on the host club's address and answers the sign-in: 200 with the session cookies and `redirect`,
 * or the second-factor gate's `pending` answer. `gateRequest` is an unread copy of the request (the gate reads it).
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
  let redirect = LANDING_PATH
  if (link.purpose === 'link') {
    userId = await redeemLink(container, host, link.id)
  } else {
    const switched = await redeemSwitch(container, host, rawCode)
    userId = switched.userId
    redirect = switched.returnPath ?? LANDING_PATH
  }
  const user = await findOneWithDecryption(
    em.fork(),
    User,
    { id: userId, tenantId: host.tenantId, organizationId: host.organizationId, deletedAt: null },
    {},
    host,
  )
  if (!user || !user.isConfirmed) return accountLinksErrors.throw('handoff_expired')
  return withSecondFactorGate(gateRequest, async () => {
    const issued = await issueUserSession(container, user, host, { remember: false })
    const response = NextResponse.json({ ok: true, token: issued.token, redirect })
    setSessionCookies(response, issued)
    return response
  })
}
