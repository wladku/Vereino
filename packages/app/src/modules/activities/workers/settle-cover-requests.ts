// `activities:cover-requests` (coach substitutions spec *Events, Jobs*, BR-CS4, BR-CS5; #1581): every 15 minutes the
// cover requests at their deadline are settled and the coordinators told about requests still open 24 hours before,
// through `activities.cover_requests.settle`. The scheduler injects the registration's `tenantId` and `organizationId`;
// the worker re-validates them and dispatches the job command with a session-less job context.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'

export const metadata: WorkerMeta = {
  queue: 'activities-cover-requests',
  id: 'activities:cover-requests',
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  const commandBus = container.resolve<CommandBus>('commandBus')
  await commandBus.execute('activities.cover_requests.settle', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

/** Run by the club job sweep with its claim, or by a per-club schedule of the old setup (#629). */
export default clubJobWorker('activities:cover-requests', handle)
