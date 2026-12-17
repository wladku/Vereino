// Shared client pieces of the attendance statistics pages and widgets (E51, D-068; #1687).

/** The phone page of one group's attendance statistics. */
export function groupAttendanceStatsHref(groupId: string): string {
  return `/club/attendance/groups/${encodeURIComponent(groupId)}`
}

/** The read of one person's own attendance statistics (the guardian's and the member's card; #1707). */
export function personAttendanceStatsApi(personId: string): string {
  return `/api/activities/attendance-stats/persons/${encodeURIComponent(personId)}`
}
