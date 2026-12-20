// `activities:delete-calendar-feeds-on-account-closed` (calendar subscription feed spec REQ-CF08, *Events* row
// "Account deletion"; #1827): a person's login was deleted (`people.persons.close_account` or the member's own
// "Delete account") — that user's calendar feeds in the club are deleted. Until this runs the feed already answers
// 404 (the active-holder check finds no user). Persistent; idempotent (a second run deletes nothing).
import type { EntityManager } from '@mikro-orm/postgresql'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { z } from 'zod'
import { deleteCalendarFeedsOfUser } from '../data/queries'

export const metadata = {
  event: 'people.person.account_closed',
  persistent: true,
  id: 'activities:delete-calendar-feeds-on-account-closed',
}

const payloadSchema = z.object({ tenantId: z.uuid(), organizationId: z.uuid(), userId: z.uuid() })

export default async function handle(payload: unknown): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const { tenantId, organizationId, userId } = parsed.data
  const container = await createRequestContainer()
  const em = container.resolve<EntityManager>('em').fork()
  await deleteCalendarFeedsOfUser(em, { tenantId, organizationId }, userId)
}
