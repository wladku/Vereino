import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { birthDateTurning, calendarDate, call, createAccount, createPerson, uniqueSuffix } from '../_fixtures/club'
import { createGuardianship } from '../_fixtures/people'
import {
  createCliClub,
  operatorSession,
  pilotOf,
  removeCliClub,
  runPilotDaily,
  signInWithNewPassword,
  type CliClub,
} from '../_fixtures/pilot-register'
import { removeDayRecords, seedDayRecords, usageOfDay, usageRows } from '../_fixtures/pilot-usage'

// TEST-US01 and TEST-US02 (operator usage statistics spec REQ-US01, REQ-US02, REQ-US11, US-AC-01, US-AC-02, US-AC-11;
// DD-US02, DD-US05; #1400): the daily job of a club stores one row per catalogue metric of the previous club day, each
// an integer the owning module counted in the club's own scope, in the operator scope only. Club A has a club
// administrator who also coaches, a coach, two guardians with an active account (one of two children) and one merely
// invited, an adult participant with an own account; yesterday it held 2 planned and 1 done session (plus a cancelled
// and a deleted one), took 2 member and 1 link declarations (plus one by staff), created 1 club event (plus a deleted
// one), 2 staff and 1 family messages (plus a revision and a system message), 3 charges (plus a cancelled one) and 2
// payments (plus a reversed one). Club B has other records; each club's rows reflect only its own. A rerun writes
// nothing. A row holds a register row id, a day, a catalogue key and an integer, nothing else. (Switching a source
// module off, which leaves its metrics absent, is the unit-tested `hasRegistration` branch: this runtime enables every
// module, as E27-S03 notes for `payments`.)
test.describe.configure({ timeout: 900_000 })

const DAY_MS = 86_400_000

async function setLastLogin(userId: string, ago: number | null): Promise<void> {
  await withClient(async (client) => {
    await client.query('update users set last_login_at = $2 where id = $1', [
      userId,
      ago === null ? null : new Date(Date.now() - ago * DAY_MS),
    ])
  })
}

async function addMemberships(club: CliClub, members: Array<[string, 'coach' | 'participant']>): Promise<void> {
  const groupId = randomUUID()
  await withClient(async (client) => {
    await client.query(
      `insert into groups_groups (id, tenant_id, organization_id, section_id, name, kind, created_at, updated_at)
         values ($1, $2, $3, $4, 'US01', 'team', now(), now())`,
      [groupId, club.tenantId, club.organizationId, randomUUID()],
    )
    for (const [personId, role] of members) {
      await client.query(
        `insert into groups_memberships (tenant_id, organization_id, group_id, person_id, role, valid_from, created_at,
            updated_at)
           values ($1, $2, $3, $4, $5, $6, now(), now())`,
        [club.tenantId, club.organizationId, groupId, personId, role, calendarDate(-60)],
      )
    }
  })
}

async function adminPersonOf(club: CliClub): Promise<string> {
  return withClient(async (client) => {
    const result = await client.query<{ id: string }>(
      'select id from people_persons where tenant_id = $1 and organization_id = $2 and user_id = $3',
      [club.tenantId, club.organizationId, club.adminUserId],
    )
    return result.rows[0].id
  })
}

