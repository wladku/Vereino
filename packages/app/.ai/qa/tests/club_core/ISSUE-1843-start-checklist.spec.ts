import { expect, test, type APIRequestContext } from '@playwright/test'
import { birthDateTurning, call, calendarDate, createClub, createPerson, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup, createSeason, signedInStaff } from '../_fixtures/groups'
import { publish, putSettings } from '../_fixtures/publication'

// TEST-CS02 and TEST-CS03 of the club start checklist spec phase 1 (`.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`,
// REQ-CS01, REQ-CS02, REQ-CS05, REQ-CS06; #1843). `GET /api/club_core/start-checklist` on a fresh club answers the five
// `club_core` and `groups` steps open; each turns done after the action on its own page's API, with no tick, and the
// answer folds to `complete` once all five are done (no other contributor is registered in phase 1). Club A's answer
// does not move when club B is fully set up; a treasurer, coordinator and coach get 403, anonymous 401.
// Since phase 2 (#1844) the `people` contributor is registered too: its three lines read open here, the list counts 8
// required steps and stays incomplete; a child put in a group turns `families` done (Q-CS02, the membership half; the
// import half and the coach lines are TEST-CS04, `ISSUE-1844-start-checklist-people.spec.ts`).
// Since phase 3 (#1845) the optional `payments` lines (fees, online payment) read open here too; they never count in
// the 8 required steps (TEST-CS04 payments part, `ISSUE-1845-start-checklist-payments.spec.ts`).
// Since #2096 the required `activities` line `schedule` follows `groups` and reads open here: 9 required steps
// (`ISSUE-2096-start-checklist-schedule.spec.ts`).
// TEST-CS06 (a throwing contributor) is a unit test of the service (`club_core/services/__tests__/start-checklist.test.ts`):
// the harness has no hook that overrides a DI token in the running app.
test.describe.configure({ timeout: 360_000 })

const ROUTE = '/api/club_core/start-checklist'
const PHASE_ONE = ['settings', 'structure', 'season', 'groups', 'club_page']
const ALL_STEPS = [
  'settings',
  'structure',
  'season',
  'groups',
  'schedule',
  'families',
  'families_invited',
  'fees',
  'online_payment',
  'coaches',
  'club_page',
  'first_coach_sign_in',
]

type Line = {
  key: string
  module: string
  state: 'done' | 'open' | 'unknown'
  required: boolean
  href: string
  extraHrefs: string[]
}
type Checklist = { items: Line[]; requiredDone: number; requiredTotal: number; complete: boolean }

async function checklist(request: APIRequestContext, token: string): Promise<Checklist> {
  const result = await call<Checklist>(request, 'GET', ROUTE, token)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  expect(result.response.headers()['cache-control']).toContain('no-store')
  return result.body as Checklist
}

function phaseOne(body: Checklist): Line[] {
  return body.items.filter((line) => PHASE_ONE.includes(line.key))
}

async function states(request: APIRequestContext, token: string): Promise<Record<string, string>> {
  const body = await checklist(request, token)
  return Object.fromEntries(body.items.map((line) => [line.key, line.state]))
}

/** Does every phase 1 step of `club` through the pages' own APIs. */
async function setUpClub(request: APIRequestContext, club: Club, label: string): Promise<void> {
  const token = club.adminToken
  const saved = await putSettings(request, token, {
    shortName: `KS ${label}`,
    bankAccount: '61109010140000071219812874',
    contactPhone: '+48 600 100 200',
  })
  expect(saved.status, JSON.stringify(saved.body)).toBe(200)
  const section = await createStructure(request, token, 'sections', { name: `Akademia ${label}` })
  await createStructure(request, token, 'places', { name: `Orlik ${label}`, kind: 'pitch' })
  await createSeason(request, token, { name: `Sezon ${label}`, startsOn: calendarDate(-30), endsOn: calendarDate(300) })
  await createGroup(request, token, { sectionId: section, name: `Żaki ${label}`, kind: 'team' })
  await publish(request, token, `cs-${label}-${club.tenant.tenantId.slice(0, 8)}`, [])
}

