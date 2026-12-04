// The caller's duties across the club (volunteer duty spec M-D2 `/club/duties`, M-D3 the Today tile, REQ-VD10; phase 2,
// #1127): "My duties" — the caller's own active sign-ups on slots that have not ended — and "Looking for volunteers" —
// the open slots of the next 30 days the caller may take and has not taken, each listed once. The caller's and their
// wards' groups and sections come from `groups.directory.membershipsOf` over the 30 days; the slots are selected by
// `group_id` / `section_id` and each is checked against its session's date in memory (`lib/my-duties.ts`).
import type { FilterQuery } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { addCalendarDays, type Scope } from '@vereino/core'
import { DutySignup, DutySlot } from '../data/entities'
import { MY_DUTIES_DAYS, circleReach, eligibleFor, pageOf, type CircleFacts, type Page } from '../lib/my-duties'
import { afterCutoff, freePlaces, type Audience } from '../lib/rules'
import {
  clubDate,
  clubEventParts,
  findGroups,
  findPersons,
  membershipsOf,
  sessionFacts,
  type DutiesScope,
  type OccurrenceFact,
} from './directory'
import type { DutiesOn } from './session'

const DAY = 86_400_000

export type MyDuty = {
  signupId: string
  slotId: string
  occurrenceId: string
  name: string
  startsAt: string
  endsAt: string
  status: string
  activityName: string | null
  placeLabel: string | null
  /** The cut-off has passed: the volunteer can no longer withdraw on their own. */
  afterCutoff: boolean
  updatedAt: string
}

export type OpenDuty = {
  slotId: string
  occurrenceId: string
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  free: number
  audience: Audience
  notes: string | null
  activityName: string | null
  placeLabel: string | null
}

export type MyDutiesView = { cutoffHours: number; mine: MyDuty[]; open: Page<OpenDuty> }
export type MyDutiesSummary = { next: MyDuty | null; openCount: number }

export type MyDutiesQuery = { page: number; pageSize: number }

type Collected = { mine: MyDuty[]; open: OpenDuty[] }

