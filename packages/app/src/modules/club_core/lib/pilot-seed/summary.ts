// The JSON summary of `club_core seed-pilot` (pilot club seed spec PL-REQ-12; #968): ids from the ledger, names from
// the plan, for the maintainers' pilot guide. Phase 1 carries the club, its section and groups, the test accounts and
// the test children; the calendar, fees and messages fields follow with phases 2 and 3. Pure.
import type { PilotPlan, PilotPlanAccount, PilotPlanGroup, PilotPlanPerson, PilotSeedScope } from '@/modules/foundation'

export type PilotSummary = {
  slug: string
  tenantId: string
  organizationId: string
  anchorDate: string
  placeId: string | null
  sectionId: string | null
  groups: { key: string; name: string; id: string | null; children: number }[]
  testCoach: { name: string; email: string; personId: string | null; userId: string | null }
  testParent: { name: string; email: string; personId: string | null; userId: string | null }
  /** The children of "Rodzic Testowy", with their groups. */
  testChildren: { name: string; group: string; personId: string | null }[]
}

/** Builds the summary from the plan and the ledger's ids (`idOf` answers null for a key that was not seeded). */
export function pilotSummary(
  plan: PilotPlan,
  scope: PilotSeedScope,
  idOf: (key: string) => string | null,
): PilotSummary {
  // Every key below is one the plan builder always writes, so the lookups cannot miss.
  const person = (key: string) => plan.persons.find((entry) => entry.key === key) as PilotPlanPerson
  const fullName = (key: string) => `${person(key).firstName} ${person(key).lastName}`
  const account = (personKey: string) => {
    const entry = plan.accounts.find((candidate) => candidate.personKey === personKey) as PilotPlanAccount
    return { name: fullName(personKey), email: entry.email, personId: idOf(personKey), userId: idOf(entry.key) }
  }
  const groupName = (key: string | null) => (plan.groups.find((group) => group.key === key) as PilotPlanGroup).name
  return {
    slug: plan.slug,
    ...scope,
    anchorDate: plan.anchorDate,
    placeId: idOf(plan.mainPlace.key),
    sectionId: idOf(plan.section.key),
    groups: plan.groups.map((group) => ({
      key: group.key,
      name: group.name,
      id: idOf(group.key),
      children: plan.persons.filter((entry) => entry.groupKey === group.key).length,
    })),
    testCoach: account('person:test_coach'),
    testParent: account('person:test_parent'),
    testChildren: plan.guardianships
      .filter((guardianship) => guardianship.guardianKey === 'person:test_parent')
      .map((guardianship) => ({
        name: fullName(guardianship.childKey),
        group: groupName(person(guardianship.childKey).groupKey),
        personId: idOf(guardianship.childKey),
      })),
  }
}
