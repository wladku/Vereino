import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { readClubEvent, updateClubEvent, updatePart } from '../_fixtures/club-events'
import { awaitEmails, emailsTo } from '../_fixtures/communication'
import { publicCall } from '../_fixtures/declaration-links'
import {
  NEW_LINK_SUBJECT,
  RECEIVED_SUBJECT,
  boardApi,
  confirmEntry,
  confirmToken,
  confirmedEntry,
  entryRows,
  entryStatus,
  formApi,
  listEntries,
  openEventWithSignup,
  publicEntriesApi,
  saveOpenEvent,
  statusToken,
  submitEntry,
  teamEntry,
  withdrawEntry,
} from '../_fixtures/open-events'
import { publish } from '../_fixtures/publication'

// TEST-OE03 (open tournaments spec phase 2, E37-S03 #1112; REQ-OE05, REQ-OE06, REQ-OE10, AC-OE03): nothing reaches the
// organiser before the one-hour, one-time confirmation, and the status link shows the state and withdraws. Opening the
// confirmation page (GET) spends nothing; "send again" issues a new link and the old one stops working; a confirmation
// through another club's slug answers 410 like an unknown token; the confirmation puts the entry in New and e-mails the
// status link; a second confirmation answers 410 used; a confirmation after the deadline answers 410
// `signup_closed_confirm` and deletes the entry, and the form then answers 404 `signup_closed`. The status link shows the
// state; "send me a new link" answers a uniform 202 and replaces the old link; the entrant withdraws (Closed, with an
// e-mail). A club event made non-public closes sign-up; moving its last part moves the cached event end. In the browser
// at 375 px, en and pl, light and dark, axe clean without sideways scroll: P-OE3 spends nothing until "Confirm my
// entry", P-OE4 shows the state and withdraws after a confirmation step.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-OE03 confirmation, status link, withdrawal and closing sign-up', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'test-oe03')
  const other = await createClub(request, 'test-oe03-other')
  try {
    const admin = club.adminToken
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'oe03',
      categories: [{ name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, feeStandard: 15000 }],
    })
    const category = event.categories[0].id
    const tag = uniqueSuffix()
    const otherSlug = `oe03-other-${tag}`
    await publish(request, other.adminToken, otherSlug, ['contact'])

    // Sent, not yet confirmed: nothing in the organiser's list; the page's GET spends nothing.
    const coach = `coach-${tag}@example.test`
    const team = teamEntry(category, coach, { teamName: `Orlik ${tag}` })
    expect((await submitEntry(event.clubSlug, event.eventSlug, team)).status).toBe(202)
    const first = await confirmToken(coach)
    const opened = await request.get(`/p/${event.clubSlug}/entries/confirm/${first}`)
    expect(opened.status()).toBe(200)
    expect((await entryRows(club)).map((row) => row.state)).toEqual(['unconfirmed'])
    expect((await listEntries(request, admin, { clubEventId: event.clubEventId })).body?.total).toBe(0)

    // "Send again": a new link; the old one stops working.
    const resent = await publicCall('POST', publicEntriesApi(event.clubSlug, 'resend-confirmation'), { email: coach })
    expect(resent.status, resent.text).toBe(202)
    const second = await confirmToken(coach, 2)
    expect(second).not.toBe(first)
    expect((await confirmEntry(event.clubSlug, first)).status).toBe(410)
    // Another club's slug answers like an unknown token.
    const foreign = await confirmEntry(otherSlug, second)
    expect(foreign.status, foreign.text).toBe(410)
    expect(foreign.body?.code).toBe('token_link_expired')

    const confirmed = await confirmEntry(event.clubSlug, second)
    expect(confirmed.status, confirmed.text).toBe(200)
    expect(confirmed.body).toMatchObject({ state: 'new', waitingNumber: null })
    const again = await confirmEntry(event.clubSlug, second)
    expect(again.status, again.text).toBe(410)
    expect(again.body?.code).toBe('token_link_used')
    const list = await listEntries(request, admin, { clubEventId: event.clubEventId, tab: 'new' })
    expect(list.body?.items.map((item) => item.title)).toEqual([`Orlik ${tag}`])

    // The status link: the state; a new link replaces the old one (uniform 202 for an unknown address too).
    const status = await statusToken(coach)
    const shown = await entryStatus(event.clubSlug, status)
    expect(shown.status, shown.text).toBe(200)
    expect(shown.body).toMatchObject({ state: 'new', categoryName: 'Rocznik 2016', canWithdraw: true })
    expect(shown.text).not.toContain(coach)
    const unknown = await publicCall('POST', publicEntriesApi(event.clubSlug, 'resend-link'), {
      email: `nobody-${tag}@example.test`,
    })
    expect(unknown.status).toBe(202)
    expect(unknown.body).toEqual({ status: 'accepted' })
    const before = emailsTo(coach, NEW_LINK_SUBJECT).length
    expect((await publicCall('POST', publicEntriesApi(event.clubSlug, 'resend-link'), { email: coach })).status).toBe(
      202,
    )
    const fresh = await statusToken(coach, NEW_LINK_SUBJECT, before + 1)
    expect((await entryStatus(event.clubSlug, status)).status).toBe(410)
    expect((await entryStatus(event.clubSlug, fresh)).status).toBe(200)
    expect((await entryStatus(otherSlug, fresh)).status).toBe(410)

    // The entrant withdraws: Closed, with an e-mail.
    const withdrawn = await withdrawEntry(event.clubSlug, fresh)
    expect(withdrawn.status, withdrawn.text).toBe(200)
    expect((await entryStatus(event.clubSlug, fresh)).body).toMatchObject({ state: 'withdrawn', canWithdraw: false })
    expect((await withdrawEntry(event.clubSlug, fresh)).body?.code).toBe('entry_state_conflict')
    expect(await awaitEmails(coach, 'Entry withdrawn')).toHaveLength(1)
    const closed = await listEntries(request, admin, { clubEventId: event.clubEventId, tab: 'closed' })
    expect(closed.body?.items.map((item) => item.state)).toEqual(['withdrawn'])

    // The browser at 375 px: P-OE3 and P-OE4 in en and pl.
    await page.setViewportSize({ width: 375, height: 812 })
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      const address = `page-${locale}-${tag}@example.test`
      expect(
        (await submitEntry(event.clubSlug, event.eventSlug, teamEntry(category, address, { locale }))).status,
      ).toBe(202)
      const token = await confirmToken(address)
      await page.goto(`/p/${event.clubSlug}/entries/confirm/${token}`)
      const idle = async (): Promise<void> => {
        await expect(page.getByTestId('open-event-confirm-button')).toBeEnabled()
      }
      await idle()
      await expectNoPageOverflow(page, 375)
      Object.assign(violations, await scanInColorSchemes(page, testInfo, `P-OE3 (${locale})`, idle))
      expect((await entryRows(club)).filter((row) => row.state === 'unconfirmed')).toHaveLength(1)
      await page.getByTestId('open-event-confirm-button').click()
      await expect(page.getByTestId('open-event-confirm-done')).toHaveAttribute('data-state', 'new')

      const link = await statusToken(
        address,
        locale === 'pl' ? 'Zgłoszenie przyjęte do rozpatrzenia' : RECEIVED_SUBJECT,
      )
      await page.goto(`/p/${event.clubSlug}/entries/status/${link}`)
      const ready = async (): Promise<void> => {
        await expect(page.getByTestId('open-event-status')).toHaveAttribute('data-state', 'new')
      }
      await ready()
      await expectNoPageOverflow(page, 375)
      Object.assign(violations, await scanInColorSchemes(page, testInfo, `P-OE4 (${locale})`, ready))
      await page.getByTestId('open-event-status-withdraw').click()
      await page.getByTestId('open-event-status-withdraw-confirm').click()
      await expect(page.getByTestId('open-event-status')).toHaveAttribute('data-state', 'withdrawn')
      await expectNoPageOverflow(page, 375)
    }
    expect(violations).toEqual({})

    // A confirmation after the deadline deletes the entry (410), and the form closes.
    const late = `late-${tag}@example.test`
    expect((await submitEntry(event.clubSlug, event.eventSlug, teamEntry(category, late))).status).toBe(202)
    const lateToken = await confirmToken(late)
    const lateCount = (await entryRows(club)).length
    const current = await saveOpenEvent(request, admin, event.clubEventId, {
      signupEnabled: true,
      signupClosesAt: new Date(Date.now() - 60_000).toISOString(),
      contactName: 'Tomasz Organizator',
      partnerClubs: event.partnerClubs,
      categories: [
        {
          id: category,
          name: 'Rocznik 2016',
          kind: 'team',
          birthYearFrom: 2016,
          birthYearTo: 2016,
          feeStandard: 15000,
        },
      ],
      updatedAt: event.updatedAt,
    })
    expect(current.status, JSON.stringify(current.body)).toBe(200)
    const tooLate = await confirmEntry(event.clubSlug, lateToken)
    expect(tooLate.status, tooLate.text).toBe(410)
    expect(tooLate.body?.code).toBe('signup_closed_confirm')
    expect((await entryRows(club)).length).toBe(lateCount - 1)
    const closedForm = await publicCall('GET', formApi(event.clubSlug, event.eventSlug))
    expect(closedForm.status).toBe(404)
    expect(closedForm.body?.code).toBe('signup_closed')
    expect((await publicCall('GET', boardApi(event.clubSlug, event.eventSlug))).body?.signupState).toBe('closed')

    // Reopened; a confirmed entry keeps a status link through the changes below.
    const reopened = await saveOpenEvent(request, admin, event.clubEventId, {
      signupEnabled: true,
      signupClosesAt: zoneInstant(addDays(event.day, -1), '20:00'),
      contactName: 'Tomasz Organizator',
      partnerClubs: event.partnerClubs,
      categories: [
        {
          id: category,
          name: 'Rocznik 2016',
          kind: 'team',
          birthYearFrom: 2016,
          birthYearTo: 2016,
          feeStandard: 15000,
        },
      ],
      updatedAt: current.body?.openEvent?.updatedAt,
    })
    expect(reopened.status, JSON.stringify(reopened.body)).toBe(200)
    await confirmedEntry(event.clubSlug, event.eventSlug, teamEntry(category, `kept-${tag}@example.test`))

    // Moving the last part moves the cached event end (the `activities.club_event.updated` subscriber).
    const record = await readClubEvent(request, admin, event.clubEventId)
    const part = record.body?.parts[0]
    expect(part, JSON.stringify(record.body)).toBeTruthy()
    const moved = await updatePart(
      request,
      admin,
      event.clubEventId,
      String(part?.id),
      { startsAt: zoneInstant(event.day, '12:00'), endsAt: zoneInstant(event.day, '18:00') },
      part?.updatedAt,
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    await expect
      .poll(
        () =>
          withClient(async (client) => {
            const { rows } = await client.query<{ ends: Date | null }>(
              `select event_ends_at as ends from open_events_events where organization_id = $1 and club_event_id = $2`,
              [club.tenant.organizationId, event.clubEventId],
            )
            return rows[0]?.ends?.toISOString() ?? null
          }),
        { timeout: 60_000 },
      )
      .toBe(new Date(zoneInstant(event.day, '18:00')).toISOString())

    // A club event made non-public closes sign-up.
    const latest = await readClubEvent(request, admin, event.clubEventId)
    const hidden = await updateClubEvent(
      request,
      admin,
      { id: event.clubEventId, isPublic: false },
      latest.body?.updatedAt,
    )
    expect(hidden.status, JSON.stringify(hidden.body)).toBe(200)
    expect((await publicCall('GET', formApi(event.clubSlug, event.eventSlug))).status).toBe(404)
    expect(
      (await submitEntry(event.clubSlug, event.eventSlug, teamEntry(category, `hidden-${tag}@example.test`))).status,
    ).toBe(404)
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
