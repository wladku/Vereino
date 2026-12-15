import { expect, test } from '@playwright/test'
import { addDays, createActivity, createEvent, scheduleFor, zoneInstant } from '../_fixtures/activities'
import { oneOff, sessionsOf } from '../_fixtures/attendance'
import { birthDateTurning, calendarDate, createClub, createPerson, uniqueSuffix } from '../_fixtures/club'
import { awaitEmails } from '../_fixtures/communication'
import { linkApi, passDeadline, publicCall, requestLink, tokenFromEmail } from '../_fixtures/declaration-links'
import { addMembership } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { uniqueAddress } from '../_fixtures/messaging'
import { createGuardianship } from '../_fixtures/people'
import { publish } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// Issue #1570 (UX concept M-14; groups and activities parity spec REQ-A07, D-031 §5; club spec REQ-017): the personal
// declaration link names the session's place (the club place, or the typed venue of an away session) and, for a
// `confirm` session with a deadline, "Confirm by …". After the deadline the page says "Deadline passed …" and disables
// every control; a page read before the deadline whose declaration answers 409 `declaration_deadline_passed`
// refreshes into that state. An `absence_only` session and one without a deadline show no deadline line. 375 px.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const DAY_MS = 24 * 3_600_000
const VENUE = { name: 'Stadion Wisły Brzezie', address: 'ul. Sportowa 1, Zielony Las' }

