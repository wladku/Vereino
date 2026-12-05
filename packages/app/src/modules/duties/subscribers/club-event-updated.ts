// `duties:club-event-updated` (volunteer duty spec REQ-VD16, phase 5; #1130): after a change of the club event, one of its parts or a part's session (`activities.club_event.updated`), the open slots on the event as
// a whole are checked against it through `duties.club_event.changed` — a removed or cancelled event, or one without a
// planned part session, cancels them and tells their volunteers. Persistent and idempotent (a redelivered event finds
// nothing open); the daily job repeats the check, so a missed event heals within a day.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'

export const metadata = {
  event: 'activities.club_event.updated',
  persistent: true,
  id: 'duties:club-event-updated',
}

const payloadSchema = z.object({ id: z.uuid(), tenantId: z.uuid(), organizationId: z.uuid() }).loose()

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const container = await createRequestContainer()
  // The emitter's trusted scope wins over the payload's (the payload only repeats it).
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await container.resolve<CommandBus>('commandBus').execute('duties.club_event.changed', {
    input: { clubEventId: parsed.data.id },
    ctx: jobCommandContext(container, scope),
  })
}
