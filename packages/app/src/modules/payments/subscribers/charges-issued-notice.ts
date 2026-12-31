// `payments:charges-issued` (#2139, P63 of the gap analysis round 5; owner decision of 2026-12-30): after
// `payments.charge.created` of a generation run, each payer of a month's generation hears once what was issued for
// them (`payments.charges_issued`, e-mail and in the app). An event without a `generationId` (a manual, rental, order
// or settlement charge) is ignored, and so is a course issue (the service checks the run's kind). Persistent and
// idempotent: the dispatch key is one per month and payer, so a retried delivery sends nothing twice.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { sendChargesIssuedNotices } from '../services/charges-issued-notices'

export const metadata = {
  event: 'payments.charge.created',
  persistent: true,
  id: 'payments:charges-issued',
}

const payloadSchema = z.object({
  generationId: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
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
  await sendChargesIssuedNotices(await createRequestContainer(), scope, parsed.data.generationId)
}
