// `activities:revoke-calendar-feeds-on-linked-password-copied` (calendar subscription feed spec REQ-CF09; owner
// decision on #1954): `account_links` copied a person's new own password into their linked account in this club
// (`account_links.password.copied`) and ended that account's sessions. The person changed the password once, so their
// calendar feeds end in every linked club, not only in the club where they typed it. Persistent; idempotent.
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { revokeFeedsAfterPasswordChange } from '../services/calendar-feed-revocation'

export const metadata = {
  event: 'account_links.password.copied',
  persistent: true,
  id: 'activities:revoke-calendar-feeds-on-linked-password-copied',
}

export default async function handle(payload: unknown): Promise<void> {
  const container = await createRequestContainer()
  await revokeFeedsAfterPasswordChange(container, payload, 'linked_copy')
}
