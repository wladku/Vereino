// `account_links:password-self-changed` (guardian account spec phase 2, J-GA03, DD-GA06, BR-GA8; #1140): the person
// changed their own password at one club (`foundation.password.self_changed`, emitted only by `PUT /api/auth/profile`
// for the session user); the new hash is copied into the person's other linked club accounts. Not persistent: it runs
// inline before the profile answer leaves, and a club it could not reach is retried by the daily
// `account_links:cleanup`. The club comes from the trusted emit scope, never from the payload alone.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { changedAtOf } from '../lib/password-sync'
import { syncOwnPassword } from '../services/password-sync'

export const metadata = {
  event: 'foundation.password.self_changed',
  persistent: false,
  id: 'account_links:password-self-changed',
}

const payloadSchema = z.object({ userId: z.uuid(), changedAt: z.string() }).loose()

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  const changedAt = parsed.success ? changedAtOf(parsed.data.changedAt) : null
  if (!parsed.success || !changedAt || !ctx.tenantId || !ctx.organizationId) return
  await syncOwnPassword(
    await createRequestContainer(),
    { tenantId: ctx.tenantId, organizationId: ctx.organizationId },
    parsed.data.userId,
    changedAt,
  )
}
