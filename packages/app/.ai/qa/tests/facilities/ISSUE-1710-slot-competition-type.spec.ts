import { expect, test, type Locator, type Page } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { calendarDate, createClub } from '../_fixtures/club'
import { create as createStructure, switchBrowserUser } from '../_fixtures/club-structure'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { uiText } from '../_fixtures/ui-text'
import { signInBrowserContext } from '../_fixtures/auth'

// Issue #1710 (any-discipline spec DD-AD06, REQ-AD07; follow-up of #1672): the "For a group" kind of the facility slot
// dialog offers the event types of the chosen group's discipline. A coach of a football team and of a swimming class
// group taps a free hour: the team is preselected and offered a tournament and other (no competition); the swimming
// group is offered a competition and other (no tournament) and its type falls back to the competition; a type still
// offered is kept across a group change. The coach saves a competition for the swimming group, posted as
// `type: 'competition'` and accepted.
test.describe.configure({ timeout: 240_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

async function choose(page: Page, trigger: Locator, name: string | RegExp): Promise<void> {
  await trigger.click()
  await page.getByRole('option', { name }).click()
}

test('ISSUE-1710 the slot dialog offers a competition by the group discipline', async ({ page, request }) => {
  const club = await createClub(request, 'issue-1710-slot')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const pool = await createStructure(request, admin, 'sections', { name: 'Pływanie', discipline: 'swimming' })
    const poolPlace = await createStructure(request, admin, 'places', { name: 'Pływalnia 1710', kind: 'pool' })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
    const swimmers = await createGroup(request, admin, { sectionId: pool, name: 'Delfinki', kind: 'class_group' })
    const coach = await signedInStaff(request, club, { firstName: 'Olga', lastName: 'Trenerka', role: 'coach' })
    for (const groupId of [zaki, swimmers]) {
      await addMembership(request, admin, {
        groupId,
        personId: coach.personId,
        role: 'coach',
        validFrom: addDays(today, -30),
      })
    }

    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    await switchBrowserUser(page, request, club, coach.userId, coach.email)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    const day = addDays(today, 7)
    await page.goto(`/backend/facilities/calendar?place=${poolPlace}&range=day&date=${day}`)
    await page.getByTestId('facilities-axis-hour-10:00').click()
    const dialog = page.getByTestId('facilities-slot-dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('facilities-slot-kind')).toContainText(
      uiText('facilities.slot.kind.group', { exact: true }),
    )
    const types = dialog.getByTestId('facilities-slot-type')
    const radio = (key: string) => types.getByRole('radio', { name: uiText(key, { exact: true }) })
    const tournament = radio('facilities.places.book.type.tournament')
    const competition = radio('facilities.places.book.type.competition')
    const other = radio('facilities.places.book.type.other')
    const group = dialog.getByTestId('facilities-slot-group')

    // The football team is preselected: a tournament and other, no competition.
    await expect(group).toContainText('Żaki')
    await expect(tournament).toBeChecked()
    await expect(other).toBeVisible()
    await expect(competition).toHaveCount(0)

    // The swimming group: a competition and other, no tournament; the type falls back to the competition.
    await choose(page, group, /Delfinki/)
    await expect(competition).toBeChecked()
    await expect(other).toBeVisible()
    await expect(tournament).toHaveCount(0)

    // Back to the team: the tournament again; "other", offered to both, is kept across a group change.
    await choose(page, group, /Żaki/)
    await expect(tournament).toBeChecked()
    await expect(competition).toHaveCount(0)
    await other.click()
    await choose(page, group, /Delfinki/)
    await expect(other).toBeChecked()

    // The coach saves a competition for the swimming group.
    await competition.click()
    await expect(competition).toBeChecked()
    await dialog.getByTestId('facilities-slot-name').fill('Mityng Delfinków')
    const posted = page.waitForRequest(
      (entry) => entry.method() === 'POST' && new URL(entry.url()).pathname === '/api/activities/events',
    )
    await dialog.getByTestId('facilities-slot-submit').click()
    const sent = await posted
    expect(sent.postDataJSON()).toMatchObject({ groupId: swimmers, type: 'competition', placeId: poolPlace })
    expect((await sent.response())?.status()).toBe(201)
    await expect(dialog).toBeHidden()
    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
