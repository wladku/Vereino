import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { call, createClub, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { awaitEmails, emailsTo } from '../_fixtures/communication'
import { signedInStaff } from '../_fixtures/groups'
import {
  addEntry,
  confirmedEntry,
  decideEntry,
  entryTitled,
  listEntries,
  notificationsMentioning,
  notificationsOfType,
  openEventWithSignup,
  runOpenEventsJob,
  saveOpenEvent,
  teamEntry,
  withdrawEntry,
} from '../_fixtures/open-events'

// TEST-OE04 (open tournaments spec phase 2, E37-S03 #1112; REQ-OE07, REQ-OE08, REQ-OE09, AC-OE04): organisers decide on
// the phone. Rafał coordinates the event's section; the coach Piotr is named an organiser of the event; the coach Ola is
// not; the treasurer Beata, neither a coach nor a coordinator, cannot be named (422 `organiser_invalid`, #1218). A
// category of 2 places takes confirmed team entries: accepting one, then two concurrent accepts of the last place (one
// wins, the other 409 `category_full`); a confirmed entry to the full category goes to the waiting list as number 1,
// the next as number 2; accepting beyond the places needs `overLimit`; a rejection carries its reason to the entrant; a
// withdrawn accepted entry frees a place and the organisers are told once (the daily job does not repeat it that day);
// no stored notice names a person or a team; an entry added by hand is accepted at once without an e-mail. Piotr decides
// as a named organiser; Ola gets 404 like an unknown entry and an empty Today summary. In the browser at 375 px, en and
// pl, light and dark, axe clean without sideways scroll: Rafał's list shows the tabs with the waiting number, and he
// rejects an entry from its detail page.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-OE04 organisers accept, wait-list, reject and add entries on the phone', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-oe04')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const section = await createStructure(request, admin, 'sections', { name: `Piłka OE04 ${tag}` })
    const rafal = await signedInStaff(request, club, {
      firstName: 'Rafał',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId: section,
    })
    const piotr = await signedInStaff(request, club, { firstName: 'Piotr', lastName: 'Trener', role: 'coach' })
    const ola = await signedInStaff(request, club, { firstName: 'Ola', lastName: 'Trenerka', role: 'coach' })
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'oe04',
      sectionId: section,
      token: rafal.token,
      categories: [
        { name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, places: 2, feeStandard: 15000 },
      ],
    })
    const category = event.categories[0].id
    const organisers = (organizerPersonIds: string[]) => ({
      signupEnabled: true,
      signupClosesAt: event.signupClosesAt,
      contactName: 'Tomasz Organizator',
      partnerClubs: event.partnerClubs,
      organizerPersonIds,
      categories: [
        {
          id: category,
          name: 'Rocznik 2016',
          kind: 'team',
          birthYearFrom: 2016,
          birthYearTo: 2016,
          places: 2,
          feeStandard: 15000,
        },
      ],
      updatedAt: event.updatedAt,
    })
    // A staff person who is neither a coach nor a coordinator (the treasurer Beata) cannot be named an organiser
    // (`organiser_invalid`, #1218); the refused save changes nothing, so its version stays current.
    const beata = await signedInStaff(request, club, { firstName: 'Beata', lastName: 'Skarbnik', role: 'treasurer' })
    const treasurer = await saveOpenEvent(
      request,
      rafal.token,
      event.clubEventId,
      organisers([piotr.personId, beata.personId]),
    )
    expect(treasurer.status, JSON.stringify(treasurer.body)).toBe(422)
    expect(treasurer.body?.code).toBe('organiser_invalid')
    // Rafał names Piotr an organiser (BR-OE5, DD-OE12).
    const named = await saveOpenEvent(request, rafal.token, event.clubEventId, organisers([piotr.personId]))
    expect(named.status, JSON.stringify(named.body)).toBe(200)
    expect(named.body).toMatchObject({ openEvent: { organizerPersonIds: [piotr.personId] } })

    const teams = ['Alfa', 'Beta', 'Gamma', 'Delta'].map((name) => `${name} ${tag}`)
    const emails = new Map<string, string>()
    for (const team of teams) {
      const email = `${team.split(' ')[0].toLowerCase()}-${tag}@example.test`
      emails.set(team, email)
      const { confirmed } = await confirmedEntry(
        event.clubSlug,
        event.eventSlug,
        teamEntry(category, email, { teamName: team }),
      )
      expect(confirmed.body).toMatchObject({ state: 'new' })
    }
    const entry = async (title: string) => {
      const found = await entryTitled(request, rafal.token, event.clubEventId, title)
      expect(found, title).toBeTruthy()
      return found as NonNullable<typeof found>
    }

    // Accept Alfa; then Beta and Gamma race for the last place.
    const alfa = await entry(teams[0])
    const accepted = await decideEntry(request, rafal.token, alfa.id, 'accept', { updatedAt: alfa.updatedAt })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    expect(await awaitEmails(emails.get(teams[0]) as string, 'Entry accepted')).toHaveLength(1)
    const [beta, gamma] = [await entry(teams[1]), await entry(teams[2])]
    const race = await Promise.all([
      decideEntry(request, rafal.token, beta.id, 'accept', { updatedAt: beta.updatedAt }),
      decideEntry(request, admin, gamma.id, 'accept', { updatedAt: gamma.updatedAt }),
    ])
    expect(race.map((answer) => answer.status).sort()).toEqual([200, 409])
    expect(race.find((answer) => answer.status === 409)?.body?.code).toBe('category_full')

    // The category is full: the next confirmed entry waits as number 1, the one after as number 2.
    const epsilon = `Epsilon ${tag}`
    const { confirmed: waiting } = await confirmedEntry(
      event.clubSlug,
      event.eventSlug,
      teamEntry(category, `epsilon-${tag}@example.test`, { teamName: epsilon }),
    )
    expect(waiting.body).toMatchObject({ state: 'waiting', waitingNumber: 1 })
    const zeta = `Zeta ${tag}`
    const zetaMail = `zeta-${tag}@example.test`
    const { confirmed: waitingTwo } = await confirmedEntry(
      event.clubSlug,
      event.eventSlug,
      teamEntry(category, zetaMail, { teamName: zeta }),
    )
    expect(waitingTwo.body).toMatchObject({ state: 'waiting', waitingNumber: 2 })
    const places = await listEntries(request, rafal.token, { clubEventId: event.clubEventId, tab: 'waiting' })
    expect(places.body?.items.map((item) => [item.title, item.waitingNumber])).toEqual([
      [epsilon, 1],
      [zeta, 2],
    ])
    expect(places.body?.categories[0]).toMatchObject({ places: 2, taken: 2, waiting: 2 })

    // B-OE1 pages (#1133): without a search term the page is cut in SQL, with one in memory; both count the same.
    const pageTwo = await listEntries(request, rafal.token, { pageSize: '2', page: '2' })
    expect(pageTwo.status, JSON.stringify(pageTwo.body)).toBe(200)
    expect(pageTwo.body).toMatchObject({ total: 6, page: 2, pageSize: 2, totalPages: 3 })
    expect(pageTwo.body?.items.map((item) => item.title)).toEqual([teams[2], teams[3]])
    const searched = await listEntries(request, rafal.token, { q: tag, pageSize: '2', page: '3' })
    expect(searched.body).toMatchObject({ total: 6, page: 3, totalPages: 3 })
    expect(searched.body?.items.map((item) => item.title)).toEqual([epsilon, zeta])

    // Beyond the places only with `overLimit`; Piotr decides as a named organiser.
    const delta = await entry(teams[3])
    const refused = await decideEntry(request, piotr.token, delta.id, 'accept', { updatedAt: delta.updatedAt })
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body?.code).toBe('category_full')
    const beyond = await decideEntry(request, piotr.token, delta.id, 'accept', {
      updatedAt: delta.updatedAt,
      overLimit: true,
    })
    expect(beyond.status, JSON.stringify(beyond.body)).toBe(200)

    // Ola organises nothing: 404 like an unknown entry, an empty summary.
    const foreign = await call(request, 'GET', `/api/open_events/entries/${delta.id}`, ola.token)
    expect(foreign.status).toBe(404)
    const summary = await call<{ newEntries: number; waiting: number }>(
      request,
      'GET',
      '/api/open_events/summary',
      ola.token,
    )
    expect(summary.body).toMatchObject({ newEntries: 0, waiting: 0 })
    const rafalSummary = await call<{ newEntries: number; waiting: number }>(
      request,
      'GET',
      '/api/open_events/summary',
      rafal.token,
    )
    expect(rafalSummary.body).toMatchObject({ newEntries: 1, waiting: 2 })

    // Reject Zeta with a reason: the entrant reads it.
    const zetaRow = await entry(zeta)
    const rejected = await decideEntry(request, rafal.token, zetaRow.id, 'reject', {
      reason: 'Tylko rocznik 2016',
      updatedAt: zetaRow.updatedAt,
    })
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200)
    const rejectMail = await awaitEmails(zetaMail, 'Your entry')
    expect(rejectMail[0].text).toContain('Tylko rocznik 2016')

    // A withdrawn accepted entry frees a place: the organisers are told once.
    const freedBefore = await notificationsOfType(club, 'open_events.place_freed')
    expect(freedBefore).toBe(0)
    const withdraw = await decideEntry(request, rafal.token, delta.id, 'withdraw', {
      updatedAt: beyond.body?.updatedAt,
    })
    expect(withdraw.status, JSON.stringify(withdraw.body)).toBe(200)
    expect(await notificationsOfType(club, 'open_events.place_freed')).toBe(0)
    const alfaStatus = await awaitEmails(emails.get(teams[0]) as string, 'Entry received')
    const alfaToken = decodeURIComponent(
      new URL(alfaStatus[0].links.find((href) => href.includes('/entries/status/')) as string).pathname
        .split('/')
        .pop() ?? '',
    )
    expect((await withdrawEntry(event.clubSlug, alfaToken)).status).toBe(200)
    await expect
      .poll(() => notificationsOfType(club, 'open_events.place_freed'), { timeout: 30_000 })
      .toBeGreaterThan(0)
    const freed = await notificationsOfType(club, 'open_events.place_freed')
    runOpenEventsJob(club, 'daily')
    expect(await notificationsOfType(club, 'open_events.place_freed')).toBe(freed)
    // No stored notice names a person or a team.
    for (const text of ['Marek', 'Trener', tag]) expect(await notificationsMentioning(club, text), text).toBe(0)

    // Added by hand: accepted at once, no e-mail.
    const byPhone = `byphone-${tag}@example.test`
    const added = await addEntry(request, rafal.token, {
      clubEventId: event.clubEventId,
      agreedByPhone: true,
      entry: {
        kind: 'team',
        categoryId: category,
        teamName: `Telefon ${tag}`,
        clubName: 'KS Telefon',
        contactFirstName: 'Jan',
        contactLastName: 'Dzwoniący',
        email: byPhone,
        phone: '604 567 890',
        playersCount: 8,
        feeTierClaim: 'standard',
      },
    })
    expect(added.status, JSON.stringify(added.body)).toBe(201)
    expect(added.body?.state).toBe('accepted')
    expect(emailsTo(byPhone, '')).toHaveLength(0)
    expect((await call(request, 'GET', `/api/open_events/entries/${String(added.body?.id)}`, ola.token)).status).toBe(
      404,
    )

    // The browser: Rafał's list and a rejection from the detail page, 375 px, en and pl.
    // `signInBrowser` ends Rafał's API tokens (lesson `sign-in-browser-ends-the-api-token`): read first.
    const epsilonRow = await entry(epsilon)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, rafal.userId, rafal.email)
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/club/open-events/${event.clubEventId}/entries?tab=waiting`)
      const ready = async (): Promise<void> => {
        await expect(page.getByTestId('open-entries-list')).toBeVisible()
      }
      await ready()
      await expect(page.getByTestId('open-entries-row').first()).toHaveAttribute('data-waiting-number', '1')
      await expectNoPageOverflow(page, 375)
      Object.assign(violations, await scanInColorSchemes(page, testInfo, `M-OE3 list (${locale})`, ready))
    }
    await page.goto(`/club/open-events/entries/${epsilonRow.id}`)
    await expect(page.getByTestId('open-entry-detail')).toHaveAttribute('data-state', 'waiting')
    await expectNoPageOverflow(page, 375)
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, 'M-OE3 detail', async () => {
        await expect(page.getByTestId('open-entry-detail')).toBeVisible()
      }),
    )
    await page.getByTestId('open-entry-reject').click()
    await page.getByTestId('open-entry-reject-reason').fill('Brak miejsc')
    await page.getByTestId('open-entry-reject-confirm').click()
    await expect(page.getByTestId('open-entry-detail')).toHaveAttribute('data-state', 'rejected')
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
