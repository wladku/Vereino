// `web_push:notification-created` (web push spec DD-WP01, REQ-WP05; #1123): every in-app notification Vereino creates
// through the platform emits `notifications.created`; an allow-listed one is copied to a push on each active device of
// its recipient. The payload only names the notification: tenant, organization, recipient and type are read from the
// stored row (a missing row, or a recipient that differs from the payload, is a skip). Persistent and idempotent.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { enqueueForNotification } from '../services/outbox'

export const metadata = {
  event: 'notifications.created',
  persistent: true,
  id: 'web_push:notification-created',
}

const payloadSchema = z.object({
  notificationId: z.uuid(),
  recipientUserId: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid().nullable().optional(),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  await enqueueForNotification(await createRequestContainer(), {
    notificationId: parsed.data.notificationId,
    recipientUserId: parsed.data.recipientUserId,
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId ?? null,
  })
}