test('TEST-CS02 the phase 1 steps turn done one by one after the actions on their pages', async ({ request }) => {
  const club = await createClub(request, 'cs02')
  try {
    const token = club.adminToken
    const body = await checklist(request, token)
    expect(body.items.map((line) => line.key)).toEqual(ALL_STEPS)
    expect(body.items.map((line) => line.state)).toEqual(ALL_STEPS.map(() => 'open'))
    expect(body).toMatchObject({ requiredDone: 0, requiredTotal: 9, complete: false })
    const first = { ...body, items: phaseOne(body) }
    expect(first.items.map((line) => line.href)).toEqual([
      '/backend/club/settings',
      '/backend/club/sections',
      '/backend/groups/seasons',
      '/backend/groups/groups',
      '/backend/club/publication',
    ])
    // The club phone is edited under Publication, not in the settings form (QA of PR #1854).
    expect(first.items[0].extraHrefs).toEqual(['/backend/club/publication'])
    expect(first.items[1].extraHrefs).toEqual(['/backend/club/places'])
    expect(first.items[2].extraHrefs).toEqual(['/backend/groups/age-categories'])
    expect(first.items.every((line) => line.required)).toBe(true)

    // Settings: the short name alone is not enough (Q-CS01).
    expect((await putSettings(request, token, { shortName: 'KS Victoria' })).status).toBe(200)
    expect((await states(request, token)).settings).toBe('open')
    const saved = await putSettings(request, token, {
      bankAccount: '61109010140000071219812874',
      contactPhone: '+48 600 100 200',
    })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect((await states(request, token)).settings).toBe('done')

    // Structure: a section and a place.
    const section = await createStructure(request, token, 'sections', { name: 'Akademia' })
    expect((await states(request, token)).structure).toBe('open')
    await createStructure(request, token, 'places', { name: 'Orlik', kind: 'pitch' })
    expect((await states(request, token)).structure).toBe('done')

    // Season: a season that ended does not count, a current one does.
    await createSeason(request, token, { name: 'Sezon 2019', startsOn: '2019-09-01', endsOn: '2020-06-30' })
    expect((await states(request, token)).season).toBe('open')
    await createSeason(request, token, {
      name: 'Sezon bieżący',
      startsOn: calendarDate(-30),
      endsOn: calendarDate(300),
    })
    expect((await states(request, token)).season).toBe('done')

    // Groups.
    const group = await createGroup(request, token, { sectionId: section, name: 'Żaki', kind: 'team' })
    expect((await states(request, token)).groups).toBe('done')

    // Club page: published (Q-CS03); the phase 1 lines are all done, the `people` lines still open.
    await publish(request, token, `cs02-${club.tenant.tenantId.slice(0, 8)}`, [])
    const last = await checklist(request, token)
    expect(phaseOne(last).map((line) => line.state)).toEqual(PHASE_ONE.map(() => 'done'))
    expect(last).toMatchObject({ requiredDone: 5, requiredTotal: 9, complete: false })

    // Families without an import: a child in a group today (Q-CS02, #1844).
    const child = await createPerson(request, token, {
      firstName: 'Ola',
      lastName: 'Żak',
      birthDate: birthDateTurning(8),
    })
    await addMembership(request, token, {
      groupId: group,
      personId: child,
      role: 'participant',
      validFrom: calendarDate(-1),
    })
    expect((await states(request, token)).families).toBe('done')
  } finally {
    await club.cleanup()
  }
})

test('TEST-CS03 only the club administrator reads the own club, unaffected by another club', async ({
  request,
  playwright,
  baseURL,
}) => {
  const clubA = await createClub(request, 'cs03-a')
  const clubB = await createClub(request, 'cs03-b')
  try {
    await setUpClub(request, clubB, 'b')
    const b = await checklist(request, clubB.adminToken)
    expect(phaseOne(b).map((line) => line.state)).toEqual(PHASE_ONE.map(() => 'done'))

    const a = await checklist(request, clubA.adminToken)
    expect(a.items.map((line) => [line.key, line.state])).toEqual(ALL_STEPS.map((key) => [key, 'open']))
    expect(a.complete).toBe(false)

    const section = await createStructure(request, clubA.adminToken, 'sections', { name: 'Akademia' })
    for (const role of ['treasurer', 'coach', 'coordinator'] as const) {
      const staff = await signedInStaff(request, clubA, {
        firstName: 'Ola',
        lastName: `Rola-${role}`,
        role,
        ...(role === 'coordinator' ? { sectionId: section } : {}),
      })
      const denied = await call(request, 'GET', ROUTE, staff.token)
      expect(denied.status, `${role} ${JSON.stringify(denied.body)}`).toBe(403)
    }
    // No session: 401. A fresh context, because the shared one keeps the cookies of the sign-ins above.
    const anonymous = await playwright.request.newContext({ baseURL })
    try {
      expect((await anonymous.get(ROUTE)).status()).toBe(401)
    } finally {
      await anonymous.dispose()
    }
  } finally {
    await clubA.cleanup()
    await clubB.cleanup()
  }
})
