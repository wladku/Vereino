// How the families of a club activated their accounts (gap analysis round 3, P27; owner decision 2026-12-27 on #2050):
// the counts-only split behind the shell command `people invitations status`. Pure: the service reads each family
// contact's account state, personal invitation links and whether a password-setup link is still live, and the split is
// decided here. Nothing persisted says how an account was activated (no migration, by the owner's decision), so the
// channel is read from the links the person used — see `activationChannel` for the limits.
import type { AccountState } from '@vereino/core'

/** One personal invitation link of a person (`people_invitation_links`), only the columns the split reads. */
export type StatusLink = {
  /** Null for a link the reminder job issued; a staff member's id for a coach's link or a re-send (Q-FI05). */
  createdByUserId: string | null
  usedCount: number
  lastUsedAt: Date | null
  expiresAt: Date
  revokedAt: Date | null
}

/** One family contact (an active guardian of a participant, or an adult participant without one). */
export type StatusContact = {
  accountState: AccountState
  links: readonly StatusLink[]
  /** The account holds an unused, unexpired password-setup link (the first e-mail, a "Resend invite" or a started link). */
  liveSetupLink: boolean
}

/** How an active account counts. */
export type ActivationChannel = 'first_email' | 'reminder_link' | 'staff_link'

/** How one contact counts; `null` for a contact without an invitation (no account, or a blocked one). */
export type InvitationStatus = ActivationChannel | 'still_invited' | 'expired'

/**
 * The channel of an active account: the most recently used personal link (by `lastUsedAt`; a used link without a time
 * counts as the oldest) — a link without a creator came from the reminder job, any other from staff — or the first
 * e-mail when no link was ever used. Limits (no column records the channel): an account that opened a link but set the
 * password from the first e-mail counts by the link (once, never twice); an account activated without any link (the
 * first e-mail, the platform's "Resend invite", a social sign-in) counts as the first e-mail.
 */
export function activationChannel(links: readonly StatusLink[]): ActivationChannel {
  let latest: StatusLink | null = null
  for (const link of links) {
    if (link.usedCount <= 0) continue
    if (!latest || usedAt(link) > usedAt(latest)) latest = link
  }
  if (!latest) return 'first_email'
  return latest.createdByUserId === null ? 'reminder_link' : 'staff_link'
}

function usedAt(link: StatusLink): number {
  return link.lastUsedAt ? link.lastUsedAt.getTime() : Number.NEGATIVE_INFINITY
}

/**
 * How one contact counts at `now`: an active account by `activationChannel`; an invited account `still_invited` while
 * it holds a live way in (a live password-setup link, or an unrevoked personal link that has not expired), else
 * `expired`; `null` for no account or a blocked one (not an invitation the report follows).
 */
export function invitationStatus(contact: StatusContact, now: Date): InvitationStatus | null {
  if (contact.accountState === 'active') return activationChannel(contact.links)
  if (contact.accountState !== 'invited') return null
  const liveLink = contact.links.some((link) => link.revokedAt === null && link.expiresAt > now)
  return contact.liveSetupLink || liveLink ? 'still_invited' : 'expired'
}

/** The command's answer: counts only, never a name, e-mail or id. */
export type InvitationStatusCounts = {
  invited: number
  activatedFirstEmail: number
  activatedReminderLink: number
  activatedStaffLink: number
  stillInvited: number
  expired: number
}

const COUNT_KEYS = {
  first_email: 'activatedFirstEmail',
  reminder_link: 'activatedReminderLink',
  staff_link: 'activatedStaffLink',
  still_invited: 'stillInvited',
  expired: 'expired',
} as const satisfies Record<InvitationStatus, keyof InvitationStatusCounts>

/** The counts of the contacts; `invited` is every contact the report follows (the sum of the other five). */
export function invitationStatusCounts(contacts: readonly StatusContact[], now: Date): InvitationStatusCounts {
  const counts: InvitationStatusCounts = {
    invited: 0,
    activatedFirstEmail: 0,
    activatedReminderLink: 0,
    activatedStaffLink: 0,
    stillInvited: 0,
    expired: 0,
  }
  for (const contact of contacts) {
    const status = invitationStatus(contact, now)
    if (status === null) continue
    counts.invited += 1
    counts[COUNT_KEYS[status]] += 1
  }
  return counts
}
