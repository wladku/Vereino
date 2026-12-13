// `activities:monthly-coach-summary` (coach substitutions spec *Events, Jobs, Notifications*; REQ-CS08, Q-CS08; #1583):
// every day at 07:00 club time; from the 2nd of a month the previous month's coach summary is sent once
// (`activities.coach_summary.monthly`), so a missed run on the 2nd catches up the next day. The scheduler injects the
// registration's `tenantId` and `organizationId`; the worker re-validates them and dispatches the job command with a
// session-less job context.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'

export const metadata: WorkerMeta = {
  queue: 'activities-monthly-coach-summary',
  id: 'activities:monthly-coach-summary',
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  const commandBus = container.resolve<CommandBus>('commandBus')
  await commandBus.execute('activities.coach_summary.monthly', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

/** Run by the club job sweep with its claim; `clubJobWorker` hands the handler a trusted scope only (AC-G05, #591). */
export default clubJobWorker('activities:monthly-coach-summary', handle)
