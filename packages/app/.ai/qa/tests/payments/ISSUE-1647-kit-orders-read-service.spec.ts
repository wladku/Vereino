import { expect, test, type APIRequestContext } from '@playwright/test'
import { birthDateTurning, calendarDate, call, createClub, createPerson, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { getCampaign, kitOrdersInProbe, postCampaign, seedOrder, transition } from '../_fixtures/orders'
import { getCharge, recordPayment } from '../_fixtures/payments'

// ISSUE-1647: the generic DI read service `payments.kitOrders`, called the way an optional module resolves it (a probe
// process; the service has no route). Two clubs, each with a delivered kit campaign:
// - club A's delivered campaign returns its submitted orders not handed over: the member, `paid` (Jaś paid in full,
//   Ada not), the lines with the set's sizes, the single product's size and the print name and number; Ola's kit,
//   handed over through `payments.orders.hand_over`, is left out;
// - club B's campaign id read in club A's scope returns nothing, while club B reads its own order;
// - a campaign before the delivery, a malformed id and an unsupported filter return nothing;
// - `payments.orders.hand_over` behaves as before: Ada's unpaid kit still needs the confirmation (409).
test.describe.configure({ timeout: 420_000 })

type Campaign = { id: string; shirt: string; shorts: string; kit: string }

async function kitCampaign(
  request: APIRequestContext,
  club: Club,
  label: string,
): Promise<Campaign & { group: string }> {
  const admin = club.adminToken
  const section = await createStructure(request, admin, 'sections', { name: `Akademia ${label}` })
  const group = await createGroup(request, admin, { sectionId: section, name: `Żaki ${label}`, kind: 'team' })
  const created = await postCampaign(request, admin, {
    name: `Stroje ${label}`,
    sectionId: section,
    groupIds: [group],
    closesOn: calendarDate(14),
    paymentDueOn: calendarDate(21),
    askPrintName: true,
    askPrintNumber: true,
    open: true,
    products: [
      { key: 'shirt', name: 'Koszulka', sizesChild: ['116', '128'], priceChild: 6000 },
      { key: 'shorts', name: 'Spodenki', sizesChild: ['116', '128'], priceChild: 4000 },
      { key: 'kit', name: 'Komplet', kind: 'set', componentKeys: ['shirt', 'shorts'], priceChild: 9000 },
    ],
  })
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const detail = await getCampaign(request, admin, String(created.body?.id))
  const byName = (name: string) => String(detail.products.find((product) => product.name === name)?.id)
  return { id: detail.id, shirt: byName('Koszulka'), shorts: byName('Spodenki'), kit: byName('Komplet'), group }
}

async function deliver(request: APIRequestContext, club: Club, campaignId: string) {
  let lock = (await getCampaign(request, club.adminToken, campaignId)).updatedAt
  for (const action of ['close', 'mark-ordered', 'mark-delivered']) {
    const moved = await transition(request, club.adminToken, campaignId, action, lock)
    expect(moved.status, `${action} ${JSON.stringify(moved.body)}`).toBe(200)
    lock = String(moved.body?.updatedAt)
  }
}

test('ISSUE-1647 payments.kitOrders reads the delivered orders of a kit campaign in the caller club only', async ({
  request,
}) => {
  test.setTimeout(420_000)
  const clubA = await createClub(request, 'issue-1647-a')
  const clubB = await createClub(request, 'issue-1647-b')
  try {
    const admin = clubA.adminToken
    const scopeA = { tenantId: clubA.tenant.tenantId, organizationId: clubA.tenant.organizationId }
    const scopeB = { tenantId: clubB.tenant.tenantId, organizationId: clubB.tenant.organizationId }
    const since = calendarDate(-30)
    const person = (club: Club, firstName: string, age: number) =>
      createPerson(request, club.adminToken, { firstName, lastName: 'Kit', birthDate: birthDateTurning(age) })

    // Club A: a delivered campaign with three orders and a second campaign still collecting.
    const delivered = await kitCampaign(request, clubA, 'A')
    const collecting = await kitCampaign(request, clubA, 'A2')
    const kasia = await person(clubA, 'Kasia', 38)
    const [jas, ada, ola] = [
      await person(clubA, 'Jaś', 8),
      await person(clubA, 'Ada', 9),
      await person(clubA, 'Ola', 9),
    ]
    for (const child of [jas, ada, ola]) {
      await addMembership(request, admin, {
        groupId: delivered.group,
        personId: child,
        role: 'participant',
        validFrom: since,
      })
    }
    const order = (campaign: Campaign, participantPersonId: string, extra: Partial<Parameters<typeof seedOrder>[1]>) =>
      seedOrder(scopeA, {
        campaignId: campaign.id,
        participantPersonId,
        orderedByPersonId: kasia,
        paymentDueOn: calendarDate(21),
        lines: [],
        ...extra,
      })
    const jasOrder = await order(delivered, jas, {
      printName: 'JAŚ',
      printNumber: 7,
      lines: [
        {
          productId: delivered.kit,
          componentSizes: { [delivered.shirt]: '128', [delivered.shorts]: '116' },
          unitPrice: 9000,
        },
      ],
    })
    const adaOrder = await order(delivered, ada, {
      lines: [{ productId: delivered.shirt, size: '116', unitPrice: 6000 }],
    })
    const olaOrder = await order(delivered, ola, {
      lines: [{ productId: delivered.shirt, size: '128', unitPrice: 6000 }],
    })
    await order(collecting, jas, { lines: [{ productId: collecting.shirt, size: '128', unitPrice: 6000 }] })
    const jasCharge = await getCharge(request, admin, jasOrder.chargeId)
    const paid = await recordPayment(request, admin, jasCharge.id, jasCharge.updatedAt, {
      amount: 9000,
      method: 'cash',
      paidOn: calendarDate(),
    })
    expect(paid.status, JSON.stringify(paid.body)).toBe(201)
    await deliver(request, clubA, delivered.id)

    // `payments.orders.hand_over` is unchanged: Ada's unpaid kit needs the confirmation, Ola's goes with it.
    const handOver = (orderId: string, confirmUnpaid: boolean) =>
      call<{ code?: string }>(request, 'POST', `/api/payments/orders/${orderId}/hand-over`, admin, {
        data: { groupId: delivered.group, confirmUnpaid },
      })
    const unconfirmed = await handOver(adaOrder.orderId, false)
    expect(unconfirmed.status, JSON.stringify(unconfirmed.body)).toBe(409)
    expect(unconfirmed.body?.code).toBe('order_unpaid_confirm_required')
    const handed = await handOver(olaOrder.orderId, true)
    expect(handed.status, JSON.stringify(handed.body)).toBe(200)

    // Club B: its own delivered campaign with one order.
    const campaignB = await kitCampaign(request, clubB, 'B')
    const childB = await person(clubB, 'Bartek', 9)
    const orderB = await seedOrder(scopeB, {
      campaignId: campaignB.id,
      participantPersonId: childB,
      orderedByPersonId: childB,
      paymentDueOn: calendarDate(21),
      lines: [{ productId: campaignB.shirt, size: '116', unitPrice: 6000 }],
    })
    await deliver(request, clubB, campaignB.id)

    const probe = kitOrdersInProbe([
      { scope: scopeA, input: { campaignId: delivered.id, status: 'delivered' } },
      { scope: scopeA, input: { campaignId: campaignB.id } },
      { scope: scopeB, input: { campaignId: campaignB.id } },
      { scope: scopeA, input: { campaignId: collecting.id } },
      { scope: scopeA, input: { campaignId: 'not-a-uuid' } },
      { scope: scopeA, input: { campaignId: delivered.id, status: 'handed_over' } },
    ])
    expect(probe.registered).toBe(true)
    const [ownDelivered, crossClub, clubBOwn, beforeDelivery, malformed, unsupported] = probe.results

    expect(ownDelivered.campaignId).toBe(delivered.id)
    const byOrder = new Map(ownDelivered.items.map((item) => [item.orderId, item]))
    expect([...byOrder.keys()].sort()).toEqual([jasOrder.orderId, adaOrder.orderId].sort())
    expect(byOrder.get(jasOrder.orderId)).toEqual({
      orderId: jasOrder.orderId,
      personId: jas,
      paid: true,
      handedOverAt: null,
      lines: [
        {
          lineId: expect.any(String),
          productId: delivered.kit,
          productName: 'Komplet',
          size: null,
          components: [
            { productId: delivered.shirt, productName: 'Koszulka', size: '128' },
            { productId: delivered.shorts, productName: 'Spodenki', size: '116' },
          ],
          printName: 'JAŚ',
          printNumber: 7,
          quantity: 1,
        },
      ],
    })
    expect(byOrder.get(adaOrder.orderId)).toMatchObject({
      personId: ada,
      paid: false,
      handedOverAt: null,
      lines: [
        { productName: 'Koszulka', size: '116', components: [], printName: null, printNumber: null, quantity: 1 },
      ],
    })
    // No prices, payer details or contact data leave the service.
    expect(JSON.stringify(ownDelivered)).not.toMatch(/unitPrice|amount|payer|contact|email|chargeId/i)

    expect(crossClub.items).toEqual([])
    expect(clubBOwn.items.map((item) => item.orderId)).toEqual([orderB.orderId])
    expect(beforeDelivery.items).toEqual([])
    expect(malformed.items).toEqual([])
    expect(unsupported.items).toEqual([])
  } finally {
    await clubB.cleanup()
    await clubA.cleanup()
  }
})
