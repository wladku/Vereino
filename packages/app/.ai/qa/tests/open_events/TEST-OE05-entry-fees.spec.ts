import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { calendarDate, call, createClub, uniqueSuffix } from '../_fixtures/club'
import { cancelClubEvent, readClubEvent } from '../_fixtures/club-events'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { awaitEmails } from '../_fixtures/communication'
import { signedInStaff } from '../_fixtures/groups'
import {
  type Category,
  childEntry,
  confirmedEntry,
  decideEntry,
  entryStatus,
  entryTitled,
  listEntries,
  notificationsMentioning,
  notificationsOfType,
  openEventWithSignup,
  saveOpenEvent,
  teamEntry,
  withdrawEntry,
} from '../_fixtures/open-events'
import { getCharge, type ChargeItem } from '../_fixtures/payments'
import { uiTextIn } from '../_fixtures/ui-text'

// TEST-OE05 (open tournaments spec phase 3, E37-S04 #1113; REQ-OE10, REQ-OE11, AC-OE05; DD-OE09, DD-OE10, BR-OE7,
// BR-OE8): every accepted entry's fee is a `payments` charge with the confirmed tier. Rafał coordinates the event's
// section and names the coach Piotr an organiser. A team claims the partner tier and is accepted at it (100 zł); a team
// pays the standard 150 zł; a guardian's child is accepted at the member tier (50 zł): charges with `source_type =
// event_entry`, the right amounts, a team and its club or the guardian as the payer — never the child's name. A team
// may not get the member tier (422). Piotr records the partner team's transfer and, in the browser at 375 px (en and
// pl, axe clean, no sideways scroll), the standard team's cash: both payments are in the ledger, received by Piotr, and
// the cash is in his held cash for the next handover (D-042). A team withdrawn by its entrant before the deadline has
// its charge cancelled; one withdrawn for the entrant after the deadline keeps it open until Piotr cancels it by hand.
// The status page and the `accepted` e-mail show the fee. The club event is cancelled: the unpaid charge is cancelled,
// the paid ones stay and are listed as paid fees of cancelled entries, the organisers are told without a name, and
// every entrant gets `event_cancelled`.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type FeeDetail = {
  fee: {
    tier: string | null
    amount: number | null
    state: string
    paidAfterClose: boolean
    canRecord: boolean
    canCancel: boolean
    options: { tier: string; amount: number }[]
  }
  state: string
  updatedAt: string
}

type FeeAnswer = { ok?: boolean; state?: string; feeState?: string; paymentId?: string; amount?: number; code?: string }

