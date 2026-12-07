import { expect, test, type Page } from '@playwright/test'
import { prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  childEntry,
  confirmedEntry,
  decideEntry,
  entryTitled,
  openEventWithSignup,
  teamEntry,
} from '../_fixtures/open-events'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-OE09 (open tournaments spec B-OE1, REQ-OE07; close-out of E37, #1218): the back-office entries table
// `/backend/open_events/entries` (`EntriesTable.tsx`). The club administrator has two open events: a team tournament
// (standard and partner fee) with the team "Alfa" accepted at the standard fee and the team "Beta" new at the partner
// fee, and a children's camp with Zosia new at the member fee. In the browser, in English and Polish, light and dark,
// axe clean: the table lists all three confirmed entries; the event filter narrows it to the tournament and shows the
// category filter, the state filter to the accepted team, a state nothing has to the filtered empty sentence, the fee
// tier filter to the partner team; a click on that row opens the entry's detail page, and "Back to entries" returns.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const LIST = '/backend/open_events/entries'

/** Picks `name` in the Radix select behind `testId`. */
async function choose(page: Page, testId: string, name: RegExp | string): Promise<void> {
  await page.getByTestId(testId).click()
  await page.getByRole('option', { name }).click()
}

/** The entry links of the table's rows. */
function rows(page: Page) {
  return page.getByTestId('open-entries-row')
}

/** The titles of the table's rows, sorted (the list's own order is not under test here). */
async function titles(page: Page): Promise<string[]> {
  return (await rows(page).allInnerTexts()).map((text) => text.trim()).sort()
}

/** The event name `openEventWithSignup` gives an event (its slug is `turniej-<tag>`). */
function eventName(eventSlug: string): string {
  return `Turniej Mikołajkowy ${eventSlug.replace(/^turniej-/, '')}`
}

test('TEST-OE09 the administrator filters the back-office entries table and opens an entry from a row', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-oe09')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const tournament = await openEventWithSignup(request, club, {
      slugPrefix: 'oe09-t',
      categories: [
        {
          name: 'Rocznik 2016',
          kind: 'team',
          birthYearFrom: 2016,
          birthYearTo: 2016,
          feeStandard: 15000,
          feePartner: 10000,
        },
      ],
    })
    const teams = tournament.categories[0].id
    const mail = (name: string) => `${name}-${tag}@example.test`
    const alfa = `Alfa ${tag}`
    const beta = `Beta ${tag}`
    const childLast = `Kowalska${tag}`
    const zosia = `Zosia ${childLast}`
    await confirmedEntry(tournament.clubSlug, tournament.eventSlug, teamEntry(teams, mail('alfa'), { teamName: alfa }))
    await confirmedEntry(
      tournament.clubSlug,
      tournament.eventSlug,
      teamEntry(teams, mail('beta'), {
        teamName: beta,
        feeTierClaim: 'partner',
        partnerClubId: tournament.partnerClubs[0].id,
      }),
    )
    // The camp publishes the club under a new slug (`openEventWithSignup`), so the tournament's entries go first.
    const camp = await openEventWithSignup(request, club, {
      slugPrefix: 'oe09-c',
      daysAhead: 14,
      categories: [
        {
          name: 'Obóz dzieci',
          kind: 'individual',
          birthYearFrom: 2014,
          birthYearTo: 2016,
          feeStandard: 5000,
          feeMember: 3000,
        },
      ],
    })
    const children = camp.categories[0].id
    await confirmedEntry(
      camp.clubSlug,
      camp.eventSlug,
      childEntry(children, mail('zosia'), { childLastName: childLast, feeTierClaim: 'member' }),
    )
    const alfaRow = await entryTitled(request, admin, tournament.clubEventId, alfa)
    expect(alfaRow, alfa).toBeTruthy()
    const accepted = await decideEntry(request, admin, String(alfaRow?.id), 'accept', {
      updatedAt: alfaRow?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    const betaRow = await entryTitled(request, admin, tournament.clubEventId, beta)
    expect(betaRow, beta).toBeTruthy()

    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 1280, height: 900 })
    await prepareForAccessibilityScan(page)
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })

    // --- B-OE1 in English and Polish, light and dark: every confirmed entry of the club's events ---
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      const switched = await page.request.post('/api/auth/locale', { data: { locale } })
      expect(switched.ok()).toBe(true)
      const ready = async (): Promise<void> => {
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        await expect(
          page.getByRole('heading', { level: 1, name: uiTextIn(locale, 'open_events.backend.title') }),
        ).toBeVisible()
        await expect(rows(page)).toHaveCount(3)
      }
      await page.goto(LIST)
      await ready()
      expect(await titles(page)).toEqual([alfa, beta, zosia].sort())
      await expect(
        page.locator(`[data-testid="open-entries-row"][data-entry-id="${String(alfaRow?.id)}"]`),
      ).toHaveAttribute('data-state', 'accepted')
      // The category filter shows only once an event is chosen.
      await expect(page.getByTestId('open-entries-category-filter')).toHaveCount(0)
      Object.assign(violations, await scanInColorSchemes(page, testInfo, `${LIST} (${locale})`, ready))
    }
    expect(violations).toEqual({})

    // --- The filters: event (with its category), state, an empty state, fee tier ---
    await choose(page, 'open-entries-event-filter', eventName(tournament.eventSlug))
    await expect(rows(page)).toHaveCount(2)
    expect(await titles(page)).toEqual([alfa, beta].sort())
    await expect(page.getByTestId('open-entries-category-filter')).toBeVisible()
    await choose(page, 'open-entries-category-filter', 'Rocznik 2016')
    await expect(rows(page)).toHaveCount(2)

    await choose(page, 'open-entries-state-filter', uiText('open_events.entries.states.accepted', { exact: true }))
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page)).toHaveText(alfa)

    await choose(page, 'open-entries-state-filter', uiText('open_events.entries.states.rejected', { exact: true }))
    await expect(rows(page)).toHaveCount(0)
    await expect(page.getByTestId('open-entries-empty')).toHaveText(
      uiText('open_events.entries.list.emptyFiltered', { exact: true }),
    )

    await choose(page, 'open-entries-state-filter', uiText('open_events.backend.filters.allStates', { exact: true }))
    await choose(page, 'open-entries-tier-filter', uiText('open_events.entries.tier.partner', { exact: true }))
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page)).toHaveText(beta)

    // The fee tier filter alone, across both events: the member child only.
    await choose(page, 'open-entries-event-filter', uiText('open_events.backend.filters.allEvents', { exact: true }))
    await choose(page, 'open-entries-tier-filter', uiText('open_events.entries.tier.member', { exact: true }))
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page)).toHaveText(zosia)
    await choose(page, 'open-entries-tier-filter', uiText('open_events.entries.tier.partner', { exact: true }))
    await expect(rows(page)).toHaveText(beta)

    // --- A click on the row (not on its link) opens the entry's detail; "Back to entries" returns ---
    const betaLink = page.locator(`[data-testid="open-entries-row"][data-entry-id="${String(betaRow?.id)}"]`)
    await page.getByRole('row').filter({ has: betaLink }).getByRole('cell').nth(1).click()
    await expect(page).toHaveURL(new RegExp(`${LIST}/${String(betaRow?.id)}$`))
    const detail = page.getByTestId('open-entry-detail')
    await expect(detail).toHaveAttribute('data-entry-id', String(betaRow?.id))
    await expect(detail).toHaveAttribute('data-state', 'new')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(beta)
    await expect(detail).toContainText(uiText('open_events.entries.tier.partner'))
    await page.getByRole('link', { name: uiText('open_events.entries.detail.back', { exact: true }) }).click()
    await expect(page).toHaveURL(new RegExp(`${LIST}$`))
    await expect(rows(page)).toHaveCount(3)

    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
