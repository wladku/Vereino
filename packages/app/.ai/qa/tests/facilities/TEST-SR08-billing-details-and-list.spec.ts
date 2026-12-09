import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { signInBrowserContext } from '../_fixtures/auth'
import { prepareForAccessibilityScan } from '../_fixtures/axe'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  calendarDate,
  call,
  createClub,
  createPerson,
  getPerson,
  uniqueSuffix,
} from '../_fixtures/club'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { confirmRental, phoneRental, postRental, putRental, readRental } from '../_fixtures/facilities'
import { decide, heldRequest, queuedRequest, requestForm } from '../_fixtures/facility-requests'
import { signedInStaff } from '../_fixtures/groups'
import { uniqueAddress } from '../_fixtures/messaging'
import { publicPitch } from '../_fixtures/public-places'
import { uiTextIn } from '../_fixtures/ui-text'

// Issue #1244, season rentals spec phase 2, TEST-SR08 (REQ-SR06, REQ-SR07, AC-SR06, AC-SR07; with the attendant case
// of TEST-SR06): a rental carries the renter's billing details — validated (NIP checksum, an invoice needs a name and
// an address; 422 `billing_details_invalid` at the field), encrypted at rest, prefilled only for a registered renter,
// written and read only by the club administrator (the facility attendant gets 403 and sees none), in the person's data
// export, erased with the person and cleared when an online request is rejected. The monthly billing list groups the
// owed rentals per registered renter (an unregistered renter's rental is its own row), filters by "needs an invoice",
// downloads as CSV with a neutralized formula, and its tab works at 375 px in Polish and English: one card per renter
// below `md`, the table from `md` (#1309).
test.describe.configure({ timeout: 420_000 })

const NIP = '1234563218'

type Billing = {
  billingName: string | null
  billingAddress: string | null
  billingTaxId: string | null
  needsInvoice: boolean
}
type BillingList = {
  month: string
  items: Array<{
    key: string
    renter: { type: string; id: string | null; name: string }
    billing: Billing | null
    rentals: Array<{ id: string; status: string; paid: boolean }>
    total: number
    paid: number
    open: number
  }>
  total: number
  totals: { amount: number; paid: number; open: number }
}

async function billingColumns(id: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      billing_name: string | null
      billing_address: string | null
      billing_tax_id: string | null
      needs_invoice: boolean
    }>('select billing_name, billing_address, billing_tax_id, needs_invoice from facilities_rentals where id = $1', [
      id,
    ])
    return rows[0]
  })
}

function billingList(request: APIRequestContext, token: string, month: string, extra = '') {
  return call<BillingList & { code?: string }>(
    request,
    'GET',
    `/api/facilities/reports/billing?month=${month}${extra}`,
    token,
  )
}

