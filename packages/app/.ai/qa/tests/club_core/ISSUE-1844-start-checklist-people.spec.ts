import { expect, test, type APIRequestContext } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import {
  OPTIMISTIC_LOCK_HEADER,
  assignRole,
  birthDateTurning,
  call,
  calendarDate,
  createClub,
  createPerson,
  createStaff,
  uniqueSuffix,
} from '../_fixtures/club'
import { previewBulk, sendBulk } from '../_fixtures/bulk-invitations'
import { uniqueAddress } from '../_fixtures/messaging'
import { createGuardianship } from '../_fixtures/people'
import { addMembership, createGroup, createSeason } from '../_fixtures/groups'
import { create as createStructure } from '../_fixtures/club-structure'
import { csvFile, familiesCsv, getImport, importAction, importRows, previewImport } from '../_fixtures/imports'

// TEST-CS04 (people part) of the club start checklist spec phase 2 (`.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`,
// REQ-CS01, Q-CS02, Q-CS11, AC-CS02; #1844). On a fresh club with a group, `GET /api/club_core/start-checklist` answers
// the three `people` lines open; a committed two-row import turns `families` done (Q-CS02, import half; the membership
// half is in TEST-CS02, `ISSUE-1843-start-checklist.spec.ts`). A coach counts only with a `coach` group membership
// valid today (Q-CS11) and an active account: the membership with an invited account leaves `coaches` open, a password
// turns it done, and the coach's first sign-in turns `first_coach_sign_in` done. A failing `people` contributor is the
// unit test `club_core/services/__tests__/start-checklist.test.ts` (no hook overrides a DI token in the running app).
// Since #1936 the optional `families_invited` line (E53, catalogue position 5.5) follows `families`: it stays open after
// the import and while a child in the group has a guardian without an account, and turns done once the bulk invitation
// (`POST /api/people/invitations/bulk`) sends that guardian's invitation; it never counts in the required steps (9 since
// the `schedule` line of #2096).
test.describe.configure({ timeout: 360_000 })

const ROUTE = '/api/club_core/start-checklist'
const PEOPLE_STEPS = ['families', 'families_invited', 'coaches', 'first_coach_sign_in']
const OPTIONAL_PEOPLE_STEPS = ['families_invited']

type Line = { key: string; module: string; state: 'done' | 'open' | 'unknown'; required: boolean; href: string }
type Checklist = { items: Line[]; requiredDone: number; requiredTotal: number; complete: boolean }

async function checklist(request: APIRequestContext, token: string): Promise<Checklist> {
  const result = await call<Checklist>(request, 'GET', ROUTE, token)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body as Checklist
}

async function peopleStates(request: APIRequestContext, token: string): Promise<string[]> {
  const body = await checklist(request, token)
  return PEOPLE_STEPS.map((key) => body.items.find((line) => line.key === key)?.state ?? 'absent')
}

