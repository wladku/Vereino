// `lifts:lifts-disabled` (parent lifts spec REQ-LF01, LF-D08, *Events* row `club_core.settings.updated`; #922): after
// any change of the club settings, `lifts.reconcile_disabled` reads the current switch and, while lifts are off, closes
// every open offer and request and cancels every future agreed lift with a notice to both sides. Reading the current
// value (not the transition) makes an action-log undo that turns lifts off clean up the same way; switching on again
// reopens nothing. The daily job repeats it.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'

export const metadata = {
  event: 'club_core.settings.updated',
  persistent: true,
  id: 'lifts:lifts-disabled',
}

const payloadSchema = z.object({ tenantId: z.uuid(), organizationId: z.uuid() }).loose()

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  const tenantId = ctx.tenantId ?? (parsed.success ? parsed.data.tenantId : null)
  const organizationId = ctx.organizationId ?? (parsed.success ? parsed.data.organizationId : null)
  if (!tenantId || !organizationId) return
  const container = await createRequestContainer()
  await container.resolve<CommandBus>('commandBus').execute('lifts.reconcile_disabled', {
    input: {},
    ctx: jobCommandContext(container, { tenantId, organizationId }),
  })
}
