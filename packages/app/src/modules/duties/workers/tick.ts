// `duties:tick` (volunteer duty spec REQ-VD12, REQ-VD13, VD-D05; phase 3, #1128): runs `duties.send_reminders` for one
// club every 15 minutes — the day-before (18:00) and 2-hour reminders of each volunteer and the one "still unfilled"
// notice of a slot 24 h before its start. The club job sweep hands the handler a trusted scope.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'
import { DUTIES_TICK_JOB } from '../lib/club-jobs'

export const metadata: WorkerMeta = {
  queue: 'duties-tick',
  id: DUTIES_TICK_JOB,
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  await container.resolve<CommandBus>('commandBus').execute('duties.send_reminders', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

export default clubJobWorker(DUTIES_TICK_JOB, handle)
