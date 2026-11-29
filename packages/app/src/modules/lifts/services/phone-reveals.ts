// REQ-LF06: the first time a viewer sees the counterpart's phone of a lift, one action-log entry (ids only), written by
// the command `lifts.audit.phone_revealed` (#922). A failure here never hides the lift.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { phoneRevealLogged } from '../data/queries'
import type { LiftsScope } from './directory'

export async function logPhoneReveals(
  ctx: CommandRuntimeContext,
  scope: LiftsScope,
  userId: string,
  requestIds: readonly string[],
): Promise<void> {
  if (requestIds.length === 0) return
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const bus = ctx.container.resolve<CommandBus>('commandBus')
  for (const requestId of requestIds) {
    if (await phoneRevealLogged(em, scope, requestId, userId)) continue
    await bus.execute('lifts.audit.phone_revealed', { input: { requestId }, ctx })
  }
}
