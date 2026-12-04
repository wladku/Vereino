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
