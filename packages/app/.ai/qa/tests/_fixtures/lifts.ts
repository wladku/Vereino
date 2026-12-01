// Parent lifts fixtures (parent lifts spec phase 1, TEST-LF01…TEST-LF13; #922): a club with lifts on, the team Żaki
// with its coach, three families (G1 with C1 and C2, G2 with C3, G3 with C4), an adult participant A, a guardian of
// another group (O with D1 in Orliki) and a teenager T (15) with an account; one away match of Żaki in a few days.
// Helpers call the lifts routes as a member and return `{ status, body }`.
import { expect, type APIRequestContext } from '@playwright/test'
import { addDays, readNotifications, safeDay, weekdayOf } from './activities'
import { memberAccount, type Member } from './attendance'
import { create } from './club-structure'
import { OPTIMISTIC_LOCK_HEADER, birthDateTurning, calendarDate, call, createPerson, type Club } from './club'
import { addMembership, createGroup, signedInStaff } from './groups'
import { updateClubSettings } from './members'
import { createGuardianship } from './people'

export type LiftsMember = Member & { firstName: string; lastName: string }

export type LiftsClub = {
  club: Club
  section: string
  place: string
  zaki: string
  orliki: string
  coach: LiftsMember
  coordinator: LiftsMember
  g1: LiftsMember
  g2: LiftsMember
  g3: LiftsMember
  adult: LiftsMember
  other: LiftsMember
  teen: LiftsMember
  c1: string
  c2: string
  c3: string
  c4: string
  d1: string
  activity: string
  occurrence: string
  occurrenceStartAt: string
}

type Person = { firstName: string; lastName: string; age: number }

async function person(request: APIRequestContext, club: Club, input: Person): Promise<string> {
  return createPerson(request, club.adminToken, {
    firstName: input.firstName,
    lastName: input.lastName,
    birthDate: birthDateTurning(input.age),
  })
}

async function member(request: APIRequestContext, club: Club, input: Person, label: string): Promise<LiftsMember> {
  const personId = await person(request, club, input)
  const account = await memberAccount(request, club, personId, label)
  return { ...account, firstName: input.firstName, lastName: input.lastName }
}

/** Switches lifts on or off as the club administrator. */
export async function setLifts(request: APIRequestContext, club: Club, enabled: boolean) {
  const result = await updateClubSettings(request, club.adminToken, { liftsEnabled: enabled })
  expect(result.status, `PUT /api/club_core/settings ${JSON.stringify(result.body)}`).toBe(200)
}

