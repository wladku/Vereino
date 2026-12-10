// `activities:apply-absence-notices-on-moved` (absence notices spec *Events* rows `activities.occurrence.updated`, a
// move into or out of a notice's range, REQ-AN04; #1420): a session was moved, restored or otherwise announced
// (`change` in the payload) — the club's open absence notices are re-applied (`activities.absence_notice.apply_open`,
// idempotent). A silent update (coach, deadline) changes no coverage and is ignored. Persistent.
import { z } from 'zod'
import { reapplyOpenNotices } from '../services/absence-notices-trigger'

export const metadata = {
  event: 'activities.occurrence.updated',
  persistent: true,
  id: 'activities:apply-absence-notices-on-moved',
}

const payloadSchema = z.object({
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  change: z.unknown().optional(),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success || parsed.data.change == null) return
  await reapplyOpenNotices(
    {
      tenantId: ctx.tenantId ?? parsed.data.tenantId,
      organizationId: ctx.organizationId ?? parsed.data.organizationId,
    },
    {},
  )
}
