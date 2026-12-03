// `activities:release-picture-files` (#1052; event photos spec DD-I12, retention rule R25): every day at 04:30 club time
// the stored files of deleted pictures whose release after the commit failed are released again, through
// `activities.club_event_pictures.release_files`. The scheduler injects the registration's `tenantId` and
// `organizationId`; the worker re-validates them and dispatches the job command with a session-less job context.
import type { WorkerMeta } from '@open-mercato/queue'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, jobCommandContext, type TrustedScope } from '@/modules/foundation'

export const metadata: WorkerMeta = {
  queue: 'activities-release-picture-files',
  id: 'activities:release-picture-files',
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  const commandBus = container.resolve<CommandBus>('commandBus')
  await commandBus.execute('activities.club_event_pictures.release_files', {
    input: {},
    ctx: jobCommandContext(container, scope),
  })
}

/** Run by the club job sweep with its claim; `clubJobWorker` hands the handler a trusted scope only (AC-G05, #591). */
export default clubJobWorker('activities:release-picture-files', handle)
