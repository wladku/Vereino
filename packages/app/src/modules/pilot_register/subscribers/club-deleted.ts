// `pilot_register:club-deleted` (pilot register spec *Events* → `club_core.club.deleted`; #993): the deleted club's
// row becomes `ended` with `club_deleted_at`; it is never deleted (the operator's business record). Repeat-safe.
// Retention (operator usage statistics spec REQ-US10, DD-US13; #1398): the club's usage rows
// (`pilot_register_usage_days`, operator scope) and monthly snapshots stay with the register row; nothing here or in
// the daily job ever prunes them, and `club_core delete-club` deletes only rows of the club's own tenant. TEST-US07.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { runForClub } from '../services/club-events'

export const metadata = {
  event: 'club_core.club.deleted',
  persistent: true,
  id: 'pilot_register:club-deleted',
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
  await runForClub(await createRequestContainer(), club, 'pilot_register.pilots.club_deleted')
}
