// `activities:notify-absence-notice-updated` (absence notices spec *Events, Jobs, Notifications* row
// `activities.absence_notice.created` / `updated`, REQ-AN09; phase 2, #1421): the coaches of the covered
// sessions starting within 24 hours are told (`services/absence-notice-notify.ts`).
// Persistent and idempotent: a coach is told once per notice and club day.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { notifyCoachesOfNotice } from '../services/absence-notice-notify'

export const metadata = {
  event: 'activities.absence_notice.updated',
  persistent: true,
  id: 'activities:notify-absence-notice-updated',
}

const payloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  occurrenceIds: z.array(z.string()).default([]),
  actorUserId: z.uuid().nullable().optional(),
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
  const actorUserId = parsed.data.actorUserId ?? null
  await notifyCoachesOfNotice(container, scope, {
    noticeId: parsed.data.id,
    occurrenceIds: parsed.data.occurrenceIds,
    actorUserId,
  })
}
