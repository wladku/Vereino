// `activities:notify-cover-withdrawn` (#1605, coach substitutions spec *Events, Jobs, Notifications*): after
// `activities.cover_request.withdrawn`, the colleague who had accepted the request is told the cover is no longer needed
// (`activities.cover_withdrawn`, push). Nothing for a request withdrawn while still open; never the user who acted.
// Persistent and idempotent: grouped by the request, so a retried delivery refreshes the same notice.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { notifyCoverWithdrawn } from '../services/cover-notice'

export const metadata = {
  event: 'activities.cover_request.withdrawn',
  persistent: true,
  id: 'activities:notify-cover-withdrawn',
}

const payloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  actorUserId: z.uuid().nullable().optional(),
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
  await notifyCoverWithdrawn(await createRequestContainer(), scope, parsed.data.id, parsed.data.actorUserId ?? null)
}