test('ISSUE-1400 the daily job stores the counts of each club, in its own scope only', async ({ request }) => {
  const { token: operator } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const clubA = createCliClub('us01a')
    clubs.push(clubA)
    const clubB = createCliClub('us01b')
    clubs.push(clubB)
    const { token: adminToken } = await signInWithNewPassword(request, clubA.adminUserId, clubA.email)
    const yesterday = calendarDate(-1)

    // --- People of club A ---
    const person = async (firstName: string, years: number) =>
      createPerson(request, adminToken, { firstName, lastName: 'Usage', birthDate: birthDateTurning(years) })
    const account = async (personId: string, label: string) => {
      const created = await createAccount(request, adminToken, personId, `${label}-${uniqueSuffix()}@example.org`)
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      return String(created.body?.userId)
    }
    const adminPerson = await adminPersonOf(clubA)
    // Roles count as held on the club day (yesterday): the club was created today, so its administrator's grant is
    // moved back like the coaches' memberships.
    await withClient(async (client) => {
      await client.query(
        `update people_role_assignments set valid_from = $2 where person_id = $1 and role = 'club_admin'`,
        [adminPerson, calendarDate(-60)],
      )
    })
    const coach = await person('Trener', 35)
    const guardian1 = await person('Opiekunka', 40)
    const guardian2 = await person('Opiekun', 42)
    const invited = await person('Zaproszony', 44)
    const adult = await person('Dorosly', 30)
    const children = [await person('Dziecko', 9), await person('Dziecko', 10), await person('Dziecko', 11)]
    const users = {
      coach: await account(coach, 'trener'),
      guardian1: await account(guardian1, 'opiekunka'),
      guardian2: await account(guardian2, 'opiekun'),
      invited: await account(invited, 'zaproszony'),
      adult: await account(adult, 'dorosly'),
    }
    for (const [guardian, ward] of [
      [guardian1, children[0]],
      [guardian1, children[1]],
      [guardian2, children[2]],
      [invited, children[2]],
    ] as const) {
      await createGuardianship(request, adminToken, {
        guardianPersonId: guardian,
        wardPersonId: ward,
        validFrom: calendarDate(-60),
        consents: { regulations: true },
      })
    }
    await addMemberships(clubA, [
      [adminPerson, 'coach'],
      [coach, 'coach'],
      [adult, 'participant'],
      ...children.map((child) => [child, 'participant'] as [string, 'participant']),
    ])
    // Sign-ins: the administrator 3 days ago, the coach 2, guardian 1 10, guardian 2 40, the adult 1; one invited.
    await setLastLogin(clubA.adminUserId, 3)
    await setLastLogin(users.coach, 2)
    await setLastLogin(users.guardian1, 10)
    await setLastLogin(users.guardian2, 40)
    await setLastLogin(users.adult, 1)
    await setLastLogin(users.invited, null)

    // --- Records of yesterday ---
    await seedDayRecords(clubA, yesterday, {
      sessions: { planned: 2, done: 1, cancelled: 1 },
      declarations: { app: 2, link: 1, staff: 1 },
      clubEvents: 1,
      messages: { coach: 1, club_admin: 1, guardian: 1 },
      charges: 3,
      payments: 2,
    })
    await seedDayRecords(clubB, yesterday, {
      sessions: { planned: 1, done: 0, cancelled: 0 },
      declarations: { app: 0, link: 0, staff: 0 },
      clubEvents: 0,
      messages: {},
      charges: 0,
      payments: 0,
    })

    const rowA = await pilotOf(request, operator, clubA.slug)
    const rowB = await pilotOf(request, operator, clubB.slug)
    const first = runPilotDaily(clubA) as ReturnType<typeof runPilotDaily> & {
      usage: { done: boolean; written: number; failed: string[]; absent: string[] }
    }
    expect(first.usage, JSON.stringify(first)).toMatchObject({ done: true, failed: [], absent: [] })
    expect(first.usage.written).toBeGreaterThan(0)

    expect(await usageOfDay(rowA.id, yesterday)).toEqual({
      'accounts.club_admin': 1,
      'signins_7d.club_admin': 1,
      'signins_30d.club_admin': 1,
      'accounts.coach': 2,
      'signins_7d.coach': 2,
      'signins_30d.coach': 2,
      'accounts.guardian': 2,
      'signins_7d.guardian': 0,
      'signins_30d.guardian': 1,
      'accounts.participant': 1,
      'signins_7d.participant': 1,
      'signins_30d.participant': 1,
      'accounts.any': 5,
      'signins_7d.any': 3,
      'signins_30d.any': 4,
      staff_days_since_signin: 1,
      'sessions.held': 3,
      'sessions.attendance_recorded': 1,
      'sessions.cancelled': 1,
      'attendance.family_declarations': 3,
      'club_events.created': 1,
      'messages.staff': 2,
      'messages.family': 1,
      'charges.issued': 3,
      'payments.recorded': 2,
    })
    // Catch-up: the six days before have their event metrics (none), never sign-ins.
    const earlier = await usageOfDay(rowA.id, calendarDate(-2))
    expect(earlier['sessions.held']).toBe(0)
    expect(earlier['accounts.any']).toBeUndefined()
    expect(new Set((await usageRows(rowA.id)).map((row) => row.day)).size).toBe(7)

    // A rerun writes nothing.
    const before = await usageRows(rowA.id)
    const second = runPilotDaily(clubA) as unknown as { usage: { written: number } }
    expect(second.usage.written).toBe(0)
    expect(await usageRows(rowA.id)).toEqual(before)

    // Club B: only its own records.
    runPilotDaily(clubB)
    const ofB = await usageOfDay(rowB.id, yesterday)
    expect(ofB).toMatchObject({
      'sessions.held': 1,
      'sessions.attendance_recorded': 0,
      'messages.staff': 0,
      'charges.issued': 0,
      'payments.recorded': 0,
    })

    // Nothing but the register row, the day, the key and the integer; all in the operator scope.
    await withClient(async (client) => {
      const columns = await client.query<{ column_name: string }>(
        `select column_name from information_schema.columns where table_name = 'pilot_register_usage_days'
          order by column_name`,
      )
      expect(columns.rows.map((row) => row.column_name)).toEqual([
        'created_at',
        'day',
        'id',
        'metric',
        'organization_id',
        'pilot_id',
        'tenant_id',
        'value',
      ])
      const scopes = await client.query<{ tenant_id: string }>(
        'select distinct tenant_id from pilot_register_usage_days where pilot_id = any($1::uuid[])',
        [[rowA.id, rowB.id]],
      )
      expect(scopes.rows.map((row) => row.tenant_id)).not.toContain(clubA.tenantId)
      expect(scopes.rows.map((row) => row.tenant_id)).not.toContain(clubB.tenantId)
    })

    // The operator reads them in the list (the not counted tab on this non-production instance).
    const list = await call<{
      items: Array<{ pilotId: string; active7d: number | null; sessionsHeld7d: number | null }>
    }>(
      request,
      'GET',
      `/api/pilot_register/usage/clubs?counted=not_counted&q=${encodeURIComponent(clubA.slug)}`,
      operator,
    )
    expect(list.status).toBe(200)
    expect(list.body?.items).toEqual([expect.objectContaining({ pilotId: rowA.id, active7d: 3, sessionsHeld7d: 3 })])
  } finally {
    for (const club of clubs) {
      await removeDayRecords(club)
      await removeCliClub(request, club)
    }
  }
})
