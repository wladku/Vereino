// `duties:daily` (volunteer duty spec REQ-VD08, REQ-VD01, REQ-VD07; #1126): runs `duties.purge_expired` for one club —
// deletes the slots and sign-ups of slots that ended more than 13 months ago (Q-VD05), closes what is still open while
// duties are off, checks open slots against their sessions and reports volunteers no longer eligible for a slot to its
// coordinators (#1217). The club job sweep hands the handler a trusted scope.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'
import { DUTIES_DAILY_JOB } from '../lib/club-jobs'

export const metadata: WorkerMeta = {
  queue: 'duties-daily',
  id: DUTIES_DAILY_JOB,
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  await container.resolve<CommandBus>('commandBus').execute('duties.purge_expired', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

export default clubJobWorker(DUTIES_DAILY_JOB, handle)
