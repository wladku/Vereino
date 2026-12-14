import { expect, test } from '@playwright/test'
import { signInBrowserContext } from '../_fixtures/auth'
import { calendarDate, call } from '../_fixtures/club'
import {
  clubPilotOf,
  createCliClub,
  markCounted,
  operatorSession,
  pilotEnd,
  pilotOf,
  pilotWrite,
  removeCliClub,
  runPilotDaily,
  signInWithNewPassword,
  startEndingIn,
  type CliClub,
} from '../_fixtures/pilot-register'
import { uiText } from '../_fixtures/ui-text'

// TEST-PR07 (pilot register spec REQ-PR11, REQ-PR05, PR-AC-11; #995): a counted club past its end, still Deciding. The
// daily job moves it to the placeholder No decision and sends no reminder; the administrator sees the "ended" banner,
// and every club route still answers (nothing is restricted or deleted). An extension from No decision counts from
// today: the new end is today + 1 month − 1 day and the status is Pilot again.
test.describe.configure({ timeout: 600_000 })

const ZONE = 'Europe/Warsaw'

test('TEST-PR07 a pilot past its end shows No decision and restricts nothing', async ({ request, page }, testInfo) => {
  const { token: operator } = await operatorSession(request)
  let club: CliClub | null = null
  try {
    club = createCliClub('pr07')
    const counted = await markCounted(request, operator, await pilotOf(request, operator, club.slug))
    const today = calendarDate(0, ZONE)
    // A 1-month pilot that ended 3–10 days ago, still marked Deciding.
    const start = startEndingIn(today, -10, -3)
    const past = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: counted.updatedAt,
      startDate: start,
      lengthMonths: 1,
      status: 'deciding',
      reason: 'pilot ended for the test',
    })
    expect(past.status, JSON.stringify(past.body)).toBe(200)
    const end = pilotEnd(start, 1)
    expect(past.body).toMatchObject({ status: 'deciding', endDate: end })

    const run = runPilotDaily(club)
    expect(run).toMatchObject({
      status: 'ok',
      advance: { done: true, to: 'no_decision' },
      reminder: { done: false, skipped: 'not_due' },
    })
    expect((await pilotOf(request, operator, club.slug)).status).toBe('no_decision')
    expect(runPilotDaily(club).advance).toMatchObject({ done: false, skipped: 'unchanged' })

    // The administrator sees the "ended" banner; the club works as before.
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    expect(await clubPilotOf(request, admin.token)).toMatchObject({
      status: 'no_decision',
      endDate: end,
      banner: 'ended',
    })
    for (const path of ['/api/club_core/settings', '/api/people/persons?pageSize=5', '/api/groups/groups?pageSize=5']) {
      const answer = await call(request, 'GET', path, admin.token)
      expect(answer.status, `${path} ${JSON.stringify(answer.body)}`).toBe(200)
    }
    await signInBrowserContext(page.request, club.email, admin.password)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/backend/club/settings')
    const banner = page.getByTestId('pilot-register-banner')
    await expect(banner).toBeVisible()
    await expect(banner).toContainText(uiText('club_core.access.banner.endedTitle'))
    await expect(page.getByTestId('pilot-register-settings-status')).toHaveText(
      uiText('club_core.access.status.no_decision'),
    )
    await testInfo.attach('pr07-no-decision', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })

    // An extension from No decision counts from today.
    const undecided = await pilotOf(request, operator, club.slug)
    const extended = await pilotWrite(request, operator, counted.id, 'extend', {
      updatedAt: undecided.updatedAt,
      months: 1,
      reason: 'the club answered late',
    })
    expect(extended.status, JSON.stringify(extended.body)).toBe(200)
    expect(extended.body).toMatchObject({ status: 'pilot', endDate: pilotEnd(today, 1) })
    expect(await clubPilotOf(request, admin.token)).toMatchObject({ status: 'pilot', banner: null })
  } finally {
    if (club) await removeCliClub(request, club)
  }
})
