import { expect, test } from '@playwright/test'
import { call } from '../_fixtures/club'
import {
  createCliClub,
  historyOf,
  operatorSession,
  pilotDetail,
  pilotOf,
  removeCliClub,
  runDailyJob,
  signInWithNewPassword,
  type CliClub,
  type PilotRow,
} from '../_fixtures/pilot-register'

// TEST-PR03 (pilot register spec REQ-PR03, J-PR04, PR-AC-03, DD-PR04, Q-PR10; #993): a club created on an instance that is
// not production (the runner sets no `VEREINO_ENVIRONMENT`) is in the register but Not counted: its administrator's
// sign-in captures no start, its daily job stores no monthly snapshot (phase 2, #994), and the default list hides it;
// `counted=false` and `counted=all` show it. (The phase 3 reminder step is not built yet; the runtime switch
// `registerMayAct` that stops a counted row outside production is unit-tested in `lib/__tests__/status-scope.test.ts`,
// because the runner's server must allow it.)
test.describe.configure({ timeout: 600_000 })

test('TEST-PR03 a club outside production is not counted and starts nothing', async ({ request }) => {
  const { token: operator } = await operatorSession(request)
  let club: CliClub | null = null
  try {
    club = createCliClub('pr03')
    const row = await pilotOf(request, operator, club.slug)
    expect(row).toMatchObject({ counted: false, status: 'awaiting_activation', startDate: null })

    await signInWithNewPassword(request, club.adminUserId, club.email)
    // The sign-in subscriber runs in the request; give it the same time a capture would take.
    await new Promise((resolve) => setTimeout(resolve, 3_000))
    const after = await pilotOf(request, operator, club.slug)
    expect(after).toMatchObject({ counted: false, status: 'awaiting_activation', startDate: null, endDate: null })
    expect(after.updatedAt).toBe(row.updatedAt)
    expect((await historyOf(request, operator, row.id)).map((entry) => entry.action)).toEqual(['create'])

    // The daily job runs for the club but stores no snapshot of a row that is not counted.
    expect(await runDailyJob(club)).toBeNull()
    expect((await pilotDetail(request, operator, row.id)).snapshots).toEqual([])
    expect((await historyOf(request, operator, row.id)).map((entry) => entry.action)).toEqual(['create'])

    const list = async (query: string) => {
      const answer = await call<{ items: PilotRow[] }>(
        request,
        'GET',
        `/api/pilot_register/pilots?q=${encodeURIComponent(club?.slug ?? '')}${query}`,
        operator,
      )
      expect(answer.status, JSON.stringify(answer.body)).toBe(200)
      return (answer.body?.items ?? []).map((item) => item.clubSlug)
    }
    expect(await list('')).toEqual([])
    expect(await list('&counted=true')).toEqual([])
    expect(await list('&counted=false')).toEqual([club.slug])
    expect(await list('&counted=all')).toEqual([club.slug])
  } finally {
    if (club) await removeCliClub(request, club)
  }
})
