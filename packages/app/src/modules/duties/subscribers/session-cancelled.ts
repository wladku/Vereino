// `duties:session-cancelled` (volunteer duty spec REQ-VD07, *Events* row `activities.occurrence.cancelled`; #1126):
// every open slot of the cancelled session is cancelled, its active sign-ups end and the volunteers are told, through
// `duties.session.cancelled` run with a session-less job context in the session's club. Persistent and repeat-safe (a
// redelivered event finds nothing open); a restored session restores nothing. A session settled as not held after its
// end (`afterEnd`, #1948) ends its slots quietly: no volunteer is told.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'

export const metadata = {
  event: 'activities.occurrence.cancelled',
  persistent: true,
  id: 'duties:session-cancelled',
}

const payloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  afterEnd: z.boolean().optional(),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const container = await createRequestContainer()
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await container.resolve<CommandBus>('commandBus').execute('duties.session.cancelled', {
    input: { occurrenceId: parsed.data.id, ...(parsed.data.afterEnd === true ? { quiet: true } : {}) },
    ctx: jobCommandContext(container, scope),
  })
}
