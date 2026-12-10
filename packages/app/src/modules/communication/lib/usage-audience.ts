// The message counts of the operator usage statistics (operator usage statistics spec *Metric catalogue* →
// `messages.staff`, `messages.family`; #1400): which acting roles are staff and which are a family, and the folding of
// per-role counts into the two metrics. A system message (`system`) and an unknown role count in neither.

/** Roles a member of staff writes in. */
export const STAFF_ACTING_ROLES = [
  'club_admin',
  'coordinator',
  'coach',
  'assistant',
  'treasurer',
  'facility_operator',
] as const

/** Roles a family writes in: a guardian, or a participant acting for themselves. */
export const FAMILY_ACTING_ROLES = ['guardian', 'self', 'participant', 'member', 'payer'] as const

export type MessageAudience = 'staff' | 'family'

/** The usage audience of an acting role, or null for a system message or an unknown role. */
export function messageAudienceOf(actingRole: string): MessageAudience | null {
  if ((STAFF_ACTING_ROLES as readonly string[]).includes(actingRole)) return 'staff'
  if ((FAMILY_ACTING_ROLES as readonly string[]).includes(actingRole)) return 'family'
  return null
}

/** Per-role message counts (`count` may come back from SQL as text) → the two metrics. */
export function messageCounts(rows: readonly { acting_role: string; count: number | string }[]): {
  'messages.staff': number
  'messages.family': number
} {
  const counts = { 'messages.staff': 0, 'messages.family': 0 }
  for (const row of rows) {
    const audience = messageAudienceOf(row.acting_role)
    if (audience) counts[`messages.${audience}`] += Number(row.count)
  }
  return counts
}
