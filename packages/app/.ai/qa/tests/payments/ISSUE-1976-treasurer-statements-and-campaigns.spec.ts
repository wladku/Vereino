import { expect, test } from '@playwright/test'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  calendarDate,
  call,
  createClub,
  createPerson,
} from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { getCampaign, postCampaign, transition } from '../_fixtures/orders'
import { createGuardianship } from '../_fixtures/people'
import {
  bankDecide,
  bankPayers,
  bankTransfers,
  chargeOf,
  createFee,
  generate,
  getCharge,
  importStatement,
  listCharges,
  periodFromNow,
  type BankTransferItem,
} from '../_fixtures/payments'

// ISSUE-1976 (payments spec AC-034, REQ-034, DD-33; test coverage review #1960): the treasurer handles all club
// finances, and TEST-046 proves only the fees, generation, lookups, settings and cash handovers. Here a treasurer
// without `club_admin` imports a bank statement, confirms a matched transfer (the charge is paid) and rejects
// (skips) another one (its charge stays open), then creates an order campaign, opens it and closes it. A coach makes
// the same calls and is refused each time (the control).
test.describe.configure({ timeout: 300_000 })

function byTitle(items: readonly BankTransferItem[], fragment: string): BankTransferItem {
  const found = items.find((item) => item.title.includes(fragment))
  if (!found) throw new Error(`no transfer titled "${fragment}" in ${JSON.stringify(items.map((item) => item.title))}`)
  return found
}

