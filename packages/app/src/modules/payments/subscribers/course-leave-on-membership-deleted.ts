// `payments:course-leave-on-membership-deleted` (course fees spec *Events, Jobs, Notifications* → `groups.membership.deleted`,
// REQ-CF09; #1492): a membership of a group was deleted — the person's course fees of that group reconcile their leave
// settlement (`services/course-leaves.ts`): a leave inside the term gets a proposal under the club's rule, a changed
// leave day or a restored membership supersedes the old one. Persistent and idempotent; the daily pass catches a miss.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { reconcileLeavesOfMembership } from '../services/course-leaves'

export const metadata = {
  event: 'groups.membership.deleted',
  persistent: true,
  id: 'payments:course-leave-on-membership-deleted',
}

const payloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  groupId: z.uuid(),
  personId: z.uuid(),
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
  await reconcileLeavesOfMembership(await createRequestContainer(), scope, {
    groupId: parsed.data.groupId,
    personId: parsed.data.personId,
  })
}
