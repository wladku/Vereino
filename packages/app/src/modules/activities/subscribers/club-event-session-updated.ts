// `activities:club-event-session-updated` (open tournaments spec DD-OE03; #1111): a session moved, was restored or
// changed — when it is the one-off session of a club event part, the club event's facts (its span) may have changed,
// so `activities.club_event.updated` follows (ids only). Persistent; a repeated delivery emits the event again, which
// its consumers read as "re-read the facts".
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { announceClubEventOfSession } from '../services/club-event-session'

export const metadata = {
  event: 'activities.occurrence.updated',
  persistent: true,
  id: 'activities:club-event-session-updated',
}

const payloadSchema = z.object({ id: z.uuid(), tenantId: z.uuid(), organizationId: z.uuid() }).loose()

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await announceClubEventOfSession(await createRequestContainer(), scope, parsed.data.id)
}
