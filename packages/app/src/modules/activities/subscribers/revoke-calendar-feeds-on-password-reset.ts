// `activities:revoke-calendar-feeds-on-password-reset` (calendar subscription feed spec REQ-CF09; owner decision on
// #1954): the user set a new password through the reset link (`POST /api/auth/reset/confirm`), which ended every
// session of the user. Their calendar feeds in the club end with it. Persistent; idempotent.
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { revokeFeedsAfterPasswordChange } from '../services/calendar-feed-revocation'

export const metadata = {
  event: 'auth.password.reset.completed',
  persistent: true,
  id: 'activities:revoke-calendar-feeds-on-password-reset',
}

export default async function handle(payload: unknown): Promise<void> {
  const event = (payload ?? {}) as { id?: unknown; tenantId?: unknown; organizationId?: unknown }
  const container = await createRequestContainer()
  await revokeFeedsAfterPasswordChange(
    container,
    { userId: event.id, tenantId: event.tenantId, organizationId: event.organizationId },
    'reset',
  )
}
