// `activities:revoke-calendar-feeds-on-password-changed` (calendar subscription feed spec REQ-CF09; owner decision on
// #1954): the platform's `auth.users.update` set a new password — the user's own change on `PUT /api/auth/profile`
// or one set for them — and ended every session of the user. Their calendar feeds in the club end with it. Persistent:
// delivered inline right after the change, and retried by the worker if that run fails; idempotent (a second run finds
// no live feed).
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { revokeFeedsAfterPasswordChange } from '../services/calendar-feed-revocation'

export const metadata = {
  event: 'auth.password.changed',
  persistent: true,
  id: 'activities:revoke-calendar-feeds-on-password-changed',
}

export default async function handle(payload: unknown): Promise<void> {
  const event = (payload ?? {}) as { id?: unknown; tenantId?: unknown; organizationId?: unknown }
  const container = await createRequestContainer()
  await revokeFeedsAfterPasswordChange(
    container,
    { userId: event.id, tenantId: event.tenantId, organizationId: event.organizationId },
    'changed',
  )
}
