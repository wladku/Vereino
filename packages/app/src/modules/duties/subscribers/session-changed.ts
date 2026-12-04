// `duties:session-changed` (volunteer duty spec REQ-VD07, *Events* rows `activities.occurrence.updated`; #1126): a
// session moved in time shifts its open slots by the start's offset (`moved_at` lifts the cut-off) and tells the
// volunteers; a new place tells them. An event without `change`, a gathering time alone or a restore is ignored.
// Persistent: the shift compares the slot with the session's times and the place notice is keyed by the change's
// version, so a redelivery changes and sends nothing twice.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'

export const metadata = {
  event: 'activities.occurrence.updated',
  persistent: true,
  id: 'duties:session-changed',
}

const payloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  change: z.object({ kinds: z.array(z.string()).min(1) }).loose(),
  updatedAt: z.string().min(1).optional(),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const kinds = parsed.data.change.kinds.filter((kind) => kind === 'time' || kind === 'place')
  if (kinds.length === 0) return
  const container = await createRequestContainer()
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await container.resolve<CommandBus>('commandBus').execute('duties.session.changed', {
    input: {
      occurrenceId: parsed.data.id,
      kinds,
      ...(parsed.data.updatedAt ? { version: parsed.data.updatedAt } : {}),
    },
    ctx: jobCommandContext(container, scope),
  })
}
