// `lifts:daily` (parent lifts spec REQ-LF07, REQ-LF01; #922): runs `lifts.purge_expired` for one club — deletes the
// lifts of sessions that ended more than 30 days ago and closes what is still open while lifts are off. The club job
// sweep hands the handler a trusted scope only.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'
import { LIFTS_DAILY_JOB } from '../lib/club-jobs'

export const metadata: WorkerMeta = {
  queue: 'lifts-daily',
  id: LIFTS_DAILY_JOB,
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  await container.resolve<CommandBus>('commandBus').execute('lifts.purge_expired', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

export default clubJobWorker(LIFTS_DAILY_JOB, handle)
