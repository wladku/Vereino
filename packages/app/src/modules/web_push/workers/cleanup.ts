// `web_push:cleanup` (web push spec REQ-WP10, REQ-WP13, Q-WP12; #1123): daily, one club — deletes dead and unconfirmed
// subscriptions and settled rows older than 30 days. The club job sweep hands the handler a trusted scope only.
import type { WorkerMeta } from '@open-mercato/queue'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, type TrustedScope } from '@/modules/foundation'
import { WEB_PUSH_CLEANUP_JOB } from '../lib/club-jobs'
import { cleanupClub } from '../services/outbox'

export const metadata: WorkerMeta = {
  queue: 'web_push-cleanup',
  id: WEB_PUSH_CLEANUP_JOB,
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  await cleanupClub(await createRequestContainer(), scope)
}

export default clubJobWorker(WEB_PUSH_CLEANUP_JOB, handle)
