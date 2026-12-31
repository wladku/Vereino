import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import {
  expectNoPageOverflow,
  prepareForAccessibilityScan,
  scanInColorSchemes,
  switchColorScheme,
} from '../_fixtures/axe'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { postThread } from '../_fixtures/communication'
import { postCampaign } from '../_fixtures/orders'
import { createFee, generate, periodFromNow } from '../_fixtures/payments'
import { putSettings } from '../_fixtures/publication'
import { computed, contrast, rgbOf } from '../_fixtures/style-refresh'
import { uiText } from '../_fixtures/ui-text'

// TEST-VS05, slice "orders, messages, payments, profile, More" (new app style spec, phase 2, REQ-VS04, REQ-VS05,
// REQ-VS09; #2163). The integration app runs `VEREINO_STYLE_REFRESH=all`. Anna guards two wards in Żaki, has a due
// monthly fee for each, an open kit campaign and one unread announcement from the coach. At 375 px, in `pl` and `en`,
// light and dark, with no overflow at 320 px:
// - payments (M-08): the title and the sum still to pay stand in a hero in the club colour, its text the computed
//   foreground at ≥ 4.5:1 for a dark (#0b2a5b) and a light (#ffd400) club colour; the charges are rows on one card;
// - orders (M-16, M-17): each child row and each child option card carries the child's marker, two distinct colours;
// - messages (M-06, M-07, new message): the unread thread shows a dot in `--destructive` with the word "Unread" for
//   screen readers and no tag; a chosen recipient card has a `--primary` border; the thread opens on its own page;
// - profile (M-10): each ward carries its marker; the chosen theme card has a `--primary` border;
// - More lists both children with their markers before the same entries.
// The loading (delayed read), empty and error (500) states of payments, orders and messages render; axe passes in both
// themes on every page.
test.describe.configure({ timeout: 900_000 })

const NAVY = '#0b2a5b'
const YELLOW = '#ffd400'

type Locale = 'pl' | 'en'

/** Sets Anna's interface language on her person (the member frame follows it), then waits for the page language. */
async function setMemberLocale(page: Page, locale: Locale): Promise<void> {
  const me = await page.request.get('/api/people/me')
  const body = (await me.json()) as { person: { updatedAt: string } }
  const saved = await page.request.put('/api/people/me', {
    data: { preferredLocale: locale },
    headers: { [OPTIMISTIC_LOCK_HEADER]: body.person.updatedAt },
  })
  expect(saved.status(), await saved.text()).toBe(200)
  await page.goto('/club/profile')
  await expect(page.locator('html')).toHaveAttribute('lang', locale)
}

/** True when the element's border colour is the CSS value resolved in the element's own scope (e.g. `var(--primary)`). */
async function borderIs(target: Locator, value: string): Promise<boolean> {
  return target.evaluate((element, css) => {
    const probe = document.createElement('span')
    probe.style.borderColor = css
    probe.style.borderStyle = 'solid'
    element.append(probe)
    const expected = getComputedStyle(probe).borderTopColor
    probe.remove()
    return getComputedStyle(element).borderTopColor === expected
  }, value)
}

