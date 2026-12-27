// `training:outline-returned-notice` (season plan and inspection pack spec phase 3, *Events* →
// `training.outline.reviewed`, AF-4; #2028): a returned outline's author gets an in-app notice
// (`services/review-notice.ts`). Persistent, so the platform retries a failed delivery; repeat-safe, since the dispatch
// key names the outline and the review time. An approval sends nothing.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { sendReturnedNotice } from '../services/review-notice'

export const metadata = {
  event: 'training.outline.reviewed',
  persistent: true,
  id: 'training:outline-returned-notice',
}

const payloadSchema = z.object({
  outlineId: z.uuid(),
  decision: z.enum(['approve', 'return']),
  authorPersonId: z.uuid(),
  reviewedAt: z.string().min(1),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success || parsed.data.decision !== 'return') return
  // The emitter's trusted scope wins over the payload's (the payload only repeats it).
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  const container = await createRequestContainer()
  await sendReturnedNotice(container, scope, {
    outlineId: parsed.data.outlineId,
    authorPersonId: parsed.data.authorPersonId,
    reviewedAt: parsed.data.reviewedAt,
  })
}
