// `activities:squad-notices` (match call-up spec *Events, Jobs, Notifications* row `activities.squad.sent`; REQ-SQ05,
// Q-SQ03; phase 2, #1928): the families of the children a send added are told they are called up, those of the
// children it removed that they no longer are (`services/squad-notices.ts`). Persistent and idempotent: one notice per
// child, kind and send.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { notifySquadSent } from '../services/squad-notices'

export const metadata = {
  event: 'activities.squad.sent',
  persistent: true,
  id: 'activities:squad-notices',
}

const payloadSchema = z.object({
  occurrenceId: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  added: z.array(z.uuid()).default([]),
  removed: z.array(z.uuid()).default([]),
  sentAt: z.string().min(1),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  // The emitter's trusted scope wins over the payload's (the payload only repeats it).
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  const container = await createRequestContainer()
  await notifySquadSent(container, scope, {
    occurrenceId: parsed.data.occurrenceId,
    added: parsed.data.added,
    removed: parsed.data.removed,
    sentAt: parsed.data.sentAt,
  })
}
