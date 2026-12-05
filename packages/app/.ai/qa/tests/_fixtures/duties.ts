// Volunteer duty fixtures (volunteer duty spec phase 1, TEST-VD01…TEST-VD08; #1126): a club with duties on (unless
// asked otherwise), the section "Akademia piłkarska" with the teams Żaki and Orliki, the coach of Żaki and the coach of
// Orliki, the section's coordinator, the guardians G1 (of C1 and the teenager T) and G2 (of C3), an adult participant A
// of Żaki, a guardian O of Orliki (of D1) and the teenager T (15) with an account; one match of Żaki in a few days.
// Helpers call the duties routes and return `{ status, body }`.
import { expect, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { readNotifications, safeDay } from './activities'
import { memberAccount, type Member } from './attendance'
import { create } from './club-structure'
import { birthDateTurning, calendarDate, call, createPerson, type Club } from './club'
import { addMembership, createGroup, signedInStaff } from './groups'
import { createMatch } from './lifts'
import { getMe, putMe, updateClubSettings } from './members'
import { createGuardianship } from './people'

export type DutiesMember = Member & { firstName: string; lastName: string }

export type DutiesClub = {
  club: Club
  section: string
  place: string
  zaki: string
  orliki: string
  coach: DutiesMember
  otherCoach: DutiesMember
  coordinator: DutiesMember
  g1: DutiesMember
  g2: DutiesMember
  adult: DutiesMember
  other: DutiesMember
  teen: DutiesMember
  c1: string
  c3: string
  d1: string
  day: string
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

/** A person of the club with a member account (phase 4: a second guardian of a child, TEST-VD15). */
export async function dutiesMember(
  request: APIRequestContext,
  club: Club,
  input: Person,
  label: string,
): Promise<DutiesMember> {
  return member(request, club, input, label)
}

async function member(request: APIRequestContext, club: Club, input: Person, label: string): Promise<DutiesMember> {
  const personId = await person(request, club, input)
  const account = await memberAccount(request, club, personId, label)
  return { ...account, firstName: input.firstName, lastName: input.lastName }
}

export type DutiesBody = Record<string, unknown> & {
  code?: string
  error?: string
  id?: string
  status?: string
  updatedAt?: string
}

/** Switches duties on or off and sets the cut-off as the club administrator (or `token`). */
export async function setDuties(
  request: APIRequestContext,
  token: string,
  data: { enabled?: boolean; withdrawCutoffHours?: number },
) {
  const current = await call<{ updatedAt?: string | null }>(request, 'GET', '/api/duties/settings', token)
  expect(current.status, `GET /api/duties/settings ${JSON.stringify(current.body)}`).toBe(200)
  const result = await call<DutiesBody & { closedSlots?: number }>(request, 'PUT', '/api/duties/settings', token, {
    data: { ...data, ...(current.body?.updatedAt ? { updatedAt: current.body.updatedAt } : {}) },
  })
  expect(result.status, `PUT /api/duties/settings ${JSON.stringify(result.body)}`).toBe(200)
  return result
}

/** The duties club (see the file header); duties on with a 24-hour cut-off unless `dutiesOn` is false. */
export async function dutiesClubFor(
  request: APIRequestContext,
  club: Club,
  options: { dutiesOn?: boolean; day?: string } = {},
): Promise<DutiesClub> {
  const admin = club.adminToken
  // A teenager of 15 has an account (REQ-VD03): the club lets 13-year-olds hold one.
  const minAge = await updateClubSettings(request, admin, { ownAccountMinAge: 13 })
  expect(minAge.status, `PUT /api/club_core/settings ${JSON.stringify(minAge.body)}`).toBe(200)
  const section = await create(request, admin, 'sections', { name: 'Akademia piłkarska' })
  const place = await create(request, admin, 'places', { name: 'Boisko A', kind: 'pitch', capacityGroups: 2 })
  const zaki = await createGroup(request, admin, { sectionId: section, name: 'Żaki', kind: 'team' })
  const orliki = await createGroup(request, admin, { sectionId: section, name: 'Orliki', kind: 'team' })
  const coachStaff = await signedInStaff(request, club, { firstName: 'Tomasz', lastName: 'Trener', role: 'coach' })
  const otherCoachStaff = await signedInStaff(request, club, {
    firstName: 'Olek',
    lastName: 'Orlikowy',
    role: 'coach',
  })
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
  await join(orliki, otherCoachStaff.personId, 'coach')
  const g1 = await member(request, club, { firstName: 'Anna', lastName: 'Kowalska', age: 40 }, 'duties-g1')
  const g2 = await member(request, club, { firstName: 'Ewa', lastName: 'Mazur', age: 38 }, 'duties-g2')
  const other = await member(request, club, { firstName: 'Olga', lastName: 'Obca', age: 42 }, 'duties-other')
  const adult = await member(request, club, { firstName: 'Adam', lastName: 'Dorosły', age: 19 }, 'duties-adult')
  const teen = await member(request, club, { firstName: 'Tola', lastName: 'Kowalska', age: 15 }, 'duties-teen')
  const c1 = await person(request, club, { firstName: 'Ola', lastName: 'Kowalska', age: 10 })
  const c3 = await person(request, club, { firstName: 'Leo', lastName: 'Mazur', age: 9 })
  const d1 = await person(request, club, { firstName: 'Zoe', lastName: 'Obca', age: 9 })
  for (const personId of [c1, c3, adult.personId, teen.personId]) await join(zaki, personId, 'participant')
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
  await guard(g1.personId, teen.personId)
  await guard(g2.personId, c3)
  await guard(other.personId, d1)
  const day = options.day ?? safeDay(undefined, 4)
  const match = await createMatch(request, club, {
    groupId: zaki,
    placeId: place,
    coachPersonId: coachStaff.personId,
    day,
    name: 'Mecz domowy',
  })
  if (options.dutiesOn !== false) await setDuties(request, admin, { enabled: true, withdrawCutoffHours: 24 })
  return {
    club,
    section,
    place,
    zaki,
    orliki,
    coach: { ...coachStaff, firstName: 'Tomasz', lastName: 'Trener' },
    otherCoach: { ...otherCoachStaff, firstName: 'Olek', lastName: 'Orlikowy' },
    coordinator: { ...coordinatorStaff, firstName: 'Krystyna', lastName: 'Koordynator' },
    g1,
    g2,
    adult,
    other,
    teen,
    c1,
    c3,
    d1,
    day,
    activity: match.activity,
    occurrence: match.occurrence,
    occurrenceStartAt: match.startAt,
  }
}

export type SlotInput = {
  /** The session; phase 5 (#1130): or `clubEventId` for a slot on a club event as a whole. */
  occurrenceId?: string
  clubEventId?: string
  name: string
  capacity: number
  audience?: 'group' | 'section' | 'event'
  startsAt?: string
  endsAt?: string
  notes?: string | null
}

export function createSlot(request: APIRequestContext, token: string, data: SlotInput) {
  return call<DutiesBody>(request, 'POST', '/api/duties/slots', token, { data })
}

/** A slot the caller must be able to create (201), its id and version. */
export async function slotOn(
  request: APIRequestContext,
  token: string,
  data: SlotInput,
): Promise<{ id: string; updatedAt: string }> {
  const result = await createSlot(request, token, data)
  expect(result.status, `POST /api/duties/slots ${JSON.stringify(result.body)}`).toBe(201)
  return { id: String(result.body?.id), updatedAt: String(result.body?.updatedAt) }
}

export function updateSlot(request: APIRequestContext, token: string, id: string, data: Record<string, unknown>) {
  return call<DutiesBody>(request, 'PUT', `/api/duties/slots/${id}`, token, { data })
}

export function cancelSlot(request: APIRequestContext, token: string, id: string, updatedAt: string) {
  return call<DutiesBody>(request, 'POST', `/api/duties/slots/${id}/cancel`, token, { data: { updatedAt } })
}

export function signUp(request: APIRequestContext, token: string, slotId: string) {
  return call<DutiesBody>(request, 'POST', `/api/duties/slots/${slotId}/sign-up`, token, { data: {} })
}

export function withdraw(request: APIRequestContext, token: string, signupId: string, updatedAt: string) {
  return call<DutiesBody>(request, 'POST', `/api/duties/signups/${signupId}/withdraw`, token, { data: { updatedAt } })
}

export function release(request: APIRequestContext, token: string, signupId: string, updatedAt: string) {
  return call<DutiesBody>(request, 'POST', `/api/duties/signups/${signupId}/release`, token, { data: { updatedAt } })
}

export type SlotViewBody = {
  id: string
  target: 'session' | 'event'
  name: string
  startsAt: string
  endsAt: string
  capacity: number
  taken: number
  free: number
  audience: string
  notes: string | null
  status: string
  closed: boolean
  canSignUp: boolean
  canEdit: boolean
  canCoordinate: boolean
  volunteers: Array<{ name: string; mine: boolean; status: string; signupId?: string; updatedAt?: string }>
  mySignup: { id: string; status: string; afterCutoff: boolean; expiresAt: string | null; updatedAt: string } | null
  takeOver: { signupId: string; updatedAt: string } | null
  updatedAt: string
}

export type DutiesViewBody = DutiesBody & {
  session: { id: string; startAt: string; endAt: string; status: string }
  clubEvent: { id: string; name: string; startAt: string | null; endAt: string | null; canManage: boolean } | null
  cutoffHours: number
  minor: boolean
  canManage: boolean
  canCoordinate: boolean
  slots: SlotViewBody[]
}

export function dutiesView(request: APIRequestContext, token: string, occurrenceId: string) {
  return call<DutiesViewBody>(request, 'GET', `/api/duties/occurrences/${occurrenceId}`, token)
}

/** One slot as the caller sees it (the view must answer 200 and hold it). */
export async function slotAs(
  request: APIRequestContext,
  token: string,
  occurrenceId: string,
  slotId: string,
): Promise<SlotViewBody> {
  const view = await dutiesView(request, token, occurrenceId)
  expect(view.status, `GET /api/duties/occurrences/${occurrenceId} ${JSON.stringify(view.body)}`).toBe(200)
  const slot = view.body?.slots.find((row) => row.id === slotId)
  expect(slot, `slot ${slotId} is visible ${JSON.stringify(view.body)}`).toBeTruthy()
  return slot as SlotViewBody
}

export function contactsOf(request: APIRequestContext, token: string, slotId: string) {
  return call<
    DutiesBody & { items: Array<{ personId: string; fullName: string; phone: string | null; shared: boolean }> }
  >(request, 'GET', `/api/duties/slots/${slotId}/contacts`, token)
}

/** A member's phone and (optionally) the consent to share contact data with the club's staff (REQ-037). */
export async function sharePhone(request: APIRequestContext, token: string, phone: string, consent: boolean) {
  const me = await getMe(request, token)
  const result = await putMe(
    request,
    token,
    { phone, ...(consent ? { shareContactWithCoaches: true } : {}) },
    me.body?.person.updatedAt,
  )
  expect(result.status, `PUT /api/people/me ${JSON.stringify(result.body)}`).toBe(200)
}

/** The duties notices a member received, as `type` strings. */
export async function dutyNoticeTypes(request: APIRequestContext, token: string): Promise<string[]> {
  return (await readNotifications(request, token))
    .map((item) => item.type)
    .filter((type): type is string => typeof type === 'string' && type.startsWith('duties.'))
}

/** One row of a duties table, read straight from the database. */
export async function dbRow<T extends Record<string, unknown>>(sql: string, params: unknown[]): Promise<T | undefined> {
  return withClient(async (client) => (await client.query<T>(sql, params)).rows[0])
}

export async function dbCount(sql: string, params: unknown[]): Promise<number> {
  const row = await dbRow<{ count: string }>(sql, params)
  return Number(row?.count ?? 0)
}

/** Runs `duties:daily` for the club now through the club job sweep. */
export async function runDutiesDaily(club: Club, mercatoCli: (args: string[]) => unknown) {
  await withClient((client) =>
    client.query(
      `insert into foundation_club_jobs (tenant_id, organization_id, job_key, next_due_at, created_at, updated_at)
         values ($1, $2, 'duties:daily', now() - interval '1 minute', now(), now())
         on conflict (tenant_id, organization_id, job_key)
         do update set next_due_at = now() - interval '1 minute', lease_until = null`,
      [club.tenant.tenantId, club.tenant.organizationId],
    ),
  )
  mercatoCli(['foundation', 'club-jobs', 'sweep', '--job', 'duties:daily'])
}

// Phase 2 (TEST-VD09, TEST-VD10; #1127): templates and the caller's duties.

export type TemplateItemInput = {
  name: string
  capacity: number
  startOffsetMinutes: number
  durationMinutes: number
  audience: 'group' | 'section'
  notes?: string | null
}

export function createTemplate(
  request: APIRequestContext,
  token: string,
  data: { sectionId: string; name: string; items: TemplateItemInput[] },
) {
  return call<DutiesBody>(request, 'POST', '/api/duties/templates', token, { data })
}

export function updateTemplate(request: APIRequestContext, token: string, id: string, data: Record<string, unknown>) {
  return call<DutiesBody>(request, 'PUT', `/api/duties/templates/${id}`, token, { data })
}

export function deleteTemplate(request: APIRequestContext, token: string, id: string, updatedAt: string) {
  return call<DutiesBody>(request, 'DELETE', `/api/duties/templates/${id}`, token, { data: { updatedAt } })
}

export type TemplateBody = {
  id: string
  sectionId: string
  name: string
  items: TemplateItemInput[]
  people: number
  canEdit: boolean
  updatedAt: string
}

export function listTemplates(request: APIRequestContext, token: string, query = '') {
  return call<DutiesBody & { items: TemplateBody[]; total: number; sections: { id: string; name: string }[] }>(
    request,
    'GET',
    `/api/duties/templates${query}`,
    token,
  )
}

export function applyTemplate(request: APIRequestContext, token: string, occurrenceId: string, templateId: string) {
  return call<DutiesBody & { ids?: string[] }>(
    request,
    'POST',
    `/api/duties/occurrences/${occurrenceId}/apply-template`,
    token,
    { data: { templateId } },
  )
}

export type MyDutiesBody = DutiesBody & {
  mine: Array<{ signupId: string; slotId: string; occurrenceId: string; name: string; status: string }>
  open: {
    items: Array<{ slotId: string; occurrenceId: string; name: string; free: number }>
    total: number
    page: number
    pageSize: number
    totalPages: number
  }
}

export function myDuties(request: APIRequestContext, token: string, query = '') {
  return call<MyDutiesBody>(request, 'GET', `/api/duties/my${query}`, token)
}

export function myDutiesSummary(request: APIRequestContext, token: string) {
  return call<DutiesBody & { next: { slotId: string; name: string } | null; openCount: number }>(
    request,
    'GET',
    '/api/duties/my?summary=today',
    token,
  )
}

// Phase 3 (TEST-VD11…TEST-VD13; #1128): swap requests, take-overs, the tick, the unfilled view, help and counts.

export function requestSwap(request: APIRequestContext, token: string, signupId: string, updatedAt: string) {
  return call<DutiesBody>(request, 'POST', `/api/duties/signups/${signupId}/swap-request`, token, {
    data: { updatedAt },
  })
}

export function takeOver(request: APIRequestContext, token: string, signupId: string, updatedAt: string) {
  return call<DutiesBody>(request, 'POST', `/api/duties/signups/${signupId}/take-over`, token, { data: { updatedAt } })
}

export function requestHelp(request: APIRequestContext, token: string, slotId: string) {
  return call<DutiesBody & { recipientCount?: number; nextHelpRequestAt?: string | null; nextAt?: string }>(
    request,
    'POST',
    `/api/duties/slots/${slotId}/help-request`,
    token,
    { data: {} },
  )
}

export type UnfilledBody = {
  slotId: string
  occurrenceId: string
  clubEventId: string | null
  activityName: string | null
  name: string
  free: number
  swapRequested: number
  nextHelpRequestAt: string | null
  canCoordinate: boolean
}

export function openDuties(request: APIRequestContext, token: string, query = '') {
  return call<DutiesBody & { items: UnfilledBody[]; total: number }>(request, 'GET', `/api/duties/open${query}`, token)
}

export function freePlaceCounts(request: APIRequestContext, token: string, occurrenceIds: string[]) {
  return call<DutiesBody & { items: Array<{ occurrenceId: string; freePlaces: number }> }>(
    request,
    'GET',
    `/api/duties/counts?occurrenceIds=${occurrenceIds.join(',')}`,
    token,
  )
}

/** Runs the 15-minute duties tick for the club as of `now` (`yarn mercato duties tick --now`); its counts. */
export function runDutiesTick(club: Club, mercatoCli: (args: string[]) => unknown, now: Date) {
  return mercatoCli([
    'duties',
    'tick',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    '--now',
    now.toISOString(),
  ]) as { reminders?: number; unfilled?: number; expired?: number }
}

/** How many duties notices of `type` a member received. */
export async function dutyNoticeCount(request: APIRequestContext, token: string, type: string): Promise<number> {
  return (await dutyNoticeTypes(request, token)).filter((item) => item === type).length
}

// Phase 4 (TEST-VD14, TEST-VD15; #1129): assignments with acceptance and the fairness view.

export function candidatesOf(request: APIRequestContext, token: string, slotId: string, q = '') {
  return call<DutiesBody & { items: Array<{ personId: string; fullName: string; overlap: boolean }>; total: number }>(
    request,
    'GET',
    `/api/duties/slots/${slotId}/candidates${q ? `?q=${encodeURIComponent(q)}` : ''}`,
    token,
  )
}

export function assign(request: APIRequestContext, token: string, slotId: string, personId: string) {
  return call<DutiesBody & { expiresAt?: string | null }>(
    request,
    'POST',
    `/api/duties/slots/${slotId}/assign`,
    token,
    {
      data: { personId },
    },
  )
}

export function acceptAssignment(request: APIRequestContext, token: string, signupId: string, updatedAt: string) {
  return call<DutiesBody>(request, 'POST', `/api/duties/signups/${signupId}/accept`, token, { data: { updatedAt } })
}

export function declineAssignment(request: APIRequestContext, token: string, signupId: string, updatedAt: string) {
  return call<DutiesBody>(request, 'POST', `/api/duties/signups/${signupId}/decline`, token, { data: { updatedAt } })
}

export type FairnessBody = DutiesBody & {
  items: Array<{
    familyLabel: string
    members: string[]
    done: number
    upcoming: number
    swapped: number
    released: number
  }>
  total: number
  sectionId: string | null
  period: { from: string; to: string }
  sections: Array<{ id: string; name: string }>
}

export function fairnessOf(request: APIRequestContext, token: string, query = '') {
  return call<FairnessBody>(request, 'GET', `/api/duties/fairness${query}`, token)
}
