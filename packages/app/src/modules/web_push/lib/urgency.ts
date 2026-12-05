// Urgency (web push spec *Domain Vocabulary* → Urgent; REQ-WP06, Q-WP05; #1123): a session change is urgent when the
// session starts within 12 hours of sending (or started less than an hour ago); an unknown start is not urgent.
// Urgent pushes ignore quiet hours, go with `Urgency: high` and a 1-hour TTL.

export const URGENT_WINDOW_MS = 12 * 3_600_000
/** A session that started a moment ago is still worth the push (a late cancellation). */
const URGENT_GRACE_MS = 3_600_000

export function isUrgentSessionChange(sessionChange: boolean, startsAt: Date | null, now: Date): boolean {
  if (!sessionChange || !startsAt || Number.isNaN(startsAt.getTime())) return false
  const lead = startsAt.getTime() - now.getTime()
  return lead <= URGENT_WINDOW_MS && lead >= -URGENT_GRACE_MS
}
