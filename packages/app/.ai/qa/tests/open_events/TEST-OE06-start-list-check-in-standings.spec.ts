import { expect, test, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, call, createClub, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { publicCall } from '../_fixtures/declaration-links'
import { signedInStaff } from '../_fixtures/groups'
import {
  boardApi,
  childEntry,
  confirmedEntry,
  decideEntry,
  entryTitled,
  openEventWithSignup,
  teamEntry,
} from '../_fixtures/open-events'
import { uiText } from '../_fixtures/ui-text'

// TEST-OE06 (open tournaments spec phase 4, E37-S05 #1114; REQ-OE12…REQ-OE15, AC-OE06; M-OE4, M-OE5, M-OE6, P-OE1,
// BR-OE9, BR-OE10, DD-OE11): the day and after. A team category with three confirmed teams (two accepted, one left
// new) and an individual category with an accepted child. The start list exports as CSV (`;`, a BOM, one block per
// category, the contacts, the fee and whether it was paid; the new team is not on it) and prints from its print page:
// one category per A4 page (the PDF Chromium makes has one page per category). Check-in is refused ten days before the
// event (409 `check_in_closed`) and for an entry that is not accepted; on the event's day the coordinator checks in on
// the phone at 375 px (en and pl, axe clean, no sideways scroll): "Arrived" with the players, the counter, the unpaid
// fee's one-tap "Paid in cash". The coordinator numbers the teams and publishes the standings; an individual category
// takes none (422) and a stale version is refused (409). The public board and the public event page show the accepted
// team names with their clubs, the child category's count and the standings — never a person's name, a child's name or
// a contact.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type StartListBody = {
  checkIn: { open: boolean; from: string | null; to: string | null }
  categories: {
    id: string
    kind: string
    entries: { id: string; number: number; teamName: string | null; childName: string | null; updatedAt: string }[]
  }[]
}

type StandingsBody = {
  updatedAt: string | null
  published: boolean
  teams: { entryId: string; teamName: string; place: number | null }[]
  code?: string
}

type BoardBody = {
  categories: {
    id: string
    kind: string
    teams: { teamName: string; clubName: string | null }[] | null
    accepted: number | null
    standings: { place: number; teamName: string; clubName: string | null }[] | null
  }[]
}

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

async function setLocaleCookie(page: Page, locale: 'en' | 'pl'): Promise<void> {
  await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
}

