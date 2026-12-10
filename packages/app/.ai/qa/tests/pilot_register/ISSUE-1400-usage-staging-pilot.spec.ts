import { expect, test } from '@playwright/test'
import { calendarDate } from '../_fixtures/club'
import { signInThroughForm } from '../_fixtures/members'
import {
  OPERATOR_EMAIL,
  createCliClub,
  historyOf,
  markCounted,
  operatorSession,
  pilotOf,
  pilotWrite,
  reminderDeliveries,
  reminderStamps,
  removeCliClub,
  runPilotDaily,
  startEndingIn,
  type CliClub,
  type PilotRow,
} from '../_fixtures/pilot-register'
import { stagingPilot, usageList, usageOfDay } from '../_fixtures/pilot-usage'
import { uiText } from '../_fixtures/ui-text'

// TEST-US08 (operator usage statistics spec REQ-US06, US-AC-06, J-US06; DD-US11; #1400): on this non-production
// instance the operator marks a not counted club in `pilot` status, whose end is days away, as a staging pilot with a
// reason in the dialog of its register row (an empty reason is shown at the field and sends nothing). The mark and its
// reason are in the history; without a reason the API answers 400, on a counted row 409 `staging_pilot_not_allowed`,
// with a stale version 409 `version_conflict`. After the daily job the row's `counted`, status, dates and reminder
// stamps are unchanged and no register reminder went out, while its usage rows are stored and it is listed under
// "Staging pilot". Removing the mark (with a reason) moves it back to "Not counted". (The refusal on a production
// instance is the unit-tested `stagingPilotRefusal`: this runner is non-production by design.)
test.describe.configure({ timeout: 900_000 })

type Detail = PilotRow & { stagingPilot: boolean; stagingPilotSince: string | null; stagingPilotAllowed: boolean }

test('ISSUE-1400 the operator marks a staging pilot, and nothing else of the register row changes', async ({
  request,
  page,
}) => {
  const { token: operator, password } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const club = createCliClub('us08')
    clubs.push(club)
    const countedClub = createCliClub('us08c')
    clubs.push(countedClub)
    const today = calendarDate()
    const fresh = await pilotOf(request, operator, club.slug)
    expect(fresh.counted).toBe(false)
    // A not counted row in `pilot`, ending 3–6 days from now (a counted one would get its 7-day reminder today).
    const started = await pilotWrite(request, operator, fresh.id, '', {
      updatedAt: fresh.updatedAt,
      reason: 'pilot on staging',
      startDate: startEndingIn(today, 3, 6),
      status: 'pilot',
    })
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const row = started.body as PilotRow
    const counted = await markCounted(request, operator, await pilotOf(request, operator, countedClub.slug))

    // --- Refusals ---
    const noReason = await stagingPilot(request, operator, row, true, null)
    expect(noReason.status, JSON.stringify(noReason.body)).toBe(400)
    const onCounted = await stagingPilot(request, operator, counted, true, 'try')
    expect(onCounted.status).toBe(409)
    expect(onCounted.body?.code).toBe('staging_pilot_not_allowed')
    const stale = await stagingPilot(
      request,
      operator,
      { id: row.id, updatedAt: '2020-01-01T00:00:00.000Z' },
      true,
      'x',
    )
    expect(stale.status).toBe(409)
    expect(stale.body?.code).toBe('version_conflict')

    // --- The dialog on the register row ---
    await page.setViewportSize({ width: 1440, height: 900 })
    await signInThroughForm(page, OPERATOR_EMAIL, password)
    await page.goto(`/backend/operator/pilots/${row.id}`)
    await expect(page.getByTestId('pilot-detail')).toBeVisible()
    await expect(page.getByTestId('pilot-staging-pilot')).toHaveCount(0)
    await page.getByTestId('pilot-action-staging-pilot').click()
    const dialog = page.getByTestId('staging-pilot-dialog')
    await expect(dialog).toBeVisible()
    const reason = dialog.locator('#staging-pilot-reason')
    await expect(reason).toBeFocused()
    await expect(reason).toHaveAttribute('aria-required', 'true')
    await page.getByTestId('staging-pilot-submit').click()
    await expect(page.getByTestId('staging-pilot-reason-error')).toContainText(
      uiText('pilot_register.dialog.reasonRequired'),
    )
    await expect(page.getByTestId('staging-pilot-problems')).toBeVisible()
    await expect(reason).toHaveAttribute('aria-invalid', 'true')
    await reason.fill('pilot on staging since November, agreed by phone')
    await expect(reason).not.toHaveAttribute('aria-invalid', 'true')
    await reason.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('pilot-staging-pilot')).toBeVisible()
    await expect(page.getByTestId('pilot-history-reason').first()).toContainText('agreed by phone')

    const marked = (await pilotOf(request, operator, club.slug)) as Detail
    expect(marked).toMatchObject({
      stagingPilot: true,
      stagingPilotSince: today,
      counted: false,
      status: 'pilot',
      startDate: row.startDate,
      endDate: row.endDate,
    })
    const entry = (await historyOf(request, operator, row.id)).find((item) => item.action === 'staging_pilot')
    expect(entry?.reason).toBe('pilot on staging since November, agreed by phone')
    expect(entry?.changes).toEqual([{ field: 'stagingPilot', before: false, after: true }])

    // --- The daily job: usage rows, nothing else ---
    const stampsBefore = await reminderStamps(row.id)
    const run = runPilotDaily(club) as ReturnType<typeof runPilotDaily> & { usage: { done: boolean } }
    expect(run.reminder.done).toBe(false)
    expect(run.advance.done).toBe(false)
    expect(run.usage.done).toBe(true)
    const after = (await pilotOf(request, operator, club.slug)) as Detail
    expect(after).toMatchObject({
      counted: false,
      status: 'pilot',
      startDate: row.startDate,
      endDate: row.endDate,
      lengthMonths: row.lengthMonths,
      stagingPilot: true,
      updatedAt: marked.updatedAt,
    })
    expect(await reminderStamps(row.id)).toEqual(stampsBefore)
    expect(await reminderDeliveries(row.id)).toEqual([])
    expect(Object.keys(await usageOfDay(row.id, calendarDate(-1))).length).toBeGreaterThan(0)
    const watched = await usageList(request, operator, `?q=${encodeURIComponent(club.slug)}`)
    expect(watched.items).toEqual([expect.objectContaining({ pilotId: row.id, group: 'staging_pilot' })])

    // --- Removing the mark ---
    const unmarked = await stagingPilot(request, operator, after, false, 'moved to production')
    expect(unmarked.status, JSON.stringify(unmarked.body)).toBe(200)
    expect(unmarked.body).toMatchObject({ stagingPilot: false, stagingPilotSince: null, counted: false })
    expect((await usageList(request, operator, `?q=${encodeURIComponent(club.slug)}`)).items).toEqual([])
    const notCounted = await usageList(request, operator, `?counted=not_counted&q=${encodeURIComponent(club.slug)}`)
    expect(notCounted.items.map((item) => item.pilotId)).toEqual([row.id])
  } finally {
    for (const club of clubs) await removeCliClub(request, club)
  }
})
