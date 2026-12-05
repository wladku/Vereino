// The coordinator's fairness view (volunteer duty spec REQ-VD15, VD-D06, J-VD05, S-D4, Q-VD07; phase 4, #1129): for one
// section and period (by default the current season) every family of the section's active participants with their
// duties done, upcoming, swapped and released, fewest done first, families with none included. Only a coordinator of the
// section or the club administrator reads it (`duties.coordinate` and the grant); nobody sees a public ranking. The
// families are the section's rosters of today (or of the period's last day when it is over) with the minors' active
// guardians; a volunteer of the period who belongs to no family now is listed alone. Names only: never a phone, a note
// or a child.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { Scope } from '@vereino/core'
import { dutiesErrors } from '../api/errors'
import { DutySignup } from '../data/entities'
import { compareFairness, familiesOf, familyCounts, familyLabel, type DutyCounts } from '../lib/families'
import { pageOf, type Page } from '../lib/my-duties'
import { fullName } from '../lib/rules'
import { periodInstants, periodOf, type Period } from '../lib/season'
import { activeGuardians, clubDate, findPersons, groupsOfSection, rosterOn, type DutiesScope } from './directory'
import { isMinorOn, type DutiesOn } from './session'
import { coordinatesSection, editableSections } from './templates'

export type FairnessFamily = DutyCounts & {
  familyLabel: string
  /** The family's adults (guardians, adult participants), full names, sorted. */
  members: string[]
}

export type FairnessView = Page<FairnessFamily> & {
  sectionId: string | null
  period: Period
  /** The sections the caller coordinates (the section picker of S-D4). */
  sections: { id: string; name: string }[]
}

export type FairnessQuery = {
  sectionId: string | null
  from: string | undefined
  to: string | undefined
  page: number
  pageSize: number
}

export async function readFairness(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  on: DutiesOn,
  query: FairnessQuery,
  now: Date = new Date(),
): Promise<FairnessView> {
  const em = container.resolve<EntityManager>('em').fork()
  const today = clubDate(now, on.timeZone)
  const period = periodOf(today, query.from, query.to)
  if (!period) return dutiesErrors.throw('duties_period_invalid')
  const sections = (await editableSections(container, scope, grants, em)).map((section) => ({
    id: section.id,
    name: section.name,
  }))
  // A section the caller does not coordinate (or another club's) reads as unknown.
  const sectionId = query.sectionId ?? sections[0]?.id ?? null
  if (query.sectionId && !sections.some((section) => section.id === query.sectionId)) {
    return dutiesErrors.throw('duties_section_not_found')
  }
  if (!sectionId || !coordinatesSection(grants, scope, sectionId)) {
    return { ...pageOf<FairnessFamily>([], query.page, query.pageSize), sectionId: null, period, sections }
  }
  const rosterDate = period.to < today ? period.to : today
  const groups = await groupsOfSection(container, scope, sectionId, em)
  const participantIds = new Set<string>()
  for (const group of groups) {
    for (const entry of await rosterOn(container, scope, group.id, rosterDate, em)) {
      if (entry.role === 'participant') participantIds.add(entry.personId)
    }
  }
  const window = periodInstants(period, on.timeZone)
  const signups = await em.find(
    DutySignup,
    {
      ...scope,
      sectionId,
      deletedAt: null,
      slotStartsAt: { $gte: window.startsAt, $lt: window.endsBefore },
    },
    { fields: ['id', 'personId', 'status', 'slotEndsAt'] },
  )
  const participants = await findPersons(container, scope, [...participantIds], em)
  const facts = [...participantIds]
    .filter((id) => participants.has(id))
    .map((id) => ({ personId: id, adult: !isMinorOn(participants.get(id)?.birthDate, rosterDate) }))
  const guardiansOf = await activeGuardians(
    container,
    scope,
    facts.filter((entry) => !entry.adult).map((entry) => entry.personId),
    rosterDate,
    em,
  )
  const families = familiesOf({
    participants: facts,
    guardiansOf,
    volunteers: [...new Set(signups.map((row) => row.personId))],
  })
  const counts = familyCounts(
    families,
    signups.map((row) => ({ personId: row.personId, status: row.status, slotEndsAt: row.slotEndsAt })),
    now,
  )
  const people = await findPersons(container, scope, [...new Set(families.flatMap((f) => f.memberIds))], em)
  const rows: FairnessFamily[] = families.map((family, index) => {
    const members = family.memberIds.map((id) => people.get(id)).filter((person) => person !== undefined)
    return {
      ...(counts[index] as DutyCounts),
      familyLabel: familyLabel(members.map((person) => ({ lastName: person.lastName ?? '' }))),
      members: members
        .map((person) => fullName(person.firstName ?? '', person.lastName ?? ''))
        .sort((a, b) => a.localeCompare(b, 'pl')),
    }
  })
  rows.sort((a, b) => compareFairness(a, b))
  return { ...pageOf(rows, query.page, query.pageSize), sectionId, period, sections }
}