test('ISSUE-1570 declaration link: place and confirm-by deadline, controls off after it, stale page refreshes on 409', async ({
  request,
  page,
}) => {
  const club = await createClub(request, 'issue-1570')
  try {
    const admin = club.adminToken
    expect((await updateClubSettings(request, admin, { defaultLocale: 'en' })).status).toBe(200)
    const slug = `i1570-${uniqueSuffix()}`.toLowerCase()
    await publish(request, admin, slug, [])
    const { pitch, zaki, coordinator } = await scheduleFor(request, club)
    const since = addDays(calendarDate(), -30)

    const guardianEmail = uniqueAddress('ewa-1570')
    const guardian = await createPerson(request, admin, {
      firstName: 'Ewa',
      lastName: 'Miejscowa',
      birthDate: birthDateTurning(39),
      email: guardianEmail,
    })
    const child = await createPerson(request, admin, {
      firstName: 'Zosia',
      lastName: 'Miejscowa',
      birthDate: birthDateTurning(9),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: guardian,
      wardPersonId: child,
      isPrimaryPayer: true,
      consents: { regulations: true },
      validFrom: since,
    })
    await addMembership(request, admin, { groupId: zaki, personId: child, role: 'participant', validFrom: since })

    // A match (`confirm`) at the club pitch in three days, confirm by the day before.
    const matchDate = addDays(calendarDate(), 3)
    const match = await createActivity(request, coordinator, {
      groupId: zaki,
      name: 'Mecz 1570',
      type: 'match',
      placeId: pitch,
      startsOn: matchDate,
      startTime: '10:00',
      endTime: '11:30',
      confirmByMinutesBefore: 1440,
    })
    const [matchSession] = await sessionsOf(request, club, match.id)
    const matchConfirmBy = new Date(new Date(zoneInstant(matchDate, '10:00')).getTime() - DAY_MS).toISOString()
    // A training (`absence_only`) at the pitch: no deadline line.
    const training = await oneOff(request, club, coordinator, {
      groupId: zaki,
      placeId: pitch,
      name: 'Trening 1570',
      type: 'training',
      weekday: 'TU',
      fromDaysAhead: 2,
      start: '17:00',
      end: '18:00',
    })
    // An away sparring (`confirm`) at a typed venue without a deadline.
    const saturday = addDays(calendarDate(), 5)
    const sparring = await createEvent(request, coordinator, {
      groupId: zaki,
      type: 'sparring',
      name: 'Sparing 1570',
      venue: VENUE,
      startsAt: zoneInstant(saturday, '09:00'),
      endsAt: zoneInstant(saturday, '10:30'),
    })
    expect(sparring.status, JSON.stringify(sparring.body)).toBe(201)
    const sparringId = String(sparring.body?.occurrenceId)

    const tokenFor = async (occurrenceId: string, subject: string) => {
      expect((await requestLink(guardianEmail, slug, occurrenceId)).status).toBe(202)
      return tokenFromEmail((await awaitEmails(guardianEmail, subject))[0])
    }
    const matchToken = await tokenFor(matchSession.id, 'Mecz 1570')
    const trainingToken = await tokenFor(training.session.id, 'Trening 1570')
    const sparringToken = await tokenFor(sparringId, 'Sparing 1570')

    // The API: two additive fields.
    const read = async (token: string) => {
      const result = await publicCall('GET', linkApi(token))
      expect(result.status, result.text).toBe(200)
      return result.body?.session as Record<string, unknown>
    }
    expect(await read(matchToken)).toMatchObject({ kind: 'confirm', place: 'Boisko A', confirmBy: matchConfirmBy })
    expect(await read(trainingToken)).toMatchObject({ kind: 'absence_only', place: 'Boisko A', confirmBy: null })
    expect(await read(sparringToken)).toMatchObject({ kind: 'confirm', place: VENUE.name, confirmBy: null })

    const guest = await page
      .context()
      .browser()
      ?.newContext({ viewport: { width: 375, height: 812 } })
    if (!guest) throw new Error('[internal] no browser')
    try {
      const linkPage = await guest.newPage()
      const open = async (token: string) => {
        await linkPage.goto(new URL(`/club/d/${token}`, BASE_URL).toString())
        await expect(linkPage.getByTestId('declaration-link-activity')).toBeVisible()
      }
      const card = () => linkPage.locator(`[data-testid="declaration-link-person"][data-person-id="${child}"]`)

      // Before the deadline: the place, "Confirm by …", and the controls work.
      await open(matchToken)
      await expect(linkPage.getByTestId('declaration-link-place')).toHaveText('Boisko A')
      const deadline = linkPage.getByTestId('declaration-link-deadline')
      await expect(deadline).toHaveAttribute('data-passed', 'false')
      await expect(deadline).toHaveText(uiText('activities.deadline.confirmBy'))
      await card().getByTestId('declaration-action-yes').click()
      await expect(card().getByTestId('declaration-link-saved')).toBeVisible()

      // An `absence_only` session and an away session without a deadline: no deadline line; the typed venue shows.
      await open(trainingToken)
      await expect(linkPage.getByTestId('declaration-link-place')).toHaveText('Boisko A')
      await expect(linkPage.getByTestId('declaration-link-deadline')).toHaveCount(0)
      await open(sparringToken)
      await expect(linkPage.getByTestId('declaration-link-place')).toHaveText(VENUE.name)
      await expect(linkPage.getByTestId('declaration-link-deadline')).toHaveCount(0)
      await expect(card().getByTestId('declaration-action-yes')).toBeEnabled()

      // A stale page read before the deadline: its declaration answers 409 and the page refreshes into "Deadline passed".
      await open(matchToken)
      await expect(card().getByTestId('declaration-action-no')).toBeEnabled()
      await passDeadline(matchSession.id)
      const late = await publicCall('GET', linkApi(matchToken))
      expect(new Date(String((late.body?.session as { confirmBy?: string }).confirmBy)).getTime()).toBeLessThan(
        Date.now(),
      )
      const refused = linkPage.waitForResponse(
        (response) =>
          response.url().includes('/api/activities/declaration-links/') && response.request().method() === 'POST',
      )
      await card().getByTestId('declaration-action-no').click()
      const response = await refused
      expect(response.status()).toBe(409)
      expect(await response.json()).toMatchObject({ code: 'declaration_deadline_passed' })
      await expect(deadline).toHaveAttribute('data-passed', 'true')
      await expect(deadline).toHaveText(uiText('activities.deadline.passed'))
      await expect(card().getByTestId('declaration-action-yes')).toBeDisabled()
      await expect(card().getByTestId('declaration-action-no')).toBeDisabled()

      // A fresh read after the deadline: the same state at once.
      await open(matchToken)
      await expect(linkPage.getByTestId('declaration-link-place')).toHaveText('Boisko A')
      await expect(deadline).toHaveAttribute('data-passed', 'true')
      await expect(card().getByTestId('declaration-action-yes')).toBeDisabled()
      await expect(card().getByTestId('declaration-action-no')).toBeDisabled()
    } finally {
      await guest.close()
    }
  } finally {
    await club.cleanup()
  }
})
