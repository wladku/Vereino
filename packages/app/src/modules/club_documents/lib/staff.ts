// What a staff member reaches in `club_documents` (participation declarations spec *Users, Permissions, and Scope*,
// phase 2; REQ-PD06, REQ-PD07, REQ-PD09, REQ-PD14; #1698), from the record grants of the scope contract, never a role
// name: the club administrator reaches the whole club; the section coordinator the groups of their sections (status,
// remind, paper, confirmation print, version print of their sections' and groups' documents); the coach the groups
// they coach (status, read-only); the treasurer prints document versions of the whole club and nothing else. The paper
// date rule lives here too. Pure.
import type { CalendarDate, Scope } from '@vereino/core'

export type StaffReach = {
  /** The club administrator: every group, every document. */
  clubWide: boolean
  /** The sections the caller coordinates. */
  coordinatorSectionIds: ReadonlySet<string>
  /** Group (and session) ids of the caller's coach grants; only the group ids ever match a group. */
  coachIds: ReadonlySet<string>
  /** The treasurer: prints every document version, reads no status. */
  treasurer: boolean
}

function idsOf(grants: Scope, kind: 'coordinator' | 'coach'): Set<string> {
  return new Set(grants.filter((grant) => grant.kind === kind).flatMap((grant) => [...(grant.ids ?? [])]))
}

export function staffReach(grants: Scope): StaffReach {
  return {
    clubWide: grants.some((grant) => grant.kind === 'club_admin'),
    coordinatorSectionIds: idsOf(grants, 'coordinator'),
    coachIds: idsOf(grants, 'coach'),
    treasurer: grants.some((grant) => grant.kind === 'treasurer'),
  }
}

export type GroupRef = { id: string; sectionId: string | null }

/** Whether the caller sees the confirmation status of the participants of a group. */
export function seesGroup(reach: StaffReach, group: GroupRef): boolean {
  return (
    reach.clubWide ||
    reach.coachIds.has(group.id) ||
    (group.sectionId !== null && reach.coordinatorSectionIds.has(group.sectionId))
  )
}

/** Whether the caller reminds and records paper for the participants of a group (never a coach). */
export function managesGroup(reach: StaffReach, group: GroupRef): boolean {
  return reach.clubWide || (group.sectionId !== null && reach.coordinatorSectionIds.has(group.sectionId))
}

/** Whether the caller holds any staff reach that shows a status at all. */
export function hasStatusReach(reach: StaffReach): boolean {
  return reach.clubWide || reach.coordinatorSectionIds.size > 0 || reach.coachIds.size > 0
}

/**
 * Whether the caller prints a blank document version (REQ-PD14): the administrator and the treasurer every one; the
 * coordinator those of their sections and of their sections' groups (`sectionId` is the document's section, or the
 * section of its group; null for a club-wide document).
 */
export function printsVersion(reach: StaffReach, sectionId: string | null): boolean {
  return reach.clubWide || reach.treasurer || (sectionId !== null && reach.coordinatorSectionIds.has(sectionId))
}

/**
 * The problem of the date on a paper (REQ-PD09): not after today, not before the version was published (both club
 * dates).
 */
export function paperDateProblem(
  confirmedOn: CalendarDate,
  publishedOn: CalendarDate,
  today: CalendarDate,
): 'future' | 'before_publish' | null {
  if (confirmedOn > today) return 'future'
  if (confirmedOn < publishedOn) return 'before_publish'
  return null
}

/** The instant stored for the date on a paper: noon UTC, the same calendar date in every European club zone. */
export function paperInstant(confirmedOn: CalendarDate): Date {
  return new Date(`${confirmedOn}T12:00:00.000Z`)
}
