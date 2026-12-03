// `open_events:club-event-cancelled` (open tournaments spec DD-OE03, *Events* → `activities.club_event.cancelled`; #1111):
// re-reads the club event's facts into its open event — the cached start and end, and whether it is cancelled.
// Persistent and idempotent (`services/club-event-sync.ts`).
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { syncClubEvent } from '../services/club-event-sync'

export const metadata = {
  event: 'activities.club_event.cancelled',
  persistent: true,
  id: 'open_events:club-event-cancelled',
}

const payloadSchema = z.object({ id: z.uuid(), tenantId: z.uuid(), organizationId: z.uuid() }).loose()

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  // The emitter's trusted scope wins over the payload's (the payload only repeats it).
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await syncClubEvent(await createRequestContainer(), scope, parsed.data.id)
}
