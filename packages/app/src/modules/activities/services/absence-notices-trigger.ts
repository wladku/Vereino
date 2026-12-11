// The subscribers' way into `activities.absence_notice.apply_open` (absence notices spec *Events*; #1420): a job
// context of the event's club, so the command authorizes the `system_job` grant of exactly that organization. Skips a
// club with no open notice without opening a transaction.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext, type TrustedScope } from '@/modules/foundation'
import { AbsenceNotice } from '../data/entities'

export async function reapplyOpenNotices(scope: TrustedScope, input: { personId?: string }): Promise<void> {
  const container = await createRequestContainer()
  const em = container.resolve<EntityManager>('em').fork()
  const any = await em.count(AbsenceNotice, {
    ...scope,
    deletedAt: null,
    status: 'active',
    ...(input.personId ? { personId: input.personId } : {}),
  })
  if (any === 0) return
  const commandBus = container.resolve<CommandBus>('commandBus')
  await commandBus.execute('activities.absence_notice.apply_open', {
    input,
    ctx: jobCommandContext(container, scope),
  })
}
