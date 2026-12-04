// `web_push:sweep` (web push spec DD-WP07, REQ-WP06; #1123): every 5 minutes, one club — sends the rows that waited
// for the end of quiet hours or for a retry. The club job sweep hands the handler a trusted scope only.
import type { WorkerMeta } from '@open-mercato/queue'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, type TrustedScope } from '@/modules/foundation'
import { WEB_PUSH_SWEEP_JOB } from '../lib/club-jobs'
import { sweepClub } from '../services/outbox'

export const metadata: WorkerMeta = {
  queue: 'web_push-sweep',
  id: WEB_PUSH_SWEEP_JOB,
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  await sweepClub(await createRequestContainer(), scope)
}

export default clubJobWorker(WEB_PUSH_SWEEP_JOB, handle)
