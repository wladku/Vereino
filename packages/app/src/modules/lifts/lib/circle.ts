// The circle of a session (parent lifts spec LF-D02, REQ-LF06, vocabulary *Eligible* / *Circle*; #922), composed from
// facts the service reads through contracts: the participants on the roster (narrowed by `lifts.calledUp`), the active
// guardians of the minors, the staff, and who joined lifts. Computed per session, never stored.

export type CircleFacts = {
  /** The participants of the session; `adult` on the session date. */
  participants: readonly { personId: string; adult: boolean }[]
  /** The active guardians of each minor participant, by ward id. */
  guardiansOf: ReadonlyMap<string, readonly string[]>
  /** The assigned coach and the group's coaches and assistants on the session date. */
  staff: readonly string[]
  /** The persons among the eligible ones who joined lifts (`join_lifts_at`). */
  consented: ReadonlySet<string>
}

export type Circle = {
  /** Guardians of the minors, the adult participants and the staff. */
  eligible: ReadonlySet<string>
  /** The eligible people who joined lifts, plus the staff. */
  members: ReadonlySet<string>
  staff: ReadonlySet<string>
  /** The minor participants each guardian takes part for, by guardian id. */
  wardsOf: ReadonlyMap<string, readonly string[]>
  adultParticipants: ReadonlySet<string>
  minorParticipants: ReadonlySet<string>
}

export function composeCircle(facts: CircleFacts): Circle {
  const staff = new Set(facts.staff)
  const adultParticipants = new Set<string>()
  const minorParticipants = new Set<string>()
  const wardsOf = new Map<string, string[]>()
  for (const participant of facts.participants) {
    if (participant.adult) {
      adultParticipants.add(participant.personId)
      continue
    }
    minorParticipants.add(participant.personId)
    for (const guardian of facts.guardiansOf.get(participant.personId) ?? []) {
      const wards = wardsOf.get(guardian) ?? []
      if (!wards.includes(participant.personId)) wards.push(participant.personId)
      wardsOf.set(guardian, wards)
    }
  }
  const eligible = new Set<string>([...wardsOf.keys(), ...adultParticipants, ...staff])
  const members = new Set<string>(staff)
  for (const id of eligible) if (facts.consented.has(id)) members.add(id)
  return { eligible, members, staff, wardsOf, adultParticipants, minorParticipants }
}

/** What the caller is on one session. */
export type CallerView = {
  personId: string
  /** Guardian, adult participant or staff of the session; otherwise the session reads as unknown (404). */
  eligible: boolean
  /** In the circle: sees and writes lifts. */
  member: boolean
  staff: boolean
  /** The caller's wards on the session's roster. */
  wards: readonly string[]
  adultParticipant: boolean
  /** A minor participant (a teen with an account): sees their own lift only (REQ-LF12). */
  minorParticipant: boolean
}

export function callerView(circle: Circle, personId: string): CallerView {
  return {
    personId,
    eligible: circle.eligible.has(personId),
    member: circle.members.has(personId),
    staff: circle.staff.has(personId),
    wards: circle.wardsOf.get(personId) ?? [],
    adultParticipant: circle.adultParticipants.has(personId),
    minorParticipant: circle.minorParticipants.has(personId),
  }
}

/** Whether the caller may read the session at all (eligible, or a minor participant who reads their own lift). */
export function mayRead(view: CallerView): boolean {
  return view.eligible || view.minorParticipant
}

/**
 * The passengers a requester may ask for: their wards on the roster, or themselves as an adult participant. Every
 * requested id must be one of them; an empty list is refused too.
 */
export function passengersAllowed(view: CallerView, passengerIds: readonly string[]): boolean {
  if (passengerIds.length === 0) return false
  const allowed = new Set<string>(view.wards)
  if (view.adultParticipant) allowed.add(view.personId)
  return passengerIds.every((id) => allowed.has(id))
}

/** The circle members who may decide for a passenger: the passenger (an adult) and their consenting guardians. */
export function decidersFor(circle: Circle, passengerIds: readonly string[]): Set<string> {
  const deciders = new Set<string>()
  for (const [guardian, wards] of circle.wardsOf) {
    if (circle.members.has(guardian) && wards.some((ward) => passengerIds.includes(ward))) deciders.add(guardian)
  }
  for (const id of passengerIds) if (circle.adultParticipants.has(id) && circle.members.has(id)) deciders.add(id)
  return deciders
}

/**
 * DD-SQ10 of the match call-up spec (#1927): after a call-up narrowed the participants (`lifts.calledUp`), the roster's
 * participants left out stay in the circle when they, or one of their active guardians, already hold an open offer, an
 * active request or a seat on the session — otherwise the circle check would answer 404 on a lift the family agreed.
 * Returns the participants in roster order.
 */
export function keepLiftParties(input: {
  rosterParticipantIds: readonly string[]
  narrowedIds: readonly string[]
  /** Drivers of open offers, requesters of active requests and active passengers of the session. */
  partyIds: ReadonlySet<string>
  /** The active guardians of the participants left out, by ward id. */
  guardiansOf: ReadonlyMap<string, readonly string[]>
}): string[] {
  const narrowed = new Set(input.narrowedIds)
  return input.rosterParticipantIds.filter(
    (id) =>
      narrowed.has(id) ||
      input.partyIds.has(id) ||
      (input.guardiansOf.get(id) ?? []).some((guardian) => input.partyIds.has(guardian)),
  )
}
