// `web_push:deliver` (web push spec DD-WP07; #1123): one job per due push row, `{ deliveryId, tenantId,
// organizationId }` written by the server. The worker leases the row and sends it; a send problem never throws into
// the queue, so the row — not the queue strategy — decides the retries, and the sweep picks up anything left.
import type { QueuedJob, WorkerMeta } from '@open-mercato/queue'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { z } from 'zod'
import { DELIVER_QUEUE, deliverRow } from '../services/outbox'

export const metadata: WorkerMeta = {
  queue: DELIVER_QUEUE,
  id: 'web_push:deliver',
  concurrency: 5,
}

const jobSchema = z.object({ deliveryId: z.uuid(), tenantId: z.uuid(), organizationId: z.uuid() })

export default async function handle(job: QueuedJob<Record<string, unknown>>): Promise<void> {
  const parsed = jobSchema.safeParse(job.payload)
  if (!parsed.success) return
  const { deliveryId, tenantId, organizationId } = parsed.data
  await deliverRow(await createRequestContainer(), { tenantId, organizationId }, deliveryId)
}
