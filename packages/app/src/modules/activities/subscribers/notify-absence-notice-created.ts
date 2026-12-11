// `activities:notify-absence-notice-created` (absence notices spec *Events, Jobs, Notifications* row
// `activities.absence_notice.created` / `updated`, REQ-AN09, J-AN05; phase 2, #1421): the coaches of the covered
// sessions starting within 24 hours are told, and the guardians when a coach or the ward reported it (`services/absence-notice-notify.ts`).
// Persistent and idempotent: a coach is told once per notice and club day; the guardians' notice is grouped by the notice.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { notifyCoachesOfNotice, notifyGuardiansOfNotice } from '../services/absence-notice-notify'

export const metadata = {
  event: 'activities.absence_notice.created',
  persistent: true,
  id: 'activities:notify-absence-notice-created',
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
  await notifyGuardiansOfNotice(container, scope, { noticeId: parsed.data.id, actorUserId })
}
