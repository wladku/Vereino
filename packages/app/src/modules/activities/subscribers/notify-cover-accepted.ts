// `activities:notify-cover-accepted` (coach substitutions spec *Events, Jobs, Notifications*; #1581): after
// `activities.cover_request.accepted`, under `coordinator`, the confirmers are asked and the requester told (`activities.cover_accepted`, push). Never the user who acted. Persistent and idempotent: grouped by the request,
// so a retried delivery refreshes the same notice.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { notifyCoverAccepted } from '../services/cover-notice'

export const metadata = {
  event: 'activities.cover_request.accepted',
  persistent: true,
  id: 'activities:notify-cover-accepted',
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
  await notifyCoverAccepted(await createRequestContainer(), scope, parsed.data.id, parsed.data.actorUserId ?? null)
}
