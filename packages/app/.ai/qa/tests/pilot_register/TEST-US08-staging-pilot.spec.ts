import { expect, test } from '@playwright/test'
import { signInThroughForm } from '../_fixtures/members'
import {
  OPERATOR_EMAIL,
  createCliClub,
  historyOf,
  markCounted,
  operatorSession,
  pilotDetail,
  pilotOf,
  pilotWrite,
  removeCliClub,
  runPilotDaily,
  setStagingPilot,
  usageList,
  usageRowCount,
  type CliClub,
} from '../_fixtures/pilot-register'
import { uiText } from '../_fixtures/ui-text'

// TEST-US08 (operator usage statistics spec REQ-US06, J-US06, US-AC-06, DD-US11; #1396): on a non-production instance
// (the runner's) the operator marks a not counted register row in `pilot` status as a staging pilot with a reason. No
// reason answers 400, a counted row 409 `staging_pilot_not_allowed`, a stale `updatedAt` 409 `version_conflict`; the
// mark and its reason are in the history. The daily job then leaves `counted`, status, dates and reminders as they
// were while it stores the club's usage rows; the club is listed under "Staging pilot" among the watched clubs and
// leaves the "Not counted" view. Removing the mark (with a reason) brings it back there. In the browser the operator
// marks a second club through the dialog on its register row (the reason is required) and sees the tag. The refusal
// on a production instance is the unit-tested rule `stagingPilotRefusal` (the runner's server is not production).
test.describe.configure({ timeout: 900_000 })

test('TEST-US08 the operator marks a staging pilot without starting its pilot', async ({ request, page }) => {
  const { token: operator, password } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const staging = createCliClub('us08-s')
    const counted = createCliClub('us08-c')
    const uiClub = createCliClub('us08-u')
    clubs.push(staging, counted, uiClub)
    const notCounted = await pilotOf(request, operator, staging.slug)
    expect(notCounted.counted).toBe(false)
    // A pilot that runs on staging: status `pilot` with dates and a future end.
    const started = await pilotWrite(request, operator, notCounted.id, '', {
      updatedAt: notCounted.updatedAt,
      status: 'pilot',
      startDate: new Date().toISOString().slice(0, 10),
      reason: 'pilot on staging since November',
    })
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const before = started.body as NonNullable<typeof started.body>

    // No reason: 400; a counted row: 409; a stale version: 409.
    expect((await setStagingPilot(request, operator, before, true, null)).status).toBe(400)
    expect((await setStagingPilot(request, operator, before, true, '  ')).status).toBe(400)
    const countedRow = await markCounted(request, operator, await pilotOf(request, operator, counted.slug))
    const refused = await setStagingPilot(request, operator, countedRow, true, 'should be refused')
    expect(refused.status).toBe(409)
    expect((refused.body as unknown as { code?: string }).code).toBe('staging_pilot_not_allowed')
    const stale = await setStagingPilot(
      request,
      operator,
      { id: before.id, updatedAt: '2020-01-01T00:00:00.000Z' },
      true,
      'stale',
    )
    expect(stale.status).toBe(409)
    expect((stale.body as unknown as { code?: string }).code).toBe('version_conflict')

    // The mark, with its reason in the history.
    const marked = await setStagingPilot(request, operator, before, true, 'agreed by phone')
    expect(marked.status, JSON.stringify(marked.body)).toBe(200)
    expect(marked.body).toMatchObject({ stagingPilot: true, counted: false, status: 'pilot' })
    expect(marked.body?.stagingPilotSince).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const history = await historyOf(request, operator, before.id)
    expect(history[0]).toMatchObject({ action: 'staging_pilot', reason: 'agreed by phone' })

    // The daily job: the register row stays as it was, the usage rows are stored.
    const run = runPilotDaily(staging)
    expect(run.status).toBe('ok')
    expect(run.usage.done, JSON.stringify(run.usage)).toBe(true)
    expect(run.usage.problem).toBeNull()
    expect(await usageRowCount(before.id)).toBeGreaterThan(0)
    const afterJob = await pilotDetail(request, operator, before.id)
    expect(afterJob).toMatchObject({
      counted: false,
      status: 'pilot',
      startDate: before.startDate,
      endDate: before.endDate,
      updatedAt: marked.body?.updatedAt,
    })

    // The list: under "Staging pilot" among the watched clubs, no longer in "Not counted".
    const watched = await usageList(request, operator, `q=${staging.slug}`)
    expect(watched.items).toHaveLength(1)
    expect(watched.items[0]).toMatchObject({ pilotId: before.id, group: 'staging_pilot', stagingPilot: true })
    expect(watched.items[0].latestDay).not.toBeNull()
    expect((await usageList(request, operator, `counted=not_counted&q=${staging.slug}`)).items).toHaveLength(0)
    expect((await usageList(request, operator, `group=staging_pilot&q=${staging.slug}`)).items).toHaveLength(1)

    // Removing the mark (a reason again) brings it back to "Not counted".
    const unmarked = await setStagingPilot(
      request,
      operator,
      marked.body as NonNullable<typeof marked.body>,
      false,
      'moved to production',
    )
    expect(unmarked.status).toBe(200)
    expect(unmarked.body).toMatchObject({ stagingPilot: false, stagingPilotSince: null, counted: false })
    expect((await usageList(request, operator, `counted=not_counted&q=${staging.slug}`)).items).toHaveLength(1)

    // The browser: the dialog on the register row needs a reason; then the tag shows.
    await page.setViewportSize({ width: 1440, height: 900 })
    await signInThroughForm(page, OPERATOR_EMAIL, password)
    const uiRow = await pilotOf(request, operator, uiClub.slug)
    await page.goto(`/backend/operator/pilots/${uiRow.id}`)
    await expect(page.getByTestId('pilot-detail')).toBeVisible()
    await expect(page.getByTestId('pilot-staging-pilot')).toHaveCount(0)
    await page.getByTestId('pilot-action-staging-pilot').click()
    const dialog = page.getByTestId('pilot-dialog-staging-pilot')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('#pilot-reason')).toBeFocused()
    await page.getByTestId('pilot-dialog-submit').click()
    await expect(page.getByTestId('pilot-dialog-error')).toContainText(uiText('pilot_register.dialog.reasonRequired'))
    await expect(dialog.locator('#pilot-reason')).toHaveAttribute('aria-invalid', 'true')
    await dialog.locator('#pilot-reason').fill('pilot on staging')
    await dialog.locator('#pilot-reason').press('Enter')
    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('pilot-staging-pilot')).toBeVisible()
    await expect(page.getByTestId('pilot-history-reason').first()).toContainText('pilot on staging')
    // A counted row offers no staging pilot action.
    await page.goto(`/backend/operator/pilots/${countedRow.id}`)
    await expect(page.getByTestId('pilot-detail')).toBeVisible()
    await expect(page.getByTestId('pilot-action-staging-pilot')).toHaveCount(0)
  } finally {
    for (const club of clubs) await removeCliClub(request, club)
  }
})