test('TEST-OE05 entry fees are payments charges recorded by the organiser', async ({ page, request }, testInfo) => {
  const club = await createClub(request, 'test-oe05')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const section = await createStructure(request, admin, 'sections', { name: `Piłka OE05 ${tag}` })
    const rafal = await signedInStaff(request, club, {
      firstName: 'Rafał',
      lastName: 'Koordynator',
      role: 'coordinator',
      sectionId: section,
    })
    const piotr = await signedInStaff(request, club, { firstName: 'Piotr', lastName: 'Trener', role: 'coach' })
    const teamCategory: Category = {
      name: 'Rocznik 2016',
      kind: 'team',
      birthYearFrom: 2016,
      birthYearTo: 2016,
      places: null,
      feeStandard: 15000,
      feePartner: 10000,
    }
    const childCategory: Category = {
      name: 'Trening otwarty 2014–2016',
      kind: 'individual',
      birthYearFrom: 2014,
      birthYearTo: 2016,
      places: null,
      feeStandard: 8000,
      feeMember: 5000,
    }
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'oe05',
      sectionId: section,
      token: rafal.token,
      categories: [teamCategory, childCategory],
    })
    const [teams, children] = [event.categories[0].id, event.categories[1].id]
    const partnerClub = event.partnerClubs[0].id
    const named = await saveOpenEvent(request, rafal.token, event.clubEventId, {
      signupEnabled: true,
      signupClosesAt: event.signupClosesAt,
      contactName: 'Tomasz Organizator',
      partnerClubs: event.partnerClubs,
      organizerPersonIds: [piotr.personId],
      categories: [
        { id: teams, ...teamCategory },
        { id: children, ...childCategory },
      ],
      updatedAt: event.updatedAt,
    })
    expect(named.status, JSON.stringify(named.body)).toBe(200)

    // Five confirmed entries: a partner team, two standard teams, a team withdrawn later, and a member child.
    const mail = (name: string) => `${name}-${tag}@example.test`
    const partner = `Partner ${tag}`
    const standard = `Standard ${tag}`
    const early = `Wczesny ${tag}`
    const late = `Pozny ${tag}`
    const childLast = `Kowalska${tag}`
    const tokens = new Map<string, string>()
    for (const [title, body] of [
      [
        partner,
        teamEntry(teams, mail('partner'), { teamName: partner, feeTierClaim: 'partner', partnerClubId: partnerClub }),
      ],
      [standard, teamEntry(teams, mail('standard'), { teamName: standard })],
      [early, teamEntry(teams, mail('early'), { teamName: early })],
      [late, teamEntry(teams, mail('late'), { teamName: late })],
      [childLast, childEntry(children, mail('child'), { childLastName: childLast, feeTierClaim: 'member' })],
    ] as const) {
      const { statusToken, confirmed } = await confirmedEntry(event.clubSlug, event.eventSlug, body)
      expect(confirmed.body).toMatchObject({ state: 'new' })
      tokens.set(title, statusToken)
    }
    const entry = async (title: string) => {
      const found = await entryTitled(request, rafal.token, event.clubEventId, title)
      expect(found, title).toBeTruthy()
      return found as NonNullable<typeof found>
    }
    const detail = async (id: string, token = rafal.token) => {
      const read = await call<FeeDetail>(request, 'GET', `/api/open_events/entries/${id}`, token)
      expect(read.status, JSON.stringify(read.body)).toBe(200)
      return read.body as FeeDetail
    }
    const charges = async (): Promise<ChargeItem[]> => {
      const list = await call<{ items?: ChargeItem[] }>(
        request,
        'GET',
        '/api/payments/charges?pageSize=100&sourceType=event_entry',
        admin,
      )
      expect(list.status, JSON.stringify(list.body)).toBe(200)
      return list.body?.items ?? []
    }
    const chargeOf = async (entryId: string): Promise<ChargeItem> => {
      const found = (await charges()).filter((charge) => charge.sourceId === entryId)
      expect(found, entryId).toHaveLength(1)
      return found[0]
    }

    // A team never gets the member tier.
    const partnerRow = await entry(partner)
    const memberTeam = await decideEntry(request, rafal.token, partnerRow.id, 'accept', {
      feeTier: 'member',
      updatedAt: partnerRow.updatedAt,
    })
    expect(memberTeam.status, JSON.stringify(memberTeam.body)).toBe(422)
    expect(memberTeam.body?.code).toBe('fee_tier_invalid')

    // Accept: the partner tier confirmed (100 zł), the standard teams at 150 zł, the child at the member tier (50 zł).
    const options = await detail(partnerRow.id)
    expect(options.fee.options).toEqual([
      { tier: 'standard', amount: 15000 },
      { tier: 'partner', amount: 10000 },
    ])
    const accepted = new Map<string, string>()
    for (const [title, feeTier] of [
      [partner, 'partner'],
      [standard, 'standard'],
      [early, null],
      [late, null],
      [childLast, 'member'],
    ] as const) {
      const row = await entry(title === childLast ? `Zosia ${childLast}` : title)
      const answer = await decideEntry(request, piotr.token, row.id, 'accept', {
        ...(feeTier ? { feeTier } : {}),
        updatedAt: row.updatedAt,
      })
      expect(answer.status, `${title} ${JSON.stringify(answer.body)}`).toBe(200)
      accepted.set(title, row.id)
    }
    const idOf = (title: string) => accepted.get(title) as string
    const partnerCharge = await chargeOf(idOf(partner))
    expect(partnerCharge).toMatchObject({
      sourceType: 'event_entry',
      payee: 'club',
      amount: 10000,
      status: 'open',
      payerPersonId: null,
      payerLabel: `${partner} (KS Wola)`,
    })
    expect(partnerCharge.description).toContain(teamCategory.name)
    expect(await chargeOf(idOf(standard))).toMatchObject({ amount: 15000, payerLabel: `${standard} (KS Wola)` })
    const childCharge = await chargeOf(idOf(childLast))
    expect(childCharge).toMatchObject({ amount: 5000, payerLabel: 'Anna Kowalska' })
    for (const charge of await charges()) {
      expect(`${charge.payerLabel ?? ''} ${charge.description ?? ''}`).not.toContain('Zosia')
      expect(`${charge.payerLabel ?? ''} ${charge.description ?? ''}`).not.toContain(childLast)
    }
    expect((await detail(idOf(partner))).fee).toMatchObject({ tier: 'partner', amount: 10000, state: 'due' })
    // The `accepted` e-mail names the fee and its tier.
    const acceptedMail = await awaitEmails(mail('partner'), 'Entry accepted')
    expect(acceptedMail[0].text).toMatch(/100[.,]00/)
    expect(acceptedMail[0].text).toContain(uiTextIn('en', 'open_events.entries.tier.partner'))

    // Withdrawn by the entrant before the deadline: the charge is cancelled.
    expect((await withdrawEntry(event.clubSlug, tokens.get(early) as string)).status).toBe(200)
    await expect.poll(async () => (await chargeOf(idOf(early))).status).toBe('cancelled')
    expect((await detail(idOf(early))).fee.state).toBe('cancelled')

    // Piotr records the partner team's transfer; a second record and a future day are refused.
    const feeCall = (id: string, data: Record<string, unknown>) =>
      call<FeeAnswer>(request, 'POST', `/api/open_events/entries/${id}/fee`, piotr.token, { data })
    const future = await feeCall(idOf(partner), {
      method: 'transfer',
      paidOn: '2099-01-01',
      updatedAt: (await detail(idOf(partner))).updatedAt,
    })
    expect(future.status, JSON.stringify(future.body)).toBe(422)
    expect(future.body?.code).toBe('payment_date_in_future')
    const transfer = await feeCall(idOf(partner), {
      method: 'transfer',
      paidOn: calendarDate(),
      updatedAt: (await detail(idOf(partner))).updatedAt,
    })
    expect(transfer.status, JSON.stringify(transfer.body)).toBe(200)
    expect(transfer.body).toMatchObject({ feeState: 'paid', amount: 10000 })
    const again = await feeCall(idOf(partner), {
      method: 'cash',
      paidOn: calendarDate(),
      updatedAt: (await detail(idOf(partner))).updatedAt,
    })
    expect(again.status, JSON.stringify(again.body)).toBe(409)
    expect(again.body?.code).toBe('fee_not_due')
    const partnerLedger = await getCharge(request, admin, partnerCharge.id)
    expect(partnerLedger.status).toBe('paid')
    expect(partnerLedger.payments).toHaveLength(1)
    expect(partnerLedger.payments[0]).toMatchObject({
      amount: 10000,
      method: 'transfer',
      receivedBy: { firstName: 'Piotr', lastName: 'Trener' },
    })
    // The entrant's status page shows the fee as paid.
    const status = await entryStatus(event.clubSlug, tokens.get(partner) as string)
    expect(status.status, status.text).toBe(200)
    expect((status.body as { fee?: unknown } | null)?.fee).toEqual({
      amount: 10000,
      currency: 'PLN',
      tier: 'partner',
      state: 'paid',
    })

    // Withdrawn for the entrant after the deadline: the charge stays open until Piotr cancels it by hand (BR-OE8).
    await withClient(async (client) => {
      await client.query(
        `update open_events_events set signup_closes_at = now() - interval '1 minute' where organization_id = $1`,
        [club.tenant.organizationId],
      )
    })
    const lateRow = await detail(idOf(late))
    const lateWithdrawn = await decideEntry(request, piotr.token, idOf(late), 'withdraw', {
      updatedAt: lateRow.updatedAt,
    })
    expect(lateWithdrawn.status, JSON.stringify(lateWithdrawn.body)).toBe(200)
    expect((await chargeOf(idOf(late))).status).toBe('open')
    const lateDetail = await detail(idOf(late))
    expect(lateDetail.fee).toMatchObject({ state: 'due', canCancel: true })
    const cancelledFee = await call<FeeAnswer>(
      request,
      'POST',
      `/api/open_events/entries/${idOf(late)}/fee/cancel`,
      piotr.token,
      { data: { updatedAt: lateDetail.updatedAt } },
    )
    expect(cancelledFee.status, JSON.stringify(cancelledFee.body)).toBe(200)
    expect(cancelledFee.body?.feeState).toBe('cancelled')
    expect((await chargeOf(idOf(late))).status).toBe('cancelled')

    // The browser: Piotr takes the standard team's fee in cash from its detail page, 375 px, en and pl.
    // `signInBrowser` ends Piotr's API tokens (lesson `sign-in-browser-ends-the-api-token`): every API read is done.
    const standardCharge = await chargeOf(idOf(standard))
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, piotr.userId, piotr.email)
    const violations: Record<string, unknown> = {}
    const ready = async (): Promise<void> => {
      await expect(page.getByTestId('open-entry-fee')).toBeVisible()
    }
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/club/open-events/entries/${idOf(standard)}`)
      await ready()
      await expect(page.getByTestId('open-entry-fee-state')).toHaveAttribute('data-fee-state', 'due')
      await expectNoPageOverflow(page, 375)
      Object.assign(violations, await scanInColorSchemes(page, testInfo, `M-OE3 fee (${locale})`, ready))
    }
    await page.getByTestId('open-entry-fee-cash').click()
    await expect(page.getByTestId('open-entry-fee-sheet')).toHaveAttribute('data-method', 'cash')
    await expect(page.getByTestId('open-entry-fee-paid-on')).toHaveValue(calendarDate())
    await page.getByTestId('open-entry-fee-confirm').click()
    await expect(page.getByTestId('open-entry-fee-state')).toHaveAttribute('data-fee-state', 'paid')
    await expect(page.getByTestId('open-entry-fee-cash')).toHaveCount(0)
    expect(violations).toEqual({})

    // The cash is in the ledger, received by Piotr, and in his held cash for the next handover (D-042).
    const standardLedger = await getCharge(request, admin, standardCharge.id)
    expect(standardLedger.status).toBe('paid')
    expect(standardLedger.payments[0]).toMatchObject({
      amount: 15000,
      method: 'cash',
      receivedBy: { firstName: 'Piotr', lastName: 'Trener' },
    })
    const held = await withClient(async (client) => {
      const { rows } = await client.query<{ amount: number; receipt_number: string | null }>(
        `select amount, receipt_number from payments_payments
          where organization_id = $1 and charge_id = $2 and method = 'cash' and collected_by_person_id = $3
            and cash_handover_id is null and deleted_at is null`,
        [club.tenant.organizationId, standardCharge.id, piotr.personId],
      )
      return rows
    })
    expect(held).toHaveLength(1)
    expect(held[0]).toMatchObject({ amount: 15000 })
    expect(held[0].receipt_number).toMatch(/^KP\/\d{4}\/\d{2}\/\d{3}$/)

    // The club event is cancelled: the child's unpaid charge is cancelled, the two paid ones stay.
    const clubEvent = await readClubEvent(request, admin, event.clubEventId)
    const cancelled = await cancelClubEvent(request, admin, event.clubEventId, 'Śnieg', clubEvent.body?.updatedAt)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    await expect.poll(async () => (await chargeOf(idOf(childLast))).status, { timeout: 30_000 }).toBe('cancelled')
    expect((await chargeOf(idOf(partner))).status).toBe('paid')
    expect((await chargeOf(idOf(standard))).status).toBe('paid')
    const paidAfter = await listEntries(request, admin, {
      clubEventId: event.clubEventId,
      tab: 'closed',
      feeState: 'paid',
    })
    expect(paidAfter.status, JSON.stringify(paidAfter.body)).toBe(200)
    expect(paidAfter.body?.items.map((item) => item.title).sort()).toEqual([partner, standard].sort())
    await expect
      .poll(() => notificationsOfType(club, 'open_events.paid_fee_after_cancel'), { timeout: 30_000 })
      .toBeGreaterThan(0)
    for (const text of ['Anna', 'Zosia', childLast, partner]) {
      expect(await notificationsMentioning(club, text), text).toBe(0)
    }
    for (const address of [mail('partner'), mail('standard'), mail('child')]) {
      expect(await awaitEmails(address, 'Event cancelled'), address).toHaveLength(1)
    }
  } finally {
    await club.cleanup()
  }
})
