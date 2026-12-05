// `open_events:club-event-cancelled` (open tournaments spec DD-OE03, *Events* → `activities.club_event.cancelled`; #1111):
// re-reads the club event's facts into its open event — the cached start and end, and whether it is cancelled.
// Persistent and idempotent (`services/club-event-sync.ts`). Phase 2 (#1112, REQ-OE10, J-OE07): then the open and
// accepted entries of a cancelled event become `cancelled` and their entrants are e-mailed, through
// `open_events.entries.cancel_for_event` run with a session-less job context in the event's club (a redelivery finds
// no open entry left). The scope is the emitter's trusted one only (`activities` emits with it, and the queue worker
// passes it on): this run writes and e-mails, so a delivery without it does nothing and the daily job's cancellation
// sweep (`open_events.entries.daily`) closes the entries instead (#1133).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'
import { syncClubEvent } from '../services/club-event-sync'

export const metadata = {
  event: 'activities.club_event.cancelled',
  persistent: true,
  id: 'open_events:club-event-cancelled',
}

const payloadSchema = z.object({ id: z.uuid() }).loose()

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  // Never the payload's scope (AGENTS.md): it only repeats the emitter's, and a payload is not trusted.
  if (!ctx.tenantId || !ctx.organizationId) return
  const scope = { tenantId: ctx.tenantId, organizationId: ctx.organizationId }
  const container = await createRequestContainer()
  await syncClubEvent(container, scope, parsed.data.id)
  await container.resolve<CommandBus>('commandBus').execute('open_events.entries.cancel_for_event', {
    input: { clubEventId: parsed.data.id },
    ctx: jobCommandContext(container, scope),
  })
}
