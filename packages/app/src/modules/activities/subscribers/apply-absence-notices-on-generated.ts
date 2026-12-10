// `activities:apply-absence-notices-on-generated` (absence notices spec *Events* row `activities.occurrence.generated`,
// REQ-AN04; #1420): sessions were created or changed by a series write — the club's open absence notices are
// re-applied, so a session that appeared in a notice's range gets the person's "no" and one that left it gets its
// declaration back (`activities.absence_notice.apply_open`, idempotent). Persistent.
import { z } from 'zod'
import { reapplyOpenNotices } from '../services/absence-notices-trigger'

export const metadata = {
  event: 'activities.occurrence.generated',
  persistent: true,
  id: 'activities:apply-absence-notices-on-generated',
}

const payloadSchema = z.object({
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  createdIds: z.array(z.string()).default([]),
  updatedIds: z.array(z.string()).default([]),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success || parsed.data.createdIds.length + parsed.data.updatedIds.length === 0) return
  await reapplyOpenNotices(
    {
      tenantId: ctx.tenantId ?? parsed.data.tenantId,
      organizationId: ctx.organizationId ?? parsed.data.organizationId,
    },
    {},
  )
}
