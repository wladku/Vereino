// The per-person cap (web push spec *Domain Vocabulary* → Per-person cap; REQ-WP09, Q-WP06; #1124): at most six
// non-urgent pushes reach a device in any rolling hour; the next one in that hour is sent as the one collapsed notice
// ("You have new notifications in Vereino", tag `vereino-collapsed`) and every further one is settled `collapsed`.
// Urgent pushes and the test push are never capped and never counted. The count is per device (subscription): one
// notification reaches each of a person's devices once, so "six pushes an hour" holds on every phone the person holds.

export const PERSON_HOURLY_CAP = 6
export const CAP_WINDOW_MS = 3_600_000

/** The tag and `Topic` of the collapsed notice (RFC 8030 §5.4: URL-safe base64 characters, at most 32). */
export const COLLAPSED_TAG = 'vereino-collapsed'

export type CapDecision = 'send' | 'collapse_notice' | 'collapsed'

/**
 * What happens to one due push: `send` it as written, send the `collapse_notice` instead, or settle it `collapsed`.
 * `sentInWindow` counts the device's other non-urgent pushes sent (or being sent) in the last hour, the collapsed
 * notice excluded; `noticeInWindow` says whether the collapsed notice already went out in that hour.
 */
export function capDecision(input: {
  urgent: boolean
  category: string
  sentInWindow: number
  noticeInWindow: boolean
}): CapDecision {
  if (input.urgent || input.category === 'test') return 'send'
  if (input.sentInWindow < PERSON_HOURLY_CAP) return 'send'
  return input.noticeInWindow ? 'collapsed' : 'collapse_notice'
}

export function capWindowStart(now: Date): Date {
  return new Date(now.getTime() - CAP_WINDOW_MS)
}
