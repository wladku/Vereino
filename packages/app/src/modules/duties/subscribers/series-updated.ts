// `duties:series-updated` (volunteer duty spec REQ-VD07, *Events* row `activities.activity.updated` /
// `activities.activity.deleted`; #1126): a series edit names no sessions and a series delete removes them, so the open
// slots of the activity are checked against `occurrenceFacts` — sessions gone or cancelled cancel their slots, moved
// ones shift them, the volunteers are told. Idempotent; the daily job repeats it, so a missed event heals within a day.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'

export const metadata = {
  event: 'activities.activity.updated',
  persistent: true,
  id: 'duties:series-updated',
}

const payloadSchema = z.object({ id: z.uuid(), tenantId: z.uuid(), organizationId: z.uuid() }).loose()

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const container = await createRequestContainer()
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await container.resolve<CommandBus>('commandBus').execute('duties.activity.changed', {
    input: { activityId: parsed.data.id },
    ctx: jobCommandContext(container, scope),
  })
}