/** The away match of `groupId` on `day` 16:00–17:30 (one session), as the club administrator. */
export async function createMatch(
  request: APIRequestContext,
  club: Club,
  input: { groupId: string; placeId: string; coachPersonId: string; day: string; type?: string; name?: string },
): Promise<{ activity: string; occurrence: string; startAt: string; updatedAt: string }> {
  const series = await call<{ id?: string }>(request, 'POST', '/api/activities/activities', club.adminToken, {
    data: {
      groupId: input.groupId,
      name: input.name ?? 'Mecz wyjazdowy',
      type: input.type ?? 'match',
      placeId: input.placeId,
      coachPersonId: input.coachPersonId,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(input.day)};UNTIL=${addDays(input.day, 1).replace(/-/g, '')}`,
      startsOn: input.day,
      startTime: '16:00',
      endTime: '17:30',
    },
  })
  expect(series.status, `POST /api/activities/activities ${JSON.stringify(series.body)}`).toBe(201)
  const activity = String(series.body?.id)
  const sessions = await call<{ items?: { id: string; startAt: string; updatedAt: string }[] }>(
    request,
    'GET',
    `/api/activities/occurrences?pageSize=5&sortField=occurrenceDate&sortDir=asc&activityId=${activity}`,
    club.adminToken,
  )
  const first = sessions.body?.items?.[0]
  expect(first, 'the match has its session').toBeTruthy()
  return {
    activity,
    occurrence: String(first?.id),
    startAt: String(first?.startAt),
    updatedAt: String(first?.updatedAt),
  }
}

/** The lifts club (see the file header); lifts on unless `liftsOn` is false. */
export async function liftsClubFor(
  request: APIRequestContext,
  club: Club,
  options: { liftsOn?: boolean; day?: string } = {},
): Promise<LiftsClub> {
  const admin = club.adminToken
  // A teenager of 15 has an account (REQ-LF12): the club lets 13-year-olds hold one.
  const minAge = await updateClubSettings(request, admin, { ownAccountMinAge: 13 })
  expect(minAge.status, `PUT /api/club_core/settings ${JSON.stringify(minAge.body)}`).toBe(200)
  const section = await create(request, admin, 'sections', { name: 'Akademia piłkarska' })
  const place = await create(request, admin, 'places', { name: 'Boisko A', kind: 'pitch', capacityGroups: 2 })
  const zaki = await createGroup(request, admin, { sectionId: section, name: 'Żaki', kind: 'team' })
  const orliki = await createGroup(request, admin, { sectionId: section, name: 'Orliki', kind: 'team' })
  const coachStaff = await signedInStaff(request, club, { firstName: 'Tomasz', lastName: 'Trener', role: 'coach' })
  const coordinatorStaff = await signedInStaff(request, club, {
    firstName: 'Krystyna',
    lastName: 'Koordynator',
    role: 'coordinator',
    sectionId: section,
  })
  const since = calendarDate(-30)
  const join = (groupId: string, personId: string, role: string) =>
    addMembership(request, admin, { groupId, personId, role, validFrom: since })
  await join(zaki, coachStaff.personId, 'coach')
  const g1 = await member(request, club, { firstName: 'Anna', lastName: 'Kowalska', age: 40 }, 'lifts-g1')
  const g2 = await member(request, club, { firstName: 'Ewa', lastName: 'Mazur', age: 38 }, 'lifts-g2')
  const g3 = await member(request, club, { firstName: 'Jan', lastName: 'Nowak', age: 45 }, 'lifts-g3')
  const other = await member(request, club, { firstName: 'Olga', lastName: 'Obca', age: 42 }, 'lifts-other')
  const adult = await member(request, club, { firstName: 'Adam', lastName: 'Dorosły', age: 19 }, 'lifts-adult')
  const teen = await member(request, club, { firstName: 'Tola', lastName: 'Kowalska', age: 15 }, 'lifts-teen')
  const c1 = await person(request, club, { firstName: 'Ola', lastName: 'Kowalska', age: 10 })
  const c2 = await person(request, club, { firstName: 'Ida', lastName: 'Kowalska', age: 8 })
  const c3 = await person(request, club, { firstName: 'Leo', lastName: 'Mazur', age: 9 })
  const c4 = await person(request, club, { firstName: 'Max', lastName: 'Nowak', age: 9 })
  const d1 = await person(request, club, { firstName: 'Zoe', lastName: 'Obca', age: 9 })
  for (const personId of [c1, c2, c3, c4, adult.personId, teen.personId]) await join(zaki, personId, 'participant')
  await join(orliki, d1, 'participant')
  const guard = (guardianPersonId: string, wardPersonId: string) =>
    createGuardianship(request, admin, {
      guardianPersonId,
      wardPersonId,
      isPrimaryPayer: true,
      consents: { regulations: true },
      validFrom: since,
    })
  await guard(g1.personId, c1)
  await guard(g1.personId, c2)
  await guard(g1.personId, teen.personId)
  await guard(g2.personId, c3)
  await guard(g3.personId, c4)
  await guard(other.personId, d1)
  const day = options.day ?? safeDay(undefined, 4)
  const match = await createMatch(request, club, {
    groupId: zaki,
    placeId: place,
    coachPersonId: coachStaff.personId,
    day,
  })
  if (options.liftsOn !== false) await setLifts(request, club, true)
  const coach: LiftsMember = { ...coachStaff, firstName: 'Tomasz', lastName: 'Trener' }
  const coordinator: LiftsMember = { ...coordinatorStaff, firstName: 'Krystyna', lastName: 'Koordynator' }
  return {
    club,
    section,
    place,
    zaki,
    orliki,
    coach,
    coordinator,
    g1,
    g2,
    g3,
    adult,
    other,
    teen,
    c1,
    c2,
    c3,
    c4,
    d1,
    activity: match.activity,
    occurrence: match.occurrence,
    occurrenceStartAt: match.startAt,
  }
}

export type LiftsBody = Record<string, unknown> & { code?: string; error?: string; id?: string; updatedAt?: string }

/** Turns `joinLifts` on or off in the member's own profile. */
export async function joinLifts(request: APIRequestContext, token: string, join = true) {
  const me = await call<{ person?: { updatedAt?: string } }>(request, 'GET', '/api/people/me', token)
  const result = await call(request, 'PUT', '/api/people/me', token, {
    data: { joinLifts: join },
    headers: { [OPTIMISTIC_LOCK_HEADER]: String(me.body?.person?.updatedAt) },
  })
  expect(result.status, `PUT /api/people/me ${JSON.stringify(result.body)}`).toBe(200)
}

export type SessionLiftsBody = {
  consent: { granted: boolean }
  noticeAcknowledged: boolean
  noticeVersion: string
  role: { staff: boolean; minor: boolean }
  directions: { to: { freeSeats: number }; from: { freeSeats: number } }
  offers: Array<{
    id: string
    direction: string
    driverName: string
    freeSeats: number
    seats: number
    mine: boolean
    updatedAt: string
  }>
  openRequests: Array<{
    id: string
    direction: string
    requesterName: string
    passengers: string[]
    status: string
    audience: string
    mine: boolean
    updatedAt: string
  }>
  decisions: Array<{ requestId: string; kind: string }>
  myLifts: Array<{
    requestId: string
    role: string
    driverName: string
    pickupPlace: string
    pickupTime: string
    counterpartName: string | null
    counterpartPhone: string | null
    needsConfirmation: boolean
    myConfirmationNeeded: boolean
    updatedAt: string
  }>
  myWardsOnRoster: Array<{ personId: string; name: string; busy: ('to' | 'from')[] }>
}

export function sessionLifts(request: APIRequestContext, token: string, occurrenceId: string) {
  return call<SessionLiftsBody & LiftsBody>(request, 'GET', `/api/lifts/occurrences/${occurrenceId}`, token)
}

/** Acknowledges the current private-arrangement notice. */
export async function acknowledgeNotice(request: APIRequestContext, token: string, occurrenceId: string) {
  const view = await sessionLifts(request, token, occurrenceId)
  expect(view.status, JSON.stringify(view.body)).toBe(200)
  const result = await call(request, 'POST', '/api/lifts/notice', token, {
    data: { version: view.body?.noticeVersion },
  })
  expect(result.status, `POST /api/lifts/notice ${JSON.stringify(result.body)}`).toBe(200)
}

/** Joins lifts and acknowledges the notice: ready to write. */
export async function readyToLift(request: APIRequestContext, token: string, occurrenceId: string, consent = true) {
  if (consent) await joinLifts(request, token)
  await acknowledgeNotice(request, token, occurrenceId)
}

export function offerSeats(
  request: APIRequestContext,
  token: string,
  data: {
    occurrenceId: string
    direction: 'to' | 'from' | 'both'
    seats: number
    pickupPlace?: string
    pickupTime?: string
    note?: string
  },
) {
  return call<LiftsBody & { ids?: string[] }>(request, 'POST', '/api/lifts/offers', token, {
    data: {
      pickupPlace: 'Parking przy szkole',
      pickupTime: data.direction === 'from' ? '17:30' : '15:15',
      ...(data.direction === 'both' ? { returnPickupTime: '17:30' } : {}),
      ...data,
    },
  })
}

export function askForSeat(
  request: APIRequestContext,
  token: string,
  data: {
    occurrenceId: string
    direction: 'to' | 'from'
    passengerPersonIds: string[]
    targetOfferId?: string | null
    pickupPlace?: string
    message?: string
  },
) {
  return call<LiftsBody>(request, 'POST', '/api/lifts/requests', token, {
    data: { pickupPlace: 'Brama szkoły', ...data },
  })
}

export function requestAction(
  request: APIRequestContext,
  token: string,
  id: string,
  action: string,
  body: Record<string, unknown>,
) {
  return call<LiftsBody>(request, 'POST', `/api/lifts/requests/${id}/${action}`, token, { data: body })
}

/** The current version of a request the caller sees in the session view (open requests, decisions or own lifts). */
export async function requestVersion(
  request: APIRequestContext,
  token: string,
  occurrenceId: string,
  requestId: string,
): Promise<string> {
  const view = await sessionLifts(request, token, occurrenceId)
  const open = view.body?.openRequests.find((row) => row.id === requestId)
  const lift = view.body?.myLifts.find((row) => row.requestId === requestId)
  const version = open?.updatedAt ?? lift?.updatedAt
  expect(version, `request ${requestId} is visible to the caller ${JSON.stringify(view.body)}`).toBeTruthy()
  return String(version)
}

export function myLifts(request: APIRequestContext, token: string, summary = false) {
  return call<
    LiftsBody & {
      items: Array<{
        requestId: string
        driverName: string
        pickupPlace: string
        pickupTime: string
        counterpartPhone: string | null
      }>
      decisionsWaiting: number
    }
  >(request, 'GET', `/api/lifts/my${summary ? '?summary=today' : ''}`, token)
}

/** Sets a member's phone in their own profile (the counterpart of an agreed lift sees it). */
export async function setPhone(request: APIRequestContext, token: string, phone: string) {
  const me = await call<{ person?: { updatedAt?: string } }>(request, 'GET', '/api/people/me', token)
  const result = await call(request, 'PUT', '/api/people/me', token, {
    data: { phone },
    headers: { [OPTIMISTIC_LOCK_HEADER]: String(me.body?.person?.updatedAt) },
  })
  expect(result.status, `PUT /api/people/me ${JSON.stringify(result.body)}`).toBe(200)
}

// --- The staff reads (parent lifts spec phase 2, TEST-LF14, TEST-LF15; #923) ---

export type TransportBody = {
  session: { id: string; closed: boolean; cancelled: boolean }
  directions: Record<
    'to' | 'from',
    {
      cars: Array<{
        driverName: string
        driverKind: string
        seats: number
        freeSeats: number
        passengers: Array<{ name: string; needsConfirmation: boolean }>
      }>
      withoutLift: string[]
      openRequests: Array<{ requesterName: string; passengers: string[]; status: string }>
    }
  >
}

export function sessionTransport(request: APIRequestContext, token: string, occurrenceId: string) {
  return call<TransportBody & LiftsBody>(request, 'GET', `/api/lifts/occurrences/${occurrenceId}/transport`, token)
}

export function transportCounts(request: APIRequestContext, token: string, occurrenceIds: readonly string[]) {
  return call<
    LiftsBody & { items: Array<{ occurrenceId: string; withoutLift: { to: number; from: number; children: number } }> }
  >(request, 'GET', `/api/lifts/transport/counts?occurrenceIds=${occurrenceIds.join(',')}`, token)
}

/** Declares a final "yes" for a participant (as their guardian or the adult themselves). */
export async function declareYes(request: APIRequestContext, token: string, occurrenceId: string, personId: string) {
  const result = await call(request, 'POST', '/api/activities/attendance/declare', token, {
    data: { occurrenceId, personId, declared: 'yes' },
  })
  expect([200, 201], `POST /api/activities/attendance/declare ${JSON.stringify(result.body)}`).toContain(result.status)
}

/** Where a lift notice links (#980): the session page at its lifts section. */
export function liftNoticeHref(occurrenceId: string): string {
  return `/club/occurrences/${occurrenceId}#lifts-title`
}

/**
 * The in-app lift notices of `member` (#980): every one but the lifts-disabled notice links to the session page of one
 * of `occurrenceIds`; returns them by type and link so a test can assert the session of each.
 */
export async function liftNotices(
  request: APIRequestContext,
  member: { token: string },
  occurrenceIds: readonly string[],
): Promise<Array<{ type: string; linkHref: string | null }>> {
  const notices = (await readNotifications(request, member.token))
    .filter((item) => item.type.startsWith('lifts.') && item.type !== 'lifts.disabled')
    .map((item) => ({ type: item.type, linkHref: item.linkHref ?? null }))
  const allowed = occurrenceIds.map(liftNoticeHref)
  for (const notice of notices)
    expect(allowed, `${notice.type} links to ${String(notice.linkHref)}`).toContain(notice.linkHref)
  return notices
}