test('TEST-CS04 the families, families invited, coaches and first coach sign-in lines turn done in order', async ({
  request,
}) => {
  const club = await createClub(request, 'cs04')
  try {
    const token = club.adminToken
    const first = await checklist(request, token)
    expect(first.items.map((line) => line.key)).toEqual([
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
    ])
    expect(first.items.filter((line) => line.module === 'people')).toEqual(
      PEOPLE_STEPS.map((key) =>
        expect.objectContaining({ key, state: 'open', required: !OPTIONAL_PEOPLE_STEPS.includes(key) }),
      ),
    )
    expect(first.items.find((line) => line.key === 'families')?.href).toBe('/backend/people/imports')
    expect(first.items.find((line) => line.key === 'families_invited')).toMatchObject({
      href: '/backend/people/invitations',
      labelKey: 'people.startChecklist.steps.families_invited.title',
      hintKey: 'people.startChecklist.steps.families_invited.hint',
    })
    expect(first.items.find((line) => line.key === 'coaches')?.href).toBe('/backend/people/persons')
    expect(first).toMatchObject({ requiredDone: 0, requiredTotal: 9, complete: false })

    const section = await createStructure(request, token, 'sections', { name: 'Akademia' })
    await createSeason(request, token, {
      name: 'Sezon bieżący',
      startsOn: calendarDate(-30),
      endsOn: calendarDate(300),
    })
    const group = await createGroup(request, token, { sectionId: section, name: 'Żaki', kind: 'team' })
    expect(await peopleStates(request, token)).toEqual(['open', 'open', 'open', 'open'])

    // Families: a committed two-row import (no group column, so no membership is made).
    const suffix = uniqueSuffix().slice(-6)
    const preview = await previewImport(
      request,
      token,
      csvFile(
        familiesCsv([
          [
            'Ola',
            `Start${suffix}`,
            '2016-05-01',
            null,
            'Anna',
            `Start${suffix}`,
            `anna.${suffix}@example.org`,
            null,
            null,
          ],
          [
            'Piotr',
            `Start${suffix}`,
            '2017-06-01',
            null,
            'Anna',
            `Start${suffix}`,
            `anna.${suffix}@example.org`,
            null,
            null,
          ],
        ]),
      ),
    )
    expect(await peopleStates(request, token)).toEqual(['open', 'open', 'open', 'open'])
    for (const row of (await importRows(request, token, preview.id)).filter((item) => item.needsDecision)) {
      const decided = await call(request, 'PUT', `/api/people/imports/${preview.id}/rows/${row.id}`, token, {
        data: { action: 'create' },
        headers: { [OPTIMISTIC_LOCK_HEADER]: row.updatedAt },
      })
      expect(decided.status, JSON.stringify(decided.body)).toBe(200)
    }
    const current = await getImport(request, token, preview.id)
    const committed = await importAction(request, token, preview.id, 'commit', current.body?.updatedAt ?? null)
    expect(committed.status, JSON.stringify(committed.body)).toBe(200)
    await expect
      .poll(async () => (await getImport(request, token, preview.id)).body?.status, { timeout: 30_000 })
      .toBe('committed')
    expect(await peopleStates(request, token)).toEqual(['done', 'open', 'open', 'open'])

    // Families invited (#1936): a child in the group whose guardian has an e-mail and no account leaves it open; the
    // bulk invitation of the group sends the guardian's invitation and turns it done.
    const ward = await createPerson(request, token, {
      firstName: 'Ola',
      lastName: `Rodzina${suffix}`,
      birthDate: birthDateTurning(9),
    })
    await addMembership(request, token, {
      groupId: group,
      personId: ward,
      role: 'participant',
      validFrom: calendarDate(-1),
    })
    const parent = await createPerson(request, token, {
      firstName: 'Anna',
      lastName: `Rodzina${suffix}`,
      birthDate: birthDateTurning(38),
      email: uniqueAddress(`cs04-${suffix}`),
    })
    await createGuardianship(request, token, {
      guardianPersonId: parent,
      wardPersonId: ward,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: calendarDate(-1),
    })
    expect(await peopleStates(request, token)).toEqual(['done', 'open', 'open', 'open'])
    const plan = await previewBulk(request, token, `groupId=${group}`)
    expect(plan.status, JSON.stringify(plan.body)).toBe(200)
    expect(plan.body?.items?.toInvite.map((item) => item.personId)).toEqual([parent])
    const sent = await sendBulk(request, token, { groupId: group, personIds: [parent] })
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)
    expect(sent.body?.invited).toBe(1)
    expect(await peopleStates(request, token)).toEqual(['done', 'done', 'open', 'open'])

    // Coaches: a coach role with an invited account and a coach membership of today is not enough (Q-CS11: the
    // membership counts, and the account must be active).
    const coach = await createStaff(request, club, {
      firstName: 'Marek',
      lastName: `Trener${suffix}`,
      birthDate: birthDateTurning(35),
    })
    await assignRole(request, token, { personId: coach.personId, role: 'coach', validFrom: '2020-01-01' })
    await addMembership(request, token, {
      groupId: group,
      personId: coach.personId,
      role: 'coach',
      validFrom: calendarDate(-1),
    })
    expect(await peopleStates(request, token)).toEqual(['done', 'done', 'open', 'open'])

    // The account becomes active with a password: the coach counts, but has not signed in yet.
    const password = `Vereino-${uniqueSuffix()}-Aa1!`
    const reset = await call(request, 'PUT', '/api/auth/users', club.superToken, {
      data: { id: coach.userId, password },
    })
    expect(reset.status, JSON.stringify(reset.body)).toBe(200)
    expect(await peopleStates(request, token)).toEqual(['done', 'done', 'done', 'open'])

    // The coach's first sign-in. The structure (no place), settings and club page are still open: 5 of 8.
    await getAuthToken(request, coach.email, password)
    expect(await peopleStates(request, token)).toEqual(['done', 'done', 'done', 'done'])
    expect(await checklist(request, token)).toMatchObject({ requiredDone: 5, requiredTotal: 9, complete: false })
  } finally {
    await club.cleanup()
  }
})
