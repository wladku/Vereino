// `payments:cash-handover-reminders` (#2053): daily at 09:00 club time, `payments.cash_handovers.remind_pending`
// reminds the club administrators and treasurers once of each cash handover pending for more than three days. The
// scheduler injects the registration's `tenantId` and `organizationId`; the worker re-validates them and dispatches the
// job command with a session-less job context. It holds no logic.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'

export const metadata: WorkerMeta = {
  queue: 'payments-cash-handover-reminders',
  id: 'payments:cash-handover-reminders',
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  const commandBus = container.resolve<CommandBus>('commandBus')
  await commandBus.execute('payments.cash_handovers.remind_pending', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

/** Run by the club job sweep with its claim (#629); `clubJobWorker` hands the handler a trusted scope only (#591). */
export default clubJobWorker('payments:cash-handover-reminders', handle)
