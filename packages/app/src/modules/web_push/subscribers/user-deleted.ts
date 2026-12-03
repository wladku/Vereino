// `web_push:user-deleted` (web push spec REQ-WP13, Q-WP12; #1123): a deleted platform user's devices, preferences and
// delivery rows are deleted in the emitter's tenant and organization. Persistent and idempotent.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { deleteUserRows } from '../services/own-rows'

export const metadata = {
  event: 'auth.user.deleted',
  persistent: true,
  id: 'web_push:user-deleted',
}

const payloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid().nullable().optional(),
  organizationId: z.uuid().nullable().optional(),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const tenantId = ctx.tenantId ?? parsed.data.tenantId
  const organizationId = ctx.organizationId ?? parsed.data.organizationId
  if (!tenantId || !organizationId) return
  await deleteUserRows(await createRequestContainer(), { tenantId, organizationId }, parsed.data.id)
}
