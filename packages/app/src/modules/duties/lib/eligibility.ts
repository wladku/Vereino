// Who may take a duty slot (volunteer duty spec VD-D03, REQ-VD03, vocabulary *Eligible*; #1126), composed from facts the
// service reads through contracts: the participants of the audience's rosters on the session date with their age, and
// the active guardians of the minors. Computed per slot, never stored; no consent switch (signing up is the person's
// own act).

export type AudienceFacts = {
  /** The participants of the audience's groups on the session date; `adult` on that date. */
  participants: readonly { personId: string; adult: boolean }[]
  /** The active guardians of each minor participant, by ward id. */
  guardiansOf: ReadonlyMap<string, readonly string[]>
}

export type AudienceCircle = {
  /** The active guardians of the minor participants and the adult participants: they may sign up. */
  eligible: ReadonlySet<string>
  /** The minor participants: they see the slots and write nothing (403 `duties_minor_read_only`). */
  minors: ReadonlySet<string>
}

export function composeAudience(facts: AudienceFacts): AudienceCircle {
  const eligible = new Set<string>()
  const minors = new Set<string>()
  for (const participant of facts.participants) {
    if (participant.adult) {
      eligible.add(participant.personId)
      continue
    }
    minors.add(participant.personId)
    for (const guardian of facts.guardiansOf.get(participant.personId) ?? []) eligible.add(guardian)
  }
  return { eligible, minors }
}

/** What a reader is on one slot: may take it, sees it read-only (a minor participant), or does not see it. */
export type SlotAccess = 'eligible' | 'minor' | 'none'

export function accessOf(circle: AudienceCircle, personId: string | null): SlotAccess {
  if (!personId) return 'none'
  if (circle.eligible.has(personId)) return 'eligible'
  if (circle.minors.has(personId)) return 'minor'
  return 'none'
}

/** A membership period of a person in a group (club-zone dates, `validTo` inclusive or open). */
export type StaffMembership = {
  groupId: string
  role: string
  validFrom: string
  validTo: string | null
}

/** A session as the roster staff check reads it: its group, its club-zone date and its assigned coach. */
export type StaffSession = { id: string; groupId: string; occurrenceDate: string; coachPersonId: string | null }

/**
 * The sessions among `sessions` whose roster staff `personId` is (vocabulary *Staff of the session*, the roster part): a
 * coach or assistant of the session's group on its date, or the session's assigned coach. The lists across sessions
 * (the unfilled view, the row badge; #1174) read it from one batch of the person's memberships instead of each roster.
 */
export function rosterStaffSessions(
  personId: string | null,
  memberships: readonly StaffMembership[],
  sessions: readonly StaffSession[],
): Set<string> {
  const staffOf = new Set<string>()
  if (!personId) return staffOf
  const leads = memberships.filter((row) => row.role === 'coach' || row.role === 'assistant')
  for (const session of sessions) {
    const onRoster = leads.some(
      (row) =>
        row.groupId === session.groupId &&
        row.validFrom <= session.occurrenceDate &&
        (row.validTo === null || row.validTo >= session.occurrenceDate),
    )
    if (onRoster || session.coachPersonId === personId) staffOf.add(session.id)
  }
  return staffOf
}

/**
 * The daily job's eligibility check (volunteer duty spec *Transitions*, "Volunteer leaves the group or club"; #1217): the
 * active sign-ups whose person is no longer eligible for their slot — they left the slot's group or lost the
 * guardianship of its child. `circleOf` gives the slot's audience now, or null when its target is unknown (the session
 * and event reconciliations end those slots); such sign-ups are not reported.
 */
export function ineligibleSignups<T extends { personId: string; slotId: string }>(
  signups: readonly T[],
  circleOf: (slotId: string) => AudienceCircle | null,
): T[] {
  return signups.filter((signup) => {
    const circle = circleOf(signup.slotId)
    return circle !== null && accessOf(circle, signup.personId) !== 'eligible'
  })
}
