// `open_events:daily` (open tournaments spec DD-OE13, `docs/compliance/retention.md` R27, R28; #1112): runs
// `open_events.entries.daily` for one club. The club job sweep hands the handler a trusted scope only.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'

export const metadata: WorkerMeta = {
  queue: 'open-events-daily',
  id: 'open_events:daily',
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  await container.resolve<CommandBus>('commandBus').execute('open_events.entries.daily', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

export default clubJobWorker('open_events:daily', handle)
