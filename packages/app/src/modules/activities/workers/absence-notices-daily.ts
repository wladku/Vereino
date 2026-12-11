// `activities:absence-notices-daily` (absence notices spec *Events, Jobs, Notifications*; REQ-AN10, REQ-AN12; #1421):
// every day at 08:00 club time, first the club's open notices are re-applied to sessions that appeared or moved (the
// safety net behind the subscribers, `activities.absence_notice.apply_open`), then the return checks and retention run
// (`activities.absence_notice.daily`). The scheduler injects the registration's `tenantId` and `organizationId`; the
// worker re-validates them and dispatches the job commands with a session-less job context.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'
import { reapplyOpenNotices } from '../services/absence-notices-trigger'

export const metadata: WorkerMeta = {
  queue: 'activities-absence-notices-daily',
  id: 'activities:absence-notices-daily',
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  await reapplyOpenNotices(scope, {})
  const container = await createRequestContainer()
  const commandBus = container.resolve<CommandBus>('commandBus')
  await commandBus.execute('activities.absence_notice.daily', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

/** Run by the club job sweep with its claim; `clubJobWorker` hands the handler a trusted scope only (AC-G05, #591). */
export default clubJobWorker('activities:absence-notices-daily', handle)