test('ISSUE-1976 the treasurer imports a statement, decides transfers and runs an order campaign', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1976')
  try {
    const admin = club.adminToken
    const since = calendarDate(-120)
    const today = calendarDate()
    const day = `${today.slice(8, 10)}.${today.slice(5, 7)}.${today.slice(0, 4)}`
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
    const families: Record<'lis' | 'zajac', { payer: string; ward: string }> = {
      lis: { payer: '', ward: '' },
      zajac: { payer: '', ward: '' },
    }
    for (const [key, payerName, surname, wardName] of [
      ['lis', 'Anna', 'Lis', 'Ola'],
      ['zajac', 'Celina', 'Zając', 'Tomek'],
    ] as const) {
      const payer = await createPerson(request, admin, {
        firstName: payerName,
        lastName: surname,
        birthDate: birthDateTurning(40),
      })
      const ward = await createPerson(request, admin, {
        firstName: wardName,
        lastName: surname,
        birthDate: birthDateTurning(9),
      })
      await createGuardianship(request, admin, {
        guardianPersonId: payer,
        wardPersonId: ward,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: since,
      })
      await addMembership(request, admin, { groupId: zaki, personId: ward, role: 'participant', validFrom: since })
      families[key] = { payer, ward }
    }
    const beata = await signedInStaff(request, club, { firstName: 'Beata', lastName: 'Skarbnik', role: 'treasurer' })
    const treasurer = beata.token
    const rafal = await signedInStaff(request, club, { firstName: 'Rafał', lastName: 'Trener', role: 'coach' })
    await addMembership(request, admin, { groupId: zaki, personId: rafal.personId, role: 'coach', validFrom: since })
    const coach = rafal.token

    // The treasurer holds no club administrator role.
    const account = await call<{ items?: { id: string; roles?: string[] }[] }>(
      request,
      'GET',
      `/api/auth/users?id=${beata.userId}`,
      club.superToken,
    )
    const roles = account.body?.items?.find((item) => item.id === beata.userId)?.roles ?? []
    expect([...roles].sort()).toEqual(['vereino_member', 'vereino_treasurer'])

    // One open charge of PLN 150 per family, and auto-recording off so a code match waits for the treasurer.
    const fee = await createFee(request, treasurer, {
      name: 'Żaki',
      groupId: zaki,
      period: 'monthly',
      amount: 15000,
      dueDay: 5,
      validFrom: since,
    })
    const period = periodFromNow(-1)
    expect((await generate(request, treasurer, period)).status).toBe(200)
    const charges = await listCharges(request, treasurer, `&period=${period}`)
    const lisCharge = chargeOf(charges, families.lis.ward, fee)
    const zajacCharge = chargeOf(charges, families.zajac.ward, fee)
    const settings = await call<{ updatedAt?: string | null }>(request, 'GET', '/api/payments/settings', treasurer)
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)
    const lock = settings.body?.updatedAt
    const off = await call(request, 'PUT', '/api/payments/settings', treasurer, {
      data: { autoBookBankMatches: false },
      headers: lock ? { [OPTIMISTIC_LOCK_HEADER]: lock } : {},
    })
    expect(off.status, JSON.stringify(off.body)).toBe(200)

    // The treasurer reads the payer codes and imports the statement: both transfers wait in To confirm.
    const payers = await bankPayers(request, treasurer)
    expect(payers.status, JSON.stringify(payers.body)).toBe(200)
    const lisCode = String(payers.body?.items.find((item) => item.payerPersonId === families.lis.payer)?.payerCode)
    expect(lisCode).toMatch(/^GW-[2-9A-HJ-NP-Z]{4}$/)
    const statement = [
      'Data;Kwota;Nadawca;Tytuł',
      `${day};150,00;Anna Lis;${lisCode} składka`,
      `${day};150,00;Celina Zając;Składka Tomek`,
    ].join('\n')

    // The control: a coach can neither read the queue nor import.
    expect((await bankTransfers(request, coach)).status).toBe(403)
    expect((await bankPayers(request, coach)).status).toBe(403)
    expect((await importStatement(request, coach, statement)).status).toBe(403)

    const imported = await importStatement(request, treasurer, statement)
    expect(imported.status, JSON.stringify(imported.body)).toBe(201)
    expect(imported.body).toMatchObject({ format: 'csv', total: 2, booked: 0, suggested: 2, unmatched: 0 })
    const queue = await bankTransfers(request, treasurer, '&status=suggested')
    expect(queue.status, JSON.stringify(queue.body)).toBe(200)
    const lis = byTitle(queue.body?.items ?? [], lisCode)
    expect(lis).toMatchObject({ payerPersonId: families.lis.payer, matchReason: 'code_exact', autoBooked: false })
    const zajac = byTitle(queue.body?.items ?? [], 'Składka Tomek')
    expect(zajac).toMatchObject({ payerPersonId: families.zajac.payer, status: 'suggested' })

    // The coach cannot decide either transfer.
    expect((await bankDecide(request, coach, lis.id, 'confirm', lis.updatedAt)).status).toBe(403)
    expect((await bankDecide(request, coach, zajac.id, 'ignore', zajac.updatedAt, { reason: 'other' })).status).toBe(
      403,
    )

    // The treasurer confirms the code match: the charge is paid.
    const confirmed = await bankDecide(request, treasurer, lis.id, 'confirm', lis.updatedAt)
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
    expect(confirmed.body?.status).toBe('booked')
    expect(confirmed.body?.payments?.map((line) => [line.chargeId, line.amount])).toEqual([[lisCharge.id, 15000]])
    expect((await getCharge(request, treasurer, lisCharge.id)).status).toBe('paid')

    // The treasurer rejects the surname suggestion: skipped, nothing recorded, the charge stays open.
    const rejected = await bankDecide(request, treasurer, zajac.id, 'ignore', zajac.updatedAt, { reason: 'other' })
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200)
    expect(rejected.body?.status).toBe('ignored')
    expect((await getCharge(request, treasurer, zajacCharge.id)).status).toBe('open')
    const after = await bankTransfers(request, treasurer)
    expect(after.body?.counts).toEqual({ suggested: 0, unmatched: 0, booked: 1, ignored: 1, all: 2 })

    // An order campaign: the coach is refused, the treasurer creates, opens and closes it.
    const campaignForm = {
      name: 'Strój akademii 2026/27',
      description: 'Zamawiamy stroje meczowe.',
      sectionId: academy,
      groupIds: [zaki],
      closesOn: calendarDate(14),
      paymentDueOn: calendarDate(21),
      askPrintName: false,
      askPrintNumber: false,
      supplierName: 'Sport-Tex',
      products: [{ key: 'shirt', name: 'Koszulka', sizesChild: ['128', '140'], priceChild: 6000 }],
    }
    expect((await postCampaign(request, coach, campaignForm)).status).toBe(403)
    expect((await call(request, 'GET', '/api/payments/order-campaigns', coach)).status).toBe(403)

    const created = await postCampaign(request, treasurer, campaignForm)
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    expect(created.body?.status).toBe('draft')
    const campaignId = String(created.body?.id)
    const draft = await getCampaign(request, treasurer, campaignId)
    expect(draft).toMatchObject({ status: 'draft', nextAction: 'open' })
    expect(draft.kpis).toMatchObject({ orders: 0, children: 2, missing: 2 })

    expect((await transition(request, coach, campaignId, 'open', draft.updatedAt)).status).toBe(403)
    const opened = await transition(request, treasurer, campaignId, 'open', draft.updatedAt)
    expect(opened.status, JSON.stringify(opened.body)).toBe(200)
    expect(opened.body?.status).toBe('open')

    expect((await transition(request, coach, campaignId, 'close', String(opened.body?.updatedAt))).status).toBe(403)
    const closed = await transition(request, treasurer, campaignId, 'close', String(opened.body?.updatedAt))
    expect(closed.status, JSON.stringify(closed.body)).toBe(200)
    expect(closed.body?.status).toBe('closed')
    expect((await getCampaign(request, treasurer, campaignId)).status).toBe('closed')
  } finally {
    await club.cleanup()
  }
})
