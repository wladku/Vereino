// The calendar feeds end with the holder's password (calendar subscription feed spec REQ-CF09; owner decision on
// #1954, 2026-12-25): when a user's password is changed (by the user or for them), reset through the e-mail link, or
// copied from a linked club account, every personal calendar feed address that user holds in that club ends in the
// same step, as their sessions do. The three subscribers of this module call `revokeFeedsAfterPasswordChange`; an
// ordinary sign-out emits none of these events and keeps the feeds. Other people's feeds (another guardian of the same
// child) are never touched. Logs counts only, never a token.
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { z } from 'zod'
import { revokeCalendarFeedsOfUserIn } from '../data/queries'

const logger = createLogger('activities').child({ component: 'calendar-feed-revocation' })

/** The ids every one of the three events carries: the user and the club the password changed in. */
const payloadSchema = z.object({ tenantId: z.uuid(), organizationId: z.uuid(), userId: z.uuid() })

export type PasswordChangePayload = z.infer<typeof payloadSchema>

/** Revokes the user's live feeds in the club the payload names; a payload without one club's ids changes nothing. */
export async function revokeFeedsAfterPasswordChange(
  container: AwilixContainer,
  payload: unknown,
  source: 'changed' | 'reset' | 'linked_copy',
): Promise<number> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return 0
  const { tenantId, organizationId, userId } = parsed.data
  const revoked = await revokeCalendarFeedsOfUserIn(container, { tenantId, organizationId }, userId)
  if (revoked > 0) {
    logger.info('Calendar feeds revoked after a password change', { tenantId, organizationId, source, revoked })
  }
  return revoked
}
