// Families of the fairness view (volunteer duty spec REQ-VD15, VD-D06, vocabulary *Family*; phase 4, #1129): the
// guardians who share at least one active minor ward among the section's participants form one family (connected
// components, so two parents of one child — and a parent's new partner who guards a half-sibling — count together); an
// adult participant who guards nobody there is a family alone; a volunteer with a duty in the period who belongs to no
// such family now (the child left the section) is listed alone too, so no duty drops out of the view. Computed on read;
// nothing is stored. Pure: the service reads the facts through the contracts.

export type FamilyFacts = {
  /** The section's participants now, `adult` on that date. */
  participants: readonly { personId: string; adult: boolean }[]
  /** The active guardians of each minor participant, by ward id. */
  guardiansOf: ReadonlyMap<string, readonly string[]>
  /** The people with a duty of the section in the period (they appear even when no longer in a family). */
  volunteers: readonly string[]
}

export type Family = {
  /** The adults who do the duties: guardians, adult participants, volunteers; sorted. */
  memberIds: string[]
  /** The minor participants the family's guardians look after; sorted. */
  wardIds: string[]
}

function find(parents: Map<string, string>, id: string): string {
  let root = id
  while (parents.get(root) !== root) root = parents.get(root) as string
  // Path compression keeps the next lookups short.
  let node = id
  while (node !== root) {
    const next = parents.get(node) as string
    parents.set(node, root)
    node = next
  }
  return root
}

function add(parents: Map<string, string>, id: string): void {
  if (!parents.has(id)) parents.set(id, id)
}

function union(parents: Map<string, string>, a: string, b: string): void {
  const rootA = find(parents, a)
  const rootB = find(parents, b)
  if (rootA !== rootB) parents.set(rootB < rootA ? rootA : rootB, rootB < rootA ? rootB : rootA)
}

/** The families of the facts, each once, ordered by their first member id. */
export function familiesOf(facts: FamilyFacts): Family[] {
  const parents = new Map<string, string>()
  const wardsOf = new Map<string, string[]>()
  for (const participant of facts.participants) {
    if (participant.adult) {
      add(parents, participant.personId)
      continue
    }
    const guardians = facts.guardiansOf.get(participant.personId) ?? []
    // A minor nobody guards brings no one to do a duty.
    if (guardians.length === 0) continue
    for (const guardian of guardians) add(parents, guardian)
    for (const guardian of guardians.slice(1)) union(parents, guardians[0] as string, guardian)
    const list = wardsOf.get(guardians[0] as string) ?? []
    list.push(participant.personId)
    wardsOf.set(guardians[0] as string, list)
  }
  for (const volunteer of facts.volunteers) add(parents, volunteer)
  const families = new Map<string, Family>()
  for (const id of parents.keys()) {
    const root = find(parents, id)
    const family = families.get(root) ?? { memberIds: [], wardIds: [] }
    family.memberIds.push(id)
    family.wardIds.push(...(wardsOf.get(id) ?? []))
    families.set(root, family)
  }
  return [...families.values()]
    .map((family) => ({ memberIds: [...family.memberIds].sort(), wardIds: [...new Set(family.wardIds)].sort() }))
    .sort((a, b) => (a.memberIds[0] as string).localeCompare(b.memberIds[0] as string))
}

export type DutyCounts = { done: number; upcoming: number; swapped: number; released: number }

export type DutyRecord = { personId: string; status: string; slotEndsAt: Date }

export function noDuties(): DutyCounts {
  return { done: 0, upcoming: 0, swapped: 0, released: 0 }
}

/**
 * Adds one sign-up to the counts (vocabulary *Done duty*): a `confirmed` or `swap_requested` one whose slot ended is done,
 * before the end it is upcoming; `swapped` and `released` count as such; an unanswered, declined, expired, withdrawn or
 * cancelled one is no duty of the family.
 */
export function countDuty(counts: DutyCounts, record: DutyRecord, now: Date): void {
  if (record.status === 'confirmed' || record.status === 'swap_requested') {
    if (record.slotEndsAt.getTime() <= now.getTime()) counts.done += 1
    else counts.upcoming += 1
  } else if (record.status === 'swapped') counts.swapped += 1
  else if (record.status === 'released') counts.released += 1
}

/** The counts of each family, in the order of `families`; a sign-up of a person in no family is not counted. */
export function familyCounts(families: readonly Family[], records: readonly DutyRecord[], now: Date): DutyCounts[] {
  const familyOf = new Map<string, number>()
  families.forEach((family, index) => {
    for (const id of family.memberIds) familyOf.set(id, index)
  })
  const counts = families.map(() => noDuties())
  for (const record of records) {
    const index = familyOf.get(record.personId)
    if (index !== undefined) countDuty(counts[index] as DutyCounts, record, now)
  }
  return counts
}

/** "Kowalska / Nowak": the family's distinct last names, sorted; "—" when none is known. */
export function familyLabel(members: readonly { lastName: string }[], locale = 'pl'): string {
  const names = [...new Set(members.map((member) => member.lastName.trim()).filter((name) => name.length > 0))]
  names.sort((a, b) => a.localeCompare(b, locale))
  return names.length > 0 ? names.join(' / ') : '—'
}

export type FairnessRow = DutyCounts & { familyLabel: string }

/** REQ-VD15: fewest duties done first, then fewest upcoming, then by name. */
export function compareFairness(a: FairnessRow, b: FairnessRow, locale = 'pl'): number {
  return a.done - b.done || a.upcoming - b.upcoming || a.familyLabel.localeCompare(b.familyLabel, locale)
}
