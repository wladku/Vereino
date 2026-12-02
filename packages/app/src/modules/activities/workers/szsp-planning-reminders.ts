// `activities:szsp-planning-reminders` (SZSP copy view spec REQ-SZ04, DD-SZ10; #1020): every day at 08:00 club time the
// school sessions of the next SZSP planning period that are not marked as planned are reminded about, one digest per
// recipient and period, through `activities.szsp.planning_reminders`. The scheduler injects the registration's
// `tenantId` and `organizationId`; the worker re-validates them and dispatches the job command with a session-less job
// context. A club without a PZPN certification level returns at once.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'

export const metadata: WorkerMeta = {
  queue: 'activities-szsp-planning-reminders',
  id: 'activities:szsp-planning-reminders',
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  const commandBus = container.resolve<CommandBus>('commandBus')
  await commandBus.execute('activities.szsp.planning_reminders', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

/** Run by the club job sweep with its claim; `clubJobWorker` hands the handler a trusted scope only (AC-G05, #591). */
export default clubJobWorker('activities:szsp-planning-reminders', handle)
