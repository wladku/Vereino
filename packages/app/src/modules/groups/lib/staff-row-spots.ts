// The staff-row injection spots of the group pages (#1599): one spot per staff row (coach or assistant) of the roster
// on `/club/groups/[id]` and on the Roster tab of `/backend/groups/groups/[id]`, so any module can show a small widget
// next to a staff member without `groups` knowing what it is. Without a registered widget the spot renders nothing.

/** The spot of a staff card on the club group page (`/club/groups/[id]`). */
export const CLUB_GROUP_STAFF_ROW_SPOT = 'vereino:club:group:staff-row'

/** The spot of a staff row on the Roster tab of the backend group record (`/backend/groups/groups/[id]`). */
export const BACKEND_GROUP_STAFF_ROW_SPOT = 'vereino:backend:group:staff-row'

/** The membership roles that make a roster row a staff row. */
export const STAFF_ROLES = ['coach', 'assistant'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]

/** What a staff-row widget receives: the group, the staff member's person id and their role in the group. */
export type StaffRowSpotContext = { groupId: string; personId: string; role: StaffRole }

/** Whether a membership role is a staff role. */
export function isStaffRole(role: string | null): role is StaffRole {
  return role !== null && (STAFF_ROLES as readonly string[]).includes(role)
}

/**
 * The context of the staff-row spot for one roster row, or null when the row gets no spot: a participant, or a row
 * without a person.
 */
export function staffRowSpotContext(
  groupId: string,
  row: { personId: string | null; role: string | null },
): StaffRowSpotContext | null {
  if (!row.personId || !isStaffRole(row.role)) return null
  return { groupId, personId: row.personId, role: row.role }
}
