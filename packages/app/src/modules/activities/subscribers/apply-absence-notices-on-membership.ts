// `activities:apply-absence-notices-on-membership` (absence notices spec *Events* row `groups.membership.created`,
// REQ-AN04; #1420): a person joined a group — their open absence notices are re-applied, so the new group's sessions
// in a notice's range get the "no" (`activities.absence_notice.apply_open` for that person, idempotent). Persistent.
import { z } from 'zod'
import { reapplyOpenNotices } from '../services/absence-notices-trigger'

export const metadata = {
  event: 'groups.membership.created',
  persistent: true,
  id: 'activities:apply-absence-notices-on-membership',
}

const payloadSchema = z.object({
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  personId: z.uuid(),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  await reapplyOpenNotices(
    {
      tenantId: ctx.tenantId ?? parsed.data.tenantId,
      organizationId: ctx.organizationId ?? parsed.data.organizationId,
    },
    { personId: parsed.data.personId },
  )
}