async function collect(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  personId: string | null,
  on: DutiesOn,
  now: Date,
): Promise<Collected> {
  if (!personId) return { mine: [], open: [] }
  const em = container.resolve<EntityManager>('em').fork()
  const today = clubDate(now, on.timeZone)
  const until = new Date(now.getTime() + MY_DUTIES_DAYS * DAY)
  const wardIds = [
    ...new Set(grants.filter((grant) => grant.kind === 'guardian').flatMap((grant) => [...(grant.ids ?? [])])),
  ]
  const people = [personId, ...wardIds.filter((id) => id !== personId)]
  const memberships = await membershipsOf(
    container,
    scope,
    people,
    { from: today, to: addCalendarDays(today, MY_DUTIES_DAYS) },
    em,
  )
  const groups = await findGroups(container, scope, [...new Set(memberships.map((row) => row.groupId))], em)
  const persons = await findPersons(container, scope, people, em)
  const facts: CircleFacts = {
    callerId: personId,
    wardIds,
    memberships,
    birthDates: new Map(people.map((id) => [id, persons.get(id)?.birthDate ?? null])),
    sectionOfGroup: new Map([...groups.values()].map((group) => [group.id, group.sectionId])),
  }
  const reach = circleReach(facts)

  const ownSignups = await em.find(
    DutySignup,
    { ...scope, personId, active: true, deletedAt: null, slotEndsAt: { $gt: now } },
    { orderBy: { slotStartsAt: 'asc', id: 'asc' } },
  )
  const ownSlots = new Map(
    (ownSignups.length === 0
      ? []
      : await em.find(DutySlot, {
          ...scope,
          id: { $in: ownSignups.map((row) => row.slotId) },
          status: 'open',
          deletedAt: null,
        })
    ).map((slot) => [slot.id, slot]),
  )
  const audienceFilter: FilterQuery<DutySlot>[] = []
  if (reach.groupIds.length > 0) audienceFilter.push({ audience: 'group', groupId: { $in: reach.groupIds } })
  if (reach.sectionIds.length > 0) audienceFilter.push({ audience: 'section', sectionId: { $in: reach.sectionIds } })
  const candidates: DutySlot[] =
    audienceFilter.length === 0
      ? []
      : await findWithDecryption<DutySlot>(
          em,
          DutySlot,
          { ...scope, status: 'open', deletedAt: null, startsAt: { $gt: now, $lt: until }, $or: audienceFilter },
          { orderBy: { startsAt: 'asc', name: 'asc', id: 'asc' } },
          scope,
        )
  // Candidates are `group`/`section` slots, so always on a session; an own sign-up may sit on a club event as a whole
  // (phase 5, #1130) and is shown with the event's first part session (its link leads to that part's session page).
  const sessions = await sessionFacts(
    container,
    scope,
    [
      ...new Set(
        [...ownSlots.values(), ...candidates].flatMap((slot) => (slot.occurrenceId ? [slot.occurrenceId] : [])),
      ),
    ],
    em,
  )
  const eventSessions = new Map<string, OccurrenceFact>()
  for (const clubEventId of new Set(
    [...ownSlots.values()].flatMap((slot) => (slot.occurrenceId || !slot.clubEventId ? [] : [slot.clubEventId])),
  )) {
    const first = (await clubEventParts(container, scope, clubEventId, em))?.sessions[0]
    if (first) eventSessions.set(clubEventId, first)
  }
  const sessionOf = (slot: DutySlot): OccurrenceFact | undefined =>
    slot.occurrenceId
      ? sessions.get(slot.occurrenceId)
      : slot.clubEventId
        ? eventSessions.get(slot.clubEventId)
        : undefined

  const mine: MyDuty[] = []
  for (const signup of ownSignups) {
    const slot = ownSlots.get(signup.slotId)
    const session = slot ? sessionOf(slot) : undefined
    if (!slot || !session) continue
    mine.push({
      signupId: signup.id,
      slotId: slot.id,
      occurrenceId: session.id,
      name: slot.name,
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
      status: signup.status,
      activityName: session.activityName,
      placeLabel: session.placeLabel,
      afterCutoff: afterCutoff({
        startsAt: slot.startsAt,
        cutoffHours: on.cutoffHours,
        movedAt: slot.movedAt ?? null,
        signedUpAt: signup.createdAt,
        now,
      }),
      updatedAt: signup.updatedAt.toISOString(),
    })
  }

  const taken = new Set(ownSignups.map((row) => row.slotId))
  const open: OpenDuty[] = []
  for (const slot of candidates) {
    const session = slot.occurrenceId ? sessions.get(slot.occurrenceId) : undefined
    if (!session || session.status !== 'planned' || taken.has(slot.id) || slot.taken >= slot.capacity) continue
    if (slot.audience === 'event' || !slot.groupId || !slot.sectionId) continue
    const place = { audience: slot.audience, groupId: slot.groupId, sectionId: slot.sectionId }
    if (!eligibleFor(facts, { ...place, date: session.occurrenceDate })) continue
    open.push({
      slotId: slot.id,
      occurrenceId: session.id,
      name: slot.name,
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
      capacity: slot.capacity,
      free: freePlaces(slot.capacity, slot.taken),
      audience: slot.audience,
      notes: slot.notes ?? null,
      activityName: session.activityName,
      placeLabel: session.placeLabel,
    })
  }
  return { mine, open }
}

/** M-D2: the caller's duties and one page of the slots looking for volunteers. */
export async function readMyDuties(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  personId: string | null,
  on: DutiesOn,
  query: MyDutiesQuery,
  now: Date = new Date(),
): Promise<MyDutiesView> {
  const { mine, open } = await collect(container, scope, grants, personId, on, now)
  return { cutoffHours: on.cutoffHours, mine, open: pageOf(open, query.page, query.pageSize) }
}

/** M-D3: the caller's next duty and how many slots look for volunteers (`summary=today`). */
export async function readMyDutiesSummary(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  personId: string | null,
  on: DutiesOn,
  now: Date = new Date(),
): Promise<MyDutiesSummary> {
  const { mine, open } = await collect(container, scope, grants, personId, on, now)
  return { next: mine[0] ?? null, openCount: open.length }
}
