import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { calendarDate } from '../_fixtures/club'
import {
  createCliClub,
  historyOf,
  markCounted,
  operatorSession,
  pilotOf,
  removeCliClub,
  signInWithNewPassword,
  type CliClub,
} from '../_fixtures/pilot-register'

// TEST-PR01 (pilot register spec REQ-PR01, REQ-PR02, PR-AC-01, PR-AC-02; #993): `club_core create-club` adds the club to
// the register as Awaiting activation, 3 months, in the operator scope. Once the row is counted (the runner allows a
// counted row to act outside production), the club administrator's first sign-in sets the start to the club's today
// and the status Pilot, with the end, the first paid month and the price guarantee computed; a second sign-in changes
// nothing. The operator's history shows the capture, and the club's own audit log has no `pilot_register.*` entry.
test.describe.configure({ timeout: 600_000 })

/** Adds `months` to `date` the way the register does (the day before the same day, clamped to the month's end). */
function expectedEnd(start: string, months: number): string {
  const [year, month, day] = start.split('-').map(Number)
  const index = year * 12 + (month - 1) + months
  const targetYear = Math.floor(index / 12)
  const targetMonth = (index % 12) + 1
  const last = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate()
  const endDay = day > last ? last : day - 1
  return new Date(Date.UTC(targetYear, targetMonth - 1, endDay)).toISOString().slice(0, 10)
}

test('TEST-PR01 the club administrator’s first sign-in starts the pilot of a counted club', async ({ request }) => {
  const { init, token: operator } = await operatorSession(request)
  let club: CliClub | null = null
  try {
    club = createCliClub('pr01')
    const created = await pilotOf(request, operator, club.slug)
    expect(created).toMatchObject({
      clubOrganizationId: club.organizationId,
      clubName: club.name,
      status: 'awaiting_activation',
      lengthMonths: 3,
      startDate: null,
      endDate: null,
      // The runner sets no VEREINO_ENVIRONMENT: a new row is not counted.
      counted: false,
    })
    const counted = await markCounted(request, operator, created)
    expect(counted).toMatchObject({ counted: true, status: 'awaiting_activation' })

    // The rows live in the operator scope, never in the club's organization.
    const scopes = await withClient(async (client) => {
      const { rows } = await client.query<{ tenant_id: string; organization_id: string }>(
        `select tenant_id, organization_id from pilot_register_pilots where club_organization_id = $1`,
        [club?.organizationId],
      )
      return rows
    })
    expect(scopes).toEqual([{ tenant_id: init.tenantId, organization_id: init.organizationId }])

    const today = calendarDate(0, 'Europe/Warsaw')
    await signInWithNewPassword(request, club.adminUserId, club.email)
    await expect
      .poll(async () => (await pilotOf(request, operator, club?.slug ?? '')).status, { timeout: 30_000 })
      .toBe('pilot')
    const started = await pilotOf(request, operator, club.slug)
    const end = expectedEnd(today, 3)
    const [endYear, endMonth] = end.split('-').map(Number)
    const firstPaid = new Date(Date.UTC(endYear, endMonth, 1)).toISOString().slice(0, 10)
    const guarantee = new Date(Date.UTC(endYear, endMonth + 12, 0)).toISOString().slice(0, 10)
    expect(started).toMatchObject({
      startDate: today,
      endDate: end,
      firstPaidMonth: firstPaid,
      priceGuaranteedUntil: guarantee,
    })

    // A second sign-in captures nothing.
    await signInWithNewPassword(request, club.adminUserId, club.email)
    const again = await pilotOf(request, operator, club.slug)
    expect(again.updatedAt).toBe(started.updatedAt)

    const history = await historyOf(request, operator, started.id)
    expect(history.map((entry) => entry.action)).toEqual(['start', 'update', 'create'])
    const start = history[0]
    expect(start.actor).toBeNull()
    expect(start.changes).toEqual(
      expect.arrayContaining([
        { field: 'status', before: 'awaiting_activation', after: 'pilot' },
        { field: 'startDate', before: null, after: today },
      ]),
    )
    expect(history[1]).toMatchObject({ reason: 'counted for the test' })
    expect(history[1].actor).toBeTruthy()

    // Every register entry is logged in the operator scope: the club's audit log has none.
    const clubEntries = await withClient(async (client) => {
      const { rows } = await client.query<{ count: string }>(
        `select count(*)::text as count from action_logs where tenant_id = $1 and resource_kind like 'pilot_register%'`,
        [club?.tenantId],
      )
      return Number(rows[0]?.count ?? 0)
    })
    expect(clubEntries).toBe(0)
  } finally {
    if (club) await removeCliClub(request, club)
  }
})