test('TEST-SR08 billing details: validation, encryption, prefill, attendant, list and CSV, export, erasure, rejected request; the tab at 375 px', async ({
  request,
  page,
}) => {
  const club = await createClub(request, 'test-sr08-billing')
  try {
    const admin = club.adminToken
    const clubSlug = `test-sr08-${club.tenant.organizationId.slice(0, 8)}`
    const setup = await publicPitch(request, club, clubSlug)
    const { day, month } = setup
    const thursday = addDays(day, 1)

    // --- Validation (422 at the field) ---
    const badNip = await postRental(request, admin, {
      ...phoneRental(setup.pitch, setup.neighbours, zoneInstant(day, '08:00')),
      billingTaxId: '1234563217',
    })
    expect(badNip.status, JSON.stringify(badNip.body)).toBe(422)
    expect(badNip.body?.code).toBe('billing_details_invalid')
    expect(badNip.body?.fieldErrors?.billingTaxId).toBeTruthy()
    const noAddress = await postRental(request, admin, {
      ...phoneRental(setup.pitch, setup.neighbours, zoneInstant(day, '08:00')),
      billingName: 'KS Sąsiedzi sp. z o.o.',
      needsInvoice: true,
    })
    expect(noAddress.status, JSON.stringify(noAddress.body)).toBe(422)
    expect(noAddress.body?.fieldErrors?.billingAddress).toBeTruthy()

    // --- A registered renter with billing details: stored as typed (NIP digits), encrypted at rest ---
    const withDetails = await postRental(request, admin, {
      ...phoneRental(setup.pitch, setup.neighbours, zoneInstant(day, '08:00')),
      billingName: '=cmd|calc',
      billingAddress: 'ul. Przykładowa 1, 00-001 Warszawa',
      billingTaxId: 'PL 123-456-32-18',
      needsInvoice: true,
    })
    expect(withDetails.status, JSON.stringify(withDetails.body)).toBe(201)
    const detailed = String(withDetails.body?.id)
    expect(await readRental(request, admin, detailed)).toMatchObject({
      billingName: '=cmd|calc',
      billingAddress: 'ul. Przykładowa 1, 00-001 Warszawa',
      billingTaxId: NIP,
      needsInvoice: true,
    })
    const stored = await billingColumns(detailed)
    expect(stored.needs_invoice).toBe(true)
    for (const [column, plain] of [
      [stored.billing_name, '=cmd|calc'],
      [stored.billing_address, 'ul. Przykładowa 1, 00-001 Warszawa'],
      [stored.billing_tax_id, NIP],
    ] as const) {
      expect(column, 'an encrypted column holds ciphertext').toBeTruthy()
      expect(column).not.toBe(plain)
    }

    // --- Prefill: only a registered renter; another renter without details answers null ---
    const access = await call<{ billing: Billing | null; allowed: boolean }>(
      request,
      'GET',
      '/api/facilities/renters/billing',
      admin,
    )
    expect(access.status, JSON.stringify(access.body)).toBe(200)
    expect(access.body).toEqual({ billing: null, allowed: true })
    const prefill = await call<{ billing: Billing | null }>(
      request,
      'GET',
      `/api/facilities/renters/billing?renterType=institution&renterId=${setup.neighbours}`,
      admin,
    )
    expect(prefill.body?.billing).toEqual({
      billingName: '=cmd|calc',
      billingAddress: 'ul. Przykładowa 1, 00-001 Warszawa',
      billingTaxId: NIP,
      needsInvoice: true,
    })
    const none = await call<{ billing: Billing | null }>(
      request,
      'GET',
      `/api/facilities/renters/billing?renterType=institution&renterId=${setup.banned}`,
      admin,
    )
    expect(none.status).toBe(200)
    expect(none.body?.billing).toBeNull()

    // --- The same renter again without details, and an unregistered renter: all three confirmed (paid) ---
    const plain = await postRental(
      request,
      admin,
      phoneRental(setup.pitch, setup.neighbours, zoneInstant(day, '14:00')),
    )
    expect(plain.status, JSON.stringify(plain.body)).toBe(201)
    const unregistered = await postRental(request, admin, {
      placeId: setup.pitch,
      renterType: 'unregistered',
      renterDisplayName: 'Amatorzy z Osiedla',
      renterCategory: 'external_commercial',
      startsAt: zoneInstant(thursday, '13:00'),
      units: 1,
      requestedVia: 'phone',
      regulationsAccepted: true,
    })
    expect(unregistered.status, JSON.stringify(unregistered.body)).toBe(201)
    const plainId = String(plain.body?.id)
    const unregisteredId = String(unregistered.body?.id)
    for (const id of [detailed, plainId, unregisteredId]) await confirmRental(request, admin, id)

    // --- The attendant: no billing details in the rental read, 403 on writing or reading them ---
    const attendant = await signedInStaff(request, club, {
      firstName: 'Adam',
      lastName: 'Gospodarz',
      role: 'facility_operator',
      placeId: setup.pitch,
    })
    expect(await readRental(request, attendant.token, detailed)).toMatchObject({
      billingName: null,
      billingAddress: null,
      billingTaxId: null,
      needsInvoice: false,
    })
    const attendantWrite = await putRental(request, attendant.token, plainId, { billingName: 'Ktoś' })
    expect(attendantWrite.status, JSON.stringify(attendantWrite.body)).toBe(403)
    // The access probe answers the attendant 200 `allowed: false` (no 403 in the console of a rental page, TEST-R13);
    // naming a renter is refused.
    const attendantProbe = await call(request, 'GET', '/api/facilities/renters/billing', attendant.token)
    expect(attendantProbe.status, JSON.stringify(attendantProbe.body)).toBe(200)
    expect(attendantProbe.body).toEqual({ billing: null, allowed: false })
    const attendantPrefill = await call(
      request,
      'GET',
      `/api/facilities/renters/billing?renterType=institution&renterId=${setup.neighbours}`,
      attendant.token,
    )
    expect(attendantPrefill.status).toBe(403)
    const attendantList = await billingList(request, attendant.token, month)
    expect(attendantList.status, 'the attendant has no `facilities.reports.view`').toBe(403)

    // --- The billing list ---
    const list = await billingList(request, admin, month)
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    const items = list.body?.items ?? []
    const neighbours = items.find((item) => item.key === `institution:${setup.neighbours}`)
    expect(neighbours?.renter.name).toBe('KS Sąsiedzi')
    expect(neighbours?.rentals.map((rental) => rental.id)).toEqual([detailed, plainId])
    expect(neighbours?.billing).toMatchObject({ billingName: '=cmd|calc', billingTaxId: NIP, needsInvoice: true })
    expect(neighbours).toMatchObject({ total: 50_000, paid: 50_000, open: 0 })
    const own = items.find((item) => item.key === `rental:${unregisteredId}`)
    expect(own).toMatchObject({
      renter: { type: 'unregistered', name: 'Amatorzy z Osiedla' },
      billing: null,
      total: 25_000,
    })
    // The requested rental of the setup (20:00) is not owed yet: not listed.
    expect(items.flatMap((item) => item.rentals).every((rental) => rental.status === 'confirmed')).toBe(true)

    const invoiceOnly = await billingList(request, admin, month, '&needsInvoice=true')
    expect(invoiceOnly.body?.items.map((item) => item.key)).toEqual([`institution:${setup.neighbours}`])

    const csv = await call(request, 'GET', `/api/facilities/reports/billing?month=${month}&format=csv`, admin)
    expect(csv.status).toBe(200)
    expect(csv.response.headers()['content-type']).toContain('text/csv')
    const text = await csv.response.text()
    const lines = text.split('\r\n')
    expect(lines[0]).toBe(
      'renter,renter_type,billing_name,billing_address,billing_tax_id,needs_invoice,date,from,to,place,units,amount,currency,status,charge_state,paid',
    )
    expect(text).toContain(
      `KS Sąsiedzi,institution,'=cmd|calc,"ul. Przykładowa 1, 00-001 Warszawa",${NIP},yes,${day},08:00,09:30`,
    )
    expect(text).toContain(`Amatorzy z Osiedla,unregistered,,,,no,${thursday},13:00,14:30`)
    expect(text).not.toMatch(/(^|,)=cmd/m)

    // --- A person renter: in the data export, erased with the person ---
    const suffix = uniqueSuffix()
    const lastName = `Najemca${suffix}`
    const person = await createPerson(request, admin, {
      firstName: 'Piotr',
      lastName,
      birthDate: birthDateTurning(40),
      email: `piotr-${suffix}@example.org`,
    })
    const personRental = await postRental(request, admin, {
      ...phoneRental(setup.pitch, person, zoneInstant(thursday, '14:30')),
      renterType: 'person',
      billingName: 'Piotr Najemca',
      billingAddress: 'ul. Domowa 2, 00-002 Warszawa',
      billingTaxId: NIP,
    })
    expect(personRental.status, JSON.stringify(personRental.body)).toBe(201)
    const personRentalId = String(personRental.body?.id)
    await confirmRental(request, admin, personRentalId)
    const exported = section(documentOf(await exportPerson(request, admin, person)), 'facilities_rentals')
    expect(exported.rows.find((row) => row.id === personRentalId)).toMatchObject({
      billingName: 'Piotr Najemca',
      billingAddress: 'ul. Domowa 2, 00-002 Warszawa',
      billingTaxId: NIP,
      needsInvoice: false,
    })
    const lastDay = calendarDate()
    const preview = await call<{ previewToken?: string }>(request, 'POST', '/api/people/departures/preview', admin, {
      data: { personIds: [person], lastDay },
    })
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', admin, {
      data: { personIds: [person], lastDay, previewToken: preview.body?.previewToken },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    const erasure = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', admin, {
      data: { subjectPersonId: person, requesterKind: 'self', erasure: true, note: 'Letter' },
    })
    expect(erasure.status, JSON.stringify(erasure.body)).toBe(201)
    const version = await getPerson(request, admin, person)
    const anonymized = await call(request, 'POST', `/api/people/persons/${person}/anonymize`, admin, {
      data: { requestId: erasure.body?.id, confirmLastName: lastName },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String((version.body as { updatedAt?: string }).updatedAt) },
    })
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
    await expect
      .poll(async () => billingColumns(personRentalId), { timeout: 60_000 })
      .toEqual({ billing_name: null, billing_address: null, billing_tax_id: null, needs_invoice: false })

    // --- An online request with "needs an invoice", then rejected: its billing details are cleared ---
    const guest = uniqueAddress('guest-sr08')
    const held = await heldRequest(
      clubSlug,
      setup.placeSlug,
      requestForm(zoneInstant(addDays(day, 7), '08:00'), guest, {
        billingName: 'Akademia Gości sp. z o.o.',
        billingAddress: 'ul. Gościnna 3, 00-003 Warszawa',
        billingTaxId: NIP,
        needsInvoice: true,
      }),
    )
    expect((await billingColumns(held.id)).needs_invoice).toBe(true)
    const queued = await queuedRequest(request, admin, held.id)
    const rejected = await decide(request, admin, held.id, 'reject', { reason: 'Termin zajęty' }, queued.updatedAt)
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200)
    expect(await billingColumns(held.id)).toEqual({
      billing_name: null,
      billing_address: null,
      billing_tax_id: null,
      needs_invoice: false,
    })

    // --- The Billing list tab at 375 px, in Polish and English ---
    await signInBrowserContext(page.request, club.tenant.email, club.tenant.password)
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 800 })
    await page.goto('/backend/facilities/reports/billing')
    for (const locale of ['pl', 'en'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      await page.goto('/backend/facilities/reports/billing')
      const report = page.getByTestId('billing-list-report')
      await expect(
        report.getByRole('heading', { name: uiTextIn(locale, 'facilities.billing.list.title') }),
      ).toBeVisible()
      // Step to the month of the rentals.
      const target = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        new Date(`${month}-01T00:00:00Z`),
      )
      for (
        let step = 0;
        step < 3 && (await page.getByTestId('billing-list-month').textContent()) !== target;
        step += 1
      ) {
        await page.getByTestId('billing-list-next').click()
      }
      await expect(page.getByTestId('billing-list-month')).toHaveText(target)
      await expect(report.getByText('KS Sąsiedzi').first()).toBeVisible()
      await expect(report.getByText('Amatorzy z Osiedla').first()).toBeVisible()
      await page.getByTestId('billing-list-needs-invoice').click()
      await expect(report.getByText('Amatorzy z Osiedla')).toHaveCount(0)
      await expect(report.getByText('KS Sąsiedzi').first()).toBeVisible()
      await expect(page.getByTestId('billing-list-export')).toHaveAttribute('href', /needsInvoice=true&format=csv/)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, 'no horizontal scroll at 375 px').toBeLessThanOrEqual(1)
      // #1309: below `md` one card per renter with the billing details, each rental and the totals; no table.
      const card = page.getByTestId('billing-list-card')
      await expect(card).toHaveCount(1)
      await expect(card).toBeVisible()
      await expect(card).toContainText('KS Sąsiedzi')
      await expect(card).toContainText(uiTextIn(locale, 'facilities.billing.list.columns.billing'))
      await expect(card).toContainText(uiTextIn(locale, 'facilities.billing.list.columns.rentals'))
      await expect(card.getByTestId('billing-list-total')).toBeVisible()
      await expect(card.locator('li').first()).toBeVisible()
      await expect(page.getByTestId('billing-list-table')).toBeHidden()
      expect(await card.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
    }
    // From `md` the table is unchanged and the cards are gone.
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(page.getByTestId('billing-list-table')).toBeVisible()
    await expect(page.getByTestId('billing-list-table')).toContainText('KS Sąsiedzi')
    await expect(page.getByTestId('billing-list-card')).toBeHidden()
    expect(consoleErrors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
