// `account_links:account-closed` (guardian account spec BR-GA11, BR-GA4; Q-GA03; #1139): a person's departure closes
// their club account the day after their last day (`people.person.account_closed`); the club's cleanup then removes
// the closed user's row and, when one row of the account is left in another club, that row too. Persistent and
// idempotent: a second run finds nothing.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { runCleanup } from '../services/cleanup'

export const metadata = {
  event: 'people.person.account_closed',
  persistent: true,
  id: 'account_links:account-closed',
}

const payloadSchema = z.object({ tenantId: z.uuid(), organizationId: z.uuid() }).loose()

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  // Rows may exist from a time the switch was on: the cleanup runs whatever the switch says.
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await runCleanup(await createRequestContainer(), scope)
}
