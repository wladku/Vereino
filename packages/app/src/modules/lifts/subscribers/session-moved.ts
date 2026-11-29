// `lifts:session-moved` (parent lifts spec REQ-LF07, Q-LF09, *Events* row `activities.occurrence.updated`; #922): when
// a planned session's time or place moves (or its gathering time, for lifts to it), each agreed lift is flagged "the
// time changed, confirm" until both sides confirm, and both sides are told. An event without `change` is ignored, as is
// a restore. Persistent: the notices are keyed by the version the change wrote, so a redelivery sends nothing twice.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'

export const metadata = {
  event: 'activities.occurrence.updated',
  persistent: true,
  id: 'lifts:session-moved',
}

const payloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  change: z.object({ kinds: z.array(z.enum(['time', 'place', 'gathering', 'restored'])).min(1) }).loose(),
  updatedAt: z.string().min(1),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const kinds = parsed.data.change.kinds.filter((kind) => kind !== 'restored')
  if (kinds.length === 0) return
  const version = new Date(parsed.data.updatedAt)
  const container = await createRequestContainer()
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await container.resolve<CommandBus>('commandBus').execute('lifts.session.moved', {
    input: {
      occurrenceId: parsed.data.id,
      kinds,
      ...(Number.isNaN(version.getTime()) ? {} : { now: version.toISOString() }),
    },
    ctx: jobCommandContext(container, scope),
  })
}
