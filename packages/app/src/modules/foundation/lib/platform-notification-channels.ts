/**
 * Platform notification types that Vereino keeps in-app only (#1267, owner decision option 2, 2026-12-07).
 *
 * The platform's `auth` module creates `auth.password_reset.requested` and `auth.password_reset.completed`
 * for every password reset and account activation (`/api/auth/reset`, `/api/auth/reset/confirm`), and
 * `auth.role.assigned` / `auth.role.revoked` when a club gives a new member their role, all with the
 * channels `in_app` and `email`. Its e-mail strategy renders them in English, branded "Open Mercato",
 * with links into `/backend`, which a guardian, player or coach cannot use. The localized reset and
 * invitation e-mails stay the only messages a member gets; the panel's bell keeps the notices for staff.
 *
 * #1307 adds the two security alerts `auth.account.locked` and `auth.login.new_device` (non-opt-out, the same
 * English text and `/backend` links). The installed platform declares them but no code creates them yet (no staff
 * lockout, no new-device check), so nothing is silenced today; a platform upgrade that starts sending them must
 * bring a member-facing channel before they go back to e-mail (lesson `platform-notification-types-email-members`).
 */
export const IN_APP_ONLY_PLATFORM_NOTIFICATION_TYPES: readonly string[] = [
  'auth.password_reset.requested',
  'auth.password_reset.completed',
  'auth.role.assigned',
  'auth.role.revoked',
  'auth.account.locked',
  'auth.login.new_device',
]

const EMAIL_CHANNEL = 'email'

/** The part of a platform notification type definition this helper reads (its id and delivery channels). */
export type ChanneledNotificationType = { type: string; channels?: string[] }

/**
 * The platform's notification catalogue with the e-mail channel removed from the types in `typeIds`.
 * The channel set of a type is its delivery eligibility (`shouldDeliver`), so a type without `email`
 * is never e-mailed, whatever the recipient's preferences. A type that declares no channels (every
 * channel) or only `email` keeps `in_app`, never an empty set, which would hide it. Other types and
 * the input array are left untouched.
 */
export function withoutEmailChannel<T extends ChanneledNotificationType>(
  types: readonly T[],
  typeIds: readonly string[] = IN_APP_ONLY_PLATFORM_NOTIFICATION_TYPES,
): T[] {
  const restricted = new Set(typeIds)
  return types.map((type) => {
    if (!restricted.has(type.type)) return type
    const declared = type.channels ?? ['in_app']
    const channels = declared.filter((channel) => channel !== EMAIL_CHANNEL)
    return { ...type, channels: channels.length > 0 ? channels : ['in_app'] }
  })
}