test('TEST-OE06 start list, check-in and final standings', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'test-oe06')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const section = await createStructure(request, admin, 'sections', { name: `Piłka OE06 ${tag}` })
    const rafal = await signedInStaff(request, club, {
      firstName: 'Rafał',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId: section,
    })
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'oe06',
      sectionId: section,
      categories: [
        { name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, feeStandard: 15000 },
        { name: 'Trening 2014–2016', kind: 'individual', birthYearFrom: 2014, birthYearTo: 2016, feeStandard: 8000 },
      ],
    })
    const [teams, children] = [event.categories[0].id, event.categories[1].id]
    const mail = (name: string) => `${name}-${tag}@example.test`
    const sparta = `Sparta ${tag}`
    const orlik = `Orlik ${tag}`
    const lechia = `Lechia ${tag}`
    const childLast = `Kowalska${tag}`
    await confirmedEntry(
      event.clubSlug,
      event.eventSlug,
      teamEntry(teams, mail('sparta'), { teamName: sparta, clubName: 'Sparta' }),
    )
    await confirmedEntry(event.clubSlug, event.eventSlug, teamEntry(teams, mail('orlik'), { teamName: orlik }))
    await confirmedEntry(event.clubSlug, event.eventSlug, teamEntry(teams, mail('lechia'), { teamName: lechia }))
    await confirmedEntry(
      event.clubSlug,
      event.eventSlug,
      childEntry(children, mail('child'), { childLastName: childLast }),
    )
    // Accepted in this order: Sparta, Orlik, then the child; Lechia stays new.
    const ids = new Map<string, string>()
    for (const title of [sparta, orlik, `Zosia ${childLast}`]) {
      const row = await entryTitled(request, admin, event.clubEventId, title)
      expect(row, title).toBeTruthy()
      const accepted = await decideEntry(request, admin, String(row?.id), 'accept', { updatedAt: row?.updatedAt })
      expect(accepted.status, `${title} ${JSON.stringify(accepted.body)}`).toBe(200)
      ids.set(title, String(row?.id))
    }
    const lechiaRow = await entryTitled(request, admin, event.clubEventId, lechia)
    const startListUrl = `/api/open_events/events/${event.clubEventId}/start-list`
    const startList = async (): Promise<StartListBody> => {
      const read = await call<StartListBody>(request, 'GET', startListUrl, admin)
      expect(read.status, JSON.stringify(read.body)).toBe(200)
      return read.body as StartListBody
    }
    const entryOf = (list: StartListBody, id: string) =>
      list.categories.flatMap((category) => category.entries).find((entry) => entry.id === id)
    // Orlik's fee arrives by transfer; Sparta's stays due.
    const orlikId = ids.get(orlik) as string
    const transfer = await call(request, 'POST', `/api/open_events/entries/${orlikId}/fee`, admin, {
      data: { method: 'transfer', paidOn: calendarDate(), updatedAt: entryOf(await startList(), orlikId)?.updatedAt },
    })
    expect(transfer.status, JSON.stringify(transfer.body)).toBe(200)

    // --- M-OE5: the start list as JSON and CSV ---
    const list = await startList()
    expect(list.categories.map((category) => category.kind)).toEqual(['team', 'individual'])
    expect(list.categories[0].entries.map((entry) => [entry.number, entry.teamName])).toEqual([
      [1, sparta],
      [2, orlik],
    ])
    expect(list.categories[1].entries.map((entry) => entry.childName)).toEqual([`Zosia ${childLast}`])
    expect(list.checkIn.open).toBe(false)
    const csvCall = await call(request, 'GET', `${startListUrl}?format=csv`, admin)
    expect(csvCall.status).toBe(200)
    expect(csvCall.response.headers()['content-type']).toContain('text/csv')
    expect(csvCall.response.headers()['content-disposition']).toContain('start-list.csv')
    const csv = await csvCall.response.text()
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const lines = csv.slice(1).split('\r\n')
    expect(lines[0]).toBe('Rocznik 2016')
    expect(lines[1].split(';')).toHaveLength(8)
    expect(lines[2]).toMatch(new RegExp(`^1;${sparta};Sparta;10;Marek Trener;'\\+48601234567;150[.,]00;[^;]+$`))
    expect(lines[3]).toMatch(new RegExp(`^2;${orlik};KS Wola;10;Marek Trener;'\\+48601234567;150[.,]00;[^;]+$`))
    expect(lines[2].split(';')[7]).not.toBe(lines[3].split(';')[7])
    expect(lines).toContain('Trening 2014–2016')
    expect(csv).toMatch(new RegExp(`\\r\\n1;Zosia ${childLast};2015;;Anna Kowalska;'\\+48602345678;80[.,]00;`))
    expect(csv).not.toContain(lechia)

    // --- M-OE4: check-in is closed ten days ahead, and only for accepted entries ---
    const spartaId = ids.get(sparta) as string
    const checkIn = (id: string, data: Record<string, unknown>) =>
      call<{ code?: string; checkedInAt?: string | null; checkedInPlayers?: number | null }>(
        request,
        'PUT',
        `/api/open_events/entries/${id}/check-in`,
        admin,
        { data },
      )
    const early = await checkIn(spartaId, { arrived: true, updatedAt: entryOf(list, spartaId)?.updatedAt })
    expect(early.status, JSON.stringify(early.body)).toBe(409)
    expect(early.body?.code).toBe('check_in_closed')
    // The event is today: its cached start and end move to the next hours (as the club event subscriber would).
    await withClient(async (client) => {
      await client.query(
        `update open_events_events set event_starts_at = now() + interval '2 hours', event_ends_at = now() + interval '8 hours'
          where organization_id = $1`,
        [club.tenant.organizationId],
      )
    })
    expect((await startList()).checkIn.open).toBe(true)
    const notAccepted = await checkIn(String(lechiaRow?.id), { arrived: true, updatedAt: lechiaRow?.updatedAt })
    expect(notAccepted.status, JSON.stringify(notAccepted.body)).toBe(409)
    expect(notAccepted.body?.code).toBe('entry_state_conflict')
    const stale = await checkIn(spartaId, { arrived: true, updatedAt: '2020-01-01T00:00:00.000Z' })
    expect(stale.status).toBe(409)
    expect(stale.body?.code).toBe('optimistic_lock_conflict')

    // --- The phone, 375 px: Rafał checks in (en and pl, axe clean) ---
    // `signInBrowser` ends Rafał's API tokens (lesson `sign-in-browser-ends-the-api-token`); API calls use the admin.
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, rafal.userId, rafal.email)
    const violations: Record<string, unknown> = {}
    const teamBlock = page.locator(`[data-testid="open-checkin-category"][data-category-id="${teams}"]`)
    const rowOf = (id: string) => page.locator(`[data-testid="open-checkin-row"][data-entry-id="${id}"]`)
    const checkInReady = async (): Promise<void> => {
      await expect(teamBlock.getByTestId('open-checkin-row')).toHaveCount(2)
    }
    for (const locale of ['en', 'pl'] as const) {
      await setLocaleCookie(page, locale)
      await page.goto(`/club/open-events/${event.clubEventId}/check-in`)
      await checkInReady()
      await expect(page.getByTestId('open-checkin-closed')).toHaveCount(0)
      await expect(teamBlock.getByTestId('open-checkin-counter')).toContainText('0 / 2')
      await expectNoPageOverflow(page, 375)
      Object.assign(violations, await scanInColorSchemes(page, testInfo, `M-OE4 check-in (${locale})`, checkInReady))
    }
    // Orlik arrives with 8 players; Sparta arrives and pays its fee in cash; the child arrives.
    await rowOf(orlikId).getByTestId('open-checkin-players').fill('8')
    await rowOf(orlikId).getByTestId('open-checkin-toggle').click()
    await expect(rowOf(orlikId)).toHaveAttribute('data-arrived', 'true')
    await expect(rowOf(orlikId)).toHaveAttribute('data-saving', 'false')
    await expect(rowOf(orlikId).getByTestId('open-checkin-fee-cash')).toHaveCount(0)
    await rowOf(spartaId).getByTestId('open-checkin-toggle').click()
    await expect(rowOf(spartaId)).toHaveAttribute('data-saving', 'false')
    await expect(rowOf(spartaId).getByTestId('open-entry-fee-state')).toHaveAttribute('data-fee-state', 'due')
    await rowOf(spartaId).getByTestId('open-checkin-fee-cash').click()
    await expect(rowOf(spartaId).getByTestId('open-entry-fee-state')).toHaveAttribute('data-fee-state', 'paid')
    await expect(teamBlock.getByTestId('open-checkin-counter')).toContainText('2 / 2')
    const childId = ids.get(`Zosia ${childLast}`) as string
    await rowOf(childId).getByTestId('open-checkin-toggle').click()
    await expect(rowOf(childId)).toHaveAttribute('data-arrived', 'true')
    await expect(rowOf(childId)).toHaveAttribute('data-saving', 'false')
    await expect(page.getByTestId('open-checkin-unsaved')).toHaveCount(0)
    expect(violations).toEqual({})
    const checkedIn = await withClient(async (client) => {
      const { rows } = await client.query<{ id: string; checked_in_players: number | null; fee_state: string }>(
        `select id, checked_in_players, fee_state from open_events_entries
          where organization_id = $1 and checked_in_at is not null order by id`,
        [club.tenant.organizationId],
      )
      return new Map(rows.map((row) => [row.id, row]))
    })
    expect(checkedIn.size).toBe(3)
    expect(checkedIn.get(orlikId)?.checked_in_players).toBe(8)
    expect(checkedIn.get(spartaId)?.checked_in_players).toBe(10)
    expect(checkedIn.get(spartaId)?.fee_state).toBe('paid')
    expect(checkedIn.get(childId)?.checked_in_players).toBeNull()

    // --- M-OE5: the print page, one category per A4 page ---
    await page.goto(`/club/open-events/${event.clubEventId}/start-list/print`)
    await expect(page.getByTestId('open-start-list-category')).toHaveCount(2)
    await expect(page.getByTestId('open-start-list-row')).toHaveCount(3)
    await expect(page.getByTestId('open-start-list')).toContainText('Marek Trener')
    await expectNoPageOverflow(page, 375)
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByTestId('open-start-list-toolbar')).toBeHidden()
    const pdf = (await page.pdf({ format: 'A4', printBackground: false })).toString('latin1')
    expect(pdf.match(/\/Type\s*\/Page(?!s)/g) ?? []).toHaveLength(2)
    await page.emulateMedia({ media: 'screen' })

    // --- M-OE6: Rafał numbers the teams and publishes the standings ---
    await setLocaleCookie(page, 'en')
    await page.goto(`/club/open-events/${event.clubEventId}/standings`)
    const standingsBlock = page.locator(`[data-testid="open-standings-category"][data-category-id="${teams}"]`)
    await expect(standingsBlock.getByTestId('open-standings-team')).toHaveCount(2)
    await expect(page.locator(`[data-testid="open-standings-category"][data-category-id="${children}"]`)).toHaveCount(0)
    const placeOf = (id: string) =>
      standingsBlock
        .locator(`[data-testid="open-standings-team"][data-entry-id="${id}"]`)
        .getByTestId('open-standings-place')
    await placeOf(orlikId).fill('1')
    await placeOf(spartaId).fill('2')
    await standingsBlock.getByTestId('open-standings-published').check()
    await expectNoPageOverflow(page, 375)
    await standingsBlock.getByTestId('open-standings-save').click()
    await expect(standingsBlock.getByTestId('open-standings-notice')).toHaveAttribute('data-notice', 'saved')
    await expect(standingsBlock).toContainText(uiText('open_events.standings.isPublished'))
    const standingsUrl = (id: string) => `/api/open_events/categories/${id}/standings`
    const saved = await call<StandingsBody>(request, 'GET', standingsUrl(teams), admin)
    expect(saved.body?.published).toBe(true)
    expect(saved.body?.teams.map((team) => [team.teamName, team.place])).toEqual([
      [sparta, 2],
      [orlik, 1],
    ])
    const individual = await call<StandingsBody>(request, 'PUT', standingsUrl(children), admin, {
      data: { places: [{ entryId: childId, place: 1 }], published: true, updatedAt: null },
    })
    expect(individual.status, JSON.stringify(individual.body)).toBe(422)
    expect(individual.body?.code).toBe('standings_invalid')
    const staleStandings = await call<StandingsBody>(request, 'PUT', standingsUrl(teams), admin, {
      data: { places: [], published: false, updatedAt: null },
    })
    expect(staleStandings.status, JSON.stringify(staleStandings.body)).toBe(409)
    const notAcceptedPlace = await call<StandingsBody>(request, 'PUT', standingsUrl(teams), admin, {
      data: {
        places: [{ entryId: String(lechiaRow?.id), place: 1 }],
        published: true,
        updatedAt: saved.body?.updatedAt,
      },
    })
    expect(notAcceptedPlace.status, JSON.stringify(notAcceptedPlace.body)).toBe(422)

    // --- P-OE1: team names, counts and standings; never a person's name or a contact ---
    const board = await publicCall('GET', boardApi(event.clubSlug, event.eventSlug))
    expect(board.status, board.text).toBe(200)
    const body = board.body as BoardBody
    expect(body.categories[0]).toMatchObject({
      teams: [
        { teamName: sparta, clubName: 'Sparta' },
        { teamName: orlik, clubName: 'KS Wola' },
      ],
      accepted: null,
      standings: [
        { place: 1, teamName: orlik, clubName: 'KS Wola' },
        { place: 2, teamName: sparta, clubName: 'Sparta' },
      ],
    })
    expect(body.categories[1]).toMatchObject({ teams: null, accepted: 1, standings: null })
    for (const secret of [
      'Marek',
      'Trener',
      'Anna',
      'Zosia',
      childLast,
      '601234567',
      '602345678',
      '@example.test',
      lechia,
    ]) {
      expect(board.text, secret).not.toContain(secret)
    }
    await page.context().clearCookies()
    const boardReady = async (): Promise<void> => {
      await expect(page.getByTestId('open-event-board-teams')).toContainText(sparta)
      await expect(page.getByTestId('open-event-board-standings')).toContainText(orlik)
      await expect(page.getByTestId('open-event-board-accepted')).toBeVisible()
    }
    const publicViolations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      await setLocaleCookie(page, locale)
      await page.goto(`/p/${event.clubSlug}/events/${event.eventSlug}`)
      await boardReady()
      await expect(page.getByTestId('open-event-board')).not.toContainText('Zosia')
      await expectNoPageOverflow(page, 375)
      Object.assign(
        publicViolations,
        await scanInColorSchemes(page, testInfo, `P-OE1 teams and standings (${locale})`, boardReady),
      )
    }
    expect(publicViolations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
