// `account_links:cleanup` (guardian account spec *Events, Jobs*; Q-GA03; #1139): once a day, deletes the club's link
// codes used or expired 24 hours ago or earlier and the account links of the club's closed accounts (BR-GA4, BR-GA11).
// The club job sweep hands the worker a trusted scope; it dispatches `account_links.cleanup` with a session-less job
// context (acting role `system`).
import type { WorkerMeta } from '@open-mercato/queue'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, type TrustedScope } from '@/modules/foundation'
import { runCleanup } from '../services/cleanup'

export const metadata: WorkerMeta = {
  queue: 'account-links-cleanup',
  id: 'account_links:cleanup',
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  await runCleanup(await createRequestContainer(), scope)
}

/** Run by the club job sweep with its claim (#629); `clubJobWorker` hands the handler a trusted scope only. */
export default clubJobWorker('account_links:cleanup', handle)