/** The marker slots of the person markers inside `scope`: two wards → two distinct palette slots, never "none". */
async function expectTwoWardMarkers(scope: Locator, label: string): Promise<void> {
  const markers = scope.locator('[data-person-marker]')
  await expect(markers, label).toHaveCount(2)
  await expect(markers.first(), label).toBeVisible()
  const slots = await markers.evaluateAll((elements) => elements.map((element) => element.dataset.personMarker))
  expect(new Set(slots).size, label).toBe(2)
  expect(slots, label).not.toContain('none')
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

test('TEST-VS05 guardian orders, messages, payments, profile and More in the new look', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vs05c')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const since = calendarDate(-60)
    await createFee(request, admin, {
      name: 'Składka Żaki',
      groupId: family.zaki,
      period: 'monthly',
      amount: 15000,
      dueDay: 28,
      validFrom: since,
    })
    expect((await generate(request, admin, periodFromNow(0))).status).toBe(200)
    const campaign = await postCampaign(request, admin, {
      name: 'Strój akademii',
      sectionId: family.academy,
      groupIds: [family.zaki],
      closesOn: calendarDate(14),
      paymentDueOn: calendarDate(21),
      products: [{ key: 'kit', name: 'Komplet', sizesChild: ['128', '140'], priceChild: 8500, requiredAnswer: true }],
      open: true,
    })
    expect(campaign.status, JSON.stringify(campaign.body)).toBe(201)
    const campaignId = String(campaign.body?.id)
    const posted = await postThread(request, family.coach.token, {
      audience: { kind: 'group', ids: [family.zaki] },
      subject: 'Zmiana trenera w środę',
      body: 'W środę trening Żaków poprowadzi trener Rafał. Godzina i miejsce bez zmian.',
    })
    expect(posted.status, JSON.stringify(posted.body)).toBe(201)
    const threadId = String(posted.body?.threadId)

    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.guardian.userId, family.guardian.email)

    // The payments hero in the club colour, for a dark and a light club colour, in both themes.
    for (const [accent, foreground] of [
      [NAVY, '#ffffff'],
      [YELLOW, '#000000'],
    ] as const) {
      expect((await putSettings(request, admin, { accentColor: accent })).status).toBe(200)
      await page.goto('/club/payments')
      await expect(page.getByTestId('club-charge').first()).toBeVisible()
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        const total = page.getByTestId('club-payments-due-total')
        await expect(total).toBeVisible()
        await expect(total).toContainText('zł')
        const hero = total.locator('xpath=..')
        const colours = await computed(hero)
        expect(colours.background, `${accent} ${scheme}`).toBe(rgbOf(accent))
        expect(colours.text, `${accent} ${scheme}`).toBe(rgbOf(foreground))
        expect(contrast(colours.background, colours.text)).toBeGreaterThanOrEqual(4.5)
        await shot(page, testInfo, `payments-${accent.slice(1)}-${scheme}`)
      }
      await switchColorScheme(page, 'light')
    }

    const violations: Record<string, unknown> = {}
    for (const locale of ['pl', 'en'] as const) {
      await setMemberLocale(page, locale)
      const pages: { path: string; ready: () => Promise<void>; check?: (scheme: 'light' | 'dark') => Promise<void> }[] =
        [
          {
            path: '/club/payments',
            ready: async () => {
              await expect(page.getByTestId('club-charge').first()).toBeVisible()
            },
            check: async (scheme) => {
              await expect(page.getByTestId('club-charge')).toHaveCount(2)
              // The charges are rows on one card: the list carries the card, the rows only a line between them.
              const list = page.getByTestId('club-charge').first().locator('xpath=..')
              expect((await computed(list)).radius, scheme).toBe('14px')
              expect((await computed(page.getByTestId('club-charge').first())).radius, scheme).toBe('0px')
            },
          },
          {
            path: '/club/orders',
            ready: async () => {
              await expect(page.getByTestId('club-order-campaign')).toBeVisible()
            },
            check: async (scheme) => {
              await expectTwoWardMarkers(page.getByTestId('club-order-campaign'), `orders ${locale} ${scheme}`)
            },
          },
          {
            path: `/club/orders/${campaignId}`,
            ready: async () => {
              await expect(page.getByTestId('order-child-chip').first()).toBeVisible()
            },
            check: async (scheme) => {
              await expectTwoWardMarkers(page.getByTestId('order-child-switcher'), `order ${locale} ${scheme}`)
              // The option card of the child shown: `--primary` border, card background (selection stays neutral).
              const current = page.locator('[data-testid="order-child-chip"][aria-current="page"]')
              expect(await borderIs(current, 'var(--primary)'), scheme).toBe(true)
              const box = await current.boundingBox()
              expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
            },
          },
          {
            path: '/club/messages',
            ready: async () => {
              await expect(page.getByTestId('club-thread').first()).toBeVisible()
            },
            check: async (scheme) => {
              const unread = page.locator('[data-testid="club-thread"][data-unread="true"]')
              await expect(unread).toHaveCount(1)
              const marker = unread.getByTestId('club-thread-unread')
              // The dot in `--destructive` with the word for screen readers; the old look's tag is hidden.
              const dot = marker.locator('span.rounded-full[aria-hidden="true"]')
              await expect(dot).toBeVisible()
              expect(await dot.evaluate((element) => getComputedStyle(element).backgroundColor), scheme).toBe(
                await page.evaluate(() => {
                  const probe = document.createElement('span')
                  probe.style.backgroundColor = 'var(--destructive)'
                  document.body.append(probe)
                  const colour = getComputedStyle(probe).backgroundColor
                  probe.remove()
                  return colour
                }),
              )
              await expect(marker.locator('.sr-only')).toHaveText(uiText('communication.club.unread', { exact: true }))
              // The row starts with the author's initials (the coach's).
              await expect(unread.locator('span[aria-hidden="true"]').first()).toBeVisible()
              await expect(unread).toHaveAttribute('href', `/club/messages/${threadId}`)
            },
          },
          {
            path: '/club/messages/new',
            ready: async () => {
              await expect(page.getByTestId('club-direct-recipient').first()).toBeVisible()
            },
            check: async (scheme) => {
              const chosen = page.getByTestId('club-direct-recipient').first()
              expect(await borderIs(chosen, 'var(--primary)'), scheme).toBe(true)
              expect((await chosen.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
            },
          },
          {
            path: '/club/profile',
            ready: async () => {
              await expect(page.getByTestId('club-profile-wards')).toBeVisible()
            },
            check: async (scheme) => {
              await expectTwoWardMarkers(page.getByTestId('club-profile-wards'), `profile ${locale} ${scheme}`)
              const chosen = page.getByTestId(`club-profile-theme-${scheme}`)
              await chosen.click()
              await switchColorScheme(page, scheme)
              expect(await borderIs(chosen, 'var(--primary)'), scheme).toBe(true)
              // More: both children with their markers before the entries, which stay links and buttons.
              const bar = page.getByTestId('club-bottom-bar')
              await bar.getByText(uiText('people.club.nav.more', { exact: true })).click()
              const people = page.getByTestId('club-more-people')
              await expect(people).toBeVisible()
              await expect(people).toContainText(uiText('people.club.nav.wards'))
              await expectTwoWardMarkers(people, `more ${locale} ${scheme}`)
              await expect(people.getByRole('link')).toHaveCount(0)
              await expect(people.getByText(family.younger.firstName)).toBeVisible()
              await expect(people.getByText(family.elder.firstName)).toBeVisible()
              await shot(page, testInfo, `more-${locale}-${scheme}`)
              await bar.getByText(uiText('people.club.nav.more', { exact: true })).click()
              await page.getByTestId('club-profile-theme-system').click()
            },
          },
        ]
      for (const entry of pages) {
        await page.setViewportSize({ width: 375, height: 812 })
        await page.goto(entry.path)
        await entry.ready()
        for (const scheme of ['light', 'dark'] as const) {
          await switchColorScheme(page, scheme)
          await entry.check?.(scheme)
          await expect(page.locator('main h1').first()).toBeVisible()
          await shot(page, testInfo, `${entry.path.replaceAll('/', '_')}-${locale}-${scheme}`)
        }
        await switchColorScheme(page, 'light')
        await expectNoPageOverflow(page)
        await page.setViewportSize({ width: 375, height: 812 })
        if (locale === 'pl') {
          const found = await scanInColorSchemes(page, testInfo, `${entry.path} ${locale}`, entry.ready)
          Object.assign(violations, found)
          await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
        }
      }
    }

    // The thread stays its own page (LQ-15); opening it clears the unread dot.
    await page.goto(`/club/messages/${threadId}`)
    await expect(page.getByTestId('club-thread-subject')).toHaveText('Zmiana trenera w środę')
    Object.assign(
      violations,
      await scanInColorSchemes(page, testInfo, '/club/messages/[id]', async () => {
        await expect(page.getByTestId('club-thread-subject')).toBeVisible()
      }),
    )
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/club/messages')
    await expect(page.locator('[data-testid="club-thread"][data-unread="true"]')).toHaveCount(0)

    // Loading, empty and error states of the reads behind payments, orders and messages.
    const states: {
      path: string
      api: string
      empty: unknown
      emptyId: string
      errorKey: string
      retryKey: string
    }[] = [
      {
        path: '/club/payments',
        api: '**/api/payments/my-charges**',
        empty: { items: [], total: 0, checkouts: [], history: [], transfer: null, otherPayers: [] },
        emptyId: 'club-payments-empty',
        errorKey: 'payments.club.errors.charges',
        retryKey: 'payments.club.retry',
      },
      {
        path: '/club/orders',
        api: '**/api/payments/my-orders**',
        empty: { items: [] },
        emptyId: 'club-orders-empty',
        errorKey: 'payments.orders.club.errors.load',
        retryKey: 'payments.club.retry',
      },
      {
        path: '/club/messages',
        api: '**/api/communication/threads?**',
        empty: { items: [], total: 0, page: 1, pageSize: 50, totalPages: 0 },
        emptyId: 'club-messages-empty',
        errorKey: 'communication.club.errors.load',
        retryKey: 'communication.actions.retry',
      },
    ]
    for (const state of states) {
      // Loading: the read waits, the page shows its skeleton.
      let release = (): void => undefined
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route(state.api, async (route) => {
        await held
        await route.continue()
      })
      await page.goto(state.path)
      await expect(page.locator('main [data-skeleton]').first(), state.path).toBeVisible()
      await shot(page, testInfo, `loading${state.path.replaceAll('/', '_')}`)
      release()
      await page.unroute(state.api)

      // Empty: the page's empty text on its card.
      await page.route(state.api, (route) => route.fulfill({ status: 200, json: state.empty }))
      await page.goto(state.path)
      const empty = page.getByTestId(state.emptyId)
      await expect(empty, state.path).toBeVisible()
      for (const scheme of ['light', 'dark'] as const) {
        await switchColorScheme(page, scheme)
        await shot(page, testInfo, `empty${state.path.replaceAll('/', '_')}-${scheme}`)
      }
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `${state.path} empty`, async () => {
          await expect(empty).toBeVisible()
        }),
      )
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.unroute(state.api)

      // Error: the read answers 500; the message and "Try again" show.
      await page.route(state.api, (route) => route.fulfill({ status: 500, json: { error: 'boom' } }))
      await page.goto(state.path)
      await expect(page.getByText(uiText(state.errorKey)).first(), state.path).toBeVisible()
      await expect(page.getByRole('button', { name: uiText(state.retryKey) }).first()).toBeVisible()
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `${state.path} error`, async () => {
          await expect(page.getByText(uiText(state.errorKey)).first()).toBeVisible()
        }),
      )
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.unroute(state.api)
    }

    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
