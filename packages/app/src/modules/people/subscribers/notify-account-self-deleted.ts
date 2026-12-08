// `people:notify-account-self-deleted` (Google Play spec *Events* row `people.account.self_deleted`, DD-GP06; #1192): a
// person deleted their own login — the club administrators are told and the person (a minor's guardians) gets the
// confirmation. Persistent and idempotent: the dispatch keys carry the deletion's id (the payload's `id`), so a redelivery sends nothing twice.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { notifyAccountSelfDeleted } from '../services/departure-notices'

export const metadata = {
  event: 'people.account.self_deleted',
  persistent: true,
  id: 'people:notify-account-self-deleted',
}

const payloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  personId: z.uuid(),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  // The emitter's trusted scope wins over the payload's (the payload only repeats it).
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await notifyAccountSelfDeleted(await createRequestContainer(), scope, {
    deletionId: parsed.data.id,
    personId: parsed.data.personId,
  })
}
