// `activities:szsp-deadline-reminders` (SZSP copy view spec REQ-SZ09, DD-SZ10; #1022): every hour the school sessions
// whose attendance SZSP locks within 24 h and that are not marked as copied are reminded about, once per session, one
// digest per recipient and run, through `activities.szsp.deadline_reminders`. The scheduler injects the registration's
// `tenantId` and `organizationId`; the worker re-validates them and dispatches the job command with a session-less job
// context. A club without a PZPN certification level returns at once.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'

export const metadata: WorkerMeta = {
  queue: 'activities-szsp-deadline-reminders',
  id: 'activities:szsp-deadline-reminders',
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  const commandBus = container.resolve<CommandBus>('commandBus')
  await commandBus.execute('activities.szsp.deadline_reminders', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

/** Run by the club job sweep with its claim; `clubJobWorker` hands the handler a trusted scope only (AC-G05, #591). */
export default clubJobWorker('activities:szsp-deadline-reminders', handle)
