// `pilot_register:club-created` (pilot register spec *Events* → `club_core.club.created`, REQ-PR01; #993): the new
// club's register row, `awaiting_activation`, counted only on production. Persistent and repeat-safe (one row per club).
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { runForClub } from '../services/club-events'

export const metadata = {
  event: 'club_core.club.created',
  persistent: true,
  id: 'pilot_register:club-created',
}

const payloadSchema = z.object({ tenantId: z.uuid(), organizationId: z.uuid() })

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const club = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await runForClub(await createRequestContainer(), club, 'pilot_register.pilots.create_for_club')
}
