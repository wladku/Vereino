// The caller's duties across the club (volunteer duty spec M-D2 `/club/duties`, M-D3 the Today tile, REQ-VD10; phase 2,
// #1127): "My duties" — the caller's own active sign-ups on slots that have not ended — and "Looking for volunteers" —
// the open slots of the next 30 days the caller may take and has not taken, each listed once. The caller's and their
// wards' groups and sections come from `groups.directory.membershipsOf` over the 30 days; the slots are selected by
// `group_id` / `section_id` and each is checked against its session's date in memory (`lib/my-duties.ts`); a slot on a
// club event as a whole is checked against its planned parts' groups (REQ-VD16, #1164).
import type { FilterQuery } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { addCalendarDays, type Scope } from '@vereino/core'
import { DutySignup, DutySlot } from '../data/entities'
import {
  MY_DUTIES_DAYS,
  circleReach,
  eligibleFor,
  eventPartFor,
  pageOf,
  type CircleFacts,
  type Page,
} from '../lib/my-duties'
import { afterCutoff, freePlaces, type SlotAudience } from '../lib/rules'
import {
  clubDate,
  clubEventParts,
  findGroups,
  findPersons,
  membershipsOf,
  sessionFacts,
  type ClubEventPartsFact,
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
  /** When an assignment waiting for the caller's answer lapses (phase 4, #1129); null otherwise. */
  expiresAt: string | null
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
  /** `event` for a slot on a club event as a whole (#1164). */
  audience: SlotAudience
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
  // A slot on a club event as a whole carries no group: every one of the window is read and kept when a planned part's
  // group is the caller's or a ward's (REQ-VD16, #1164); club events are few, so the window holds few such slots.
  if (reach.groupIds.length > 0) audienceFilter.push({ audience: 'event', clubEventId: { $ne: null } })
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
  // `group`/`section` candidates sit on a session; a slot on a club event as a whole (phase 5, #1130) is shown with one
  // of the event's part sessions: an own sign-up with the first part, an open slot with the first planned part of the
  // caller's (or a ward's) group (its link leads to that part's session page).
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
  const events = new Map<string, ClubEventPartsFact>()
  for (const clubEventId of new Set(
    [...ownSlots.values(), ...candidates].flatMap((slot) =>
      slot.occurrenceId || !slot.clubEventId ? [] : [slot.clubEventId],
    ),
  )) {
    const event = await clubEventParts(container, scope, clubEventId, em)
    if (event) events.set(clubEventId, event)
  }
  const sessionOf = (slot: DutySlot): OccurrenceFact | undefined =>
    slot.occurrenceId
      ? sessions.get(slot.occurrenceId)
      : slot.clubEventId
        ? events.get(slot.clubEventId)?.sessions[0]
        : undefined
  const openSessionOf = (slot: DutySlot): OccurrenceFact | null => {
    if (slot.audience === 'event') {
      const event = slot.clubEventId ? events.get(slot.clubEventId) : undefined
      return event && event.status === 'planned' ? eventPartFor(facts, event.sessions) : null
    }
    const session = slot.occurrenceId ? sessions.get(slot.occurrenceId) : undefined
    if (!session || session.status !== 'planned' || !slot.groupId || !slot.sectionId) return null
    const place = { audience: slot.audience, groupId: slot.groupId, sectionId: slot.sectionId }
    return eligibleFor(facts, { ...place, date: session.occurrenceDate }) ? session : null
  }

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
      expiresAt: signup.status === 'proposed' && signup.expiresAt ? signup.expiresAt.toISOString() : null,
      updatedAt: signup.updatedAt.toISOString(),
    })
  }

  const taken = new Set(ownSignups.map((row) => row.slotId))
  const open: OpenDuty[] = []
  for (const slot of candidates) {
    if (taken.has(slot.id) || slot.taken >= slot.capacity) continue
    const session = openSessionOf(slot)
    if (!session) continue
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
