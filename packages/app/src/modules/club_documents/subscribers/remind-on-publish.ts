// `club_documents:remind-on-publish` (participation declarations spec *Events* row `club_documents.version.published`,
// REQ-PD07; #1697): after a version that asks again is published, its confirmers are reminded once
// (`services/reminders.ts`). Persistent and repeat-safe: the dispatch keys make a redelivered event send nothing twice.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { remindOnPublish } from '../services/reminders'

export const metadata = {
  event: 'club_documents.version.published',
  persistent: true,
  id: 'club_documents:remind-on-publish',
}

const payloadSchema = z.object({
  documentId: z.uuid(),
  versionId: z.uuid(),
  asksAgain: z.boolean(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success || !parsed.data.asksAgain) return
  const container = await createRequestContainer()
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await remindOnPublish(container, scope, { documentId: parsed.data.documentId, versionId: parsed.data.versionId })
}
