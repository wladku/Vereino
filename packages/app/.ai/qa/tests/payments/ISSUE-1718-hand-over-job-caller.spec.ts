import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { birthDateTurning, calendarDate, call, createClub, createPerson, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { getCampaign, handOverAsJob, postCampaign, seedOrder, transition } from '../_fixtures/orders'

// ISSUE-1718: `payments.orders.hand_over` accepts a server-only job caller (`jobCommandContext`: no session, the
// system actor; grant `system_job`), so a subscriber or job can record a hand-over confirmed elsewhere in the club.
// A delivered kit campaign of group Żaki (Orliki is outside it), Jaś and Ada in Żaki, Ola in no group of it:
// - as a job, Jaś's unpaid kit still needs the confirmation (409), then is handed over with nobody recorded as the
//   person who handed it over, and a second hand-over is refused (409 `order_already_handed_over`);
// - as a job, Ada's kit with the group Orliki and Ola's kit (not a participant) are refused (403 `charge_out_of_scope`);
// - a job of club B never reaches club A's order (404);
// - the session path is unchanged: the club administrator hands Ada's kit over through the route.
test.describe.configure({ timeout: 420_000 })

async function deliver(request: APIRequestContext, club: Club, campaignId: string) {
  let lock = (await getCampaign(request, club.adminToken, campaignId)).updatedAt
  for (const action of ['close', 'mark-ordered', 'mark-delivered']) {
    const moved = await transition(request, club.adminToken, campaignId, action, lock)
    expect(moved.status, `${action} ${JSON.stringify(moved.body)}`).toBe(200)
    lock = String(moved.body?.updatedAt)
  }
}

async function handedOver(orderId: string) {
  const result = await withClient((client) =>
    client.query<{ handed_over_at: Date | null; handed_over_by_person_id: string | null }>(
      'select handed_over_at, handed_over_by_person_id from payments_orders where id = $1',
      [orderId],
    ),
  )
  return result.rows[0]
}

test('ISSUE-1718 payments.orders.hand_over accepts a job caller and keeps its group and participant checks', async ({
  request,
}) => {
  test.setTimeout(420_000)
  const clubA = await createClub(request, 'issue-1718-a')
  const clubB = await createClub(request, 'issue-1718-b')
  try {
    const admin = clubA.adminToken
    const scopeA = { tenantId: clubA.tenant.tenantId, organizationId: clubA.tenant.organizationId }
    const scopeB = { tenantId: clubB.tenant.tenantId, organizationId: clubB.tenant.organizationId }
    const since = calendarDate(-30)
    const section = await createStructure(request, admin, 'sections', { name: 'Akademia 1718' })
    const zaki = await createGroup(request, admin, { sectionId: section, name: 'Żaki 1718', kind: 'team' })
    const orliki = await createGroup(request, admin, { sectionId: section, name: 'Orliki 1718', kind: 'team' })
    const created = await postCampaign(request, admin, {
      name: 'Stroje 1718',
      sectionId: section,
      groupIds: [zaki],
      closesOn: calendarDate(14),
      paymentDueOn: calendarDate(21),
      open: true,
      products: [{ key: 'shirt', name: 'Koszulka', sizesChild: ['116', '128'], priceChild: 6000 }],
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const campaign = await getCampaign(request, admin, String(created.body?.id))
    const shirt = campaign.products[0].id
    const person = (firstName: string, age: number) =>
      createPerson(request, admin, { firstName, lastName: 'Kit', birthDate: birthDateTurning(age) })
    const kasia = await person('Kasia', 38)
    const [jas, ada, ola] = [await person('Jaś', 8), await person('Ada', 9), await person('Ola', 9)]
    for (const child of [jas, ada]) {
      await addMembership(request, admin, { groupId: zaki, personId: child, role: 'participant', validFrom: since })
    }
    await addMembership(request, admin, { groupId: orliki, personId: ada, role: 'participant', validFrom: since })
    const order = (participantPersonId: string) =>
      seedOrder(scopeA, {
        campaignId: campaign.id,
        participantPersonId,
        orderedByPersonId: kasia,
        paymentDueOn: calendarDate(21),
        lines: [{ productId: shirt, size: '116', unitPrice: 6000 }],
      })
    const jasOrder = await order(jas)
    const adaOrder = await order(ada)
    const olaOrder = await order(ola)
    await deliver(request, clubA, campaign.id)

    const [unconfirmed, confirmed, again, wrongGroup, notParticipant] = handOverAsJob(scopeA, [
      { id: jasOrder.orderId, groupId: zaki },
      { id: jasOrder.orderId, groupId: zaki, confirmUnpaid: true },
      { id: jasOrder.orderId, groupId: zaki, confirmUnpaid: true },
      { id: adaOrder.orderId, groupId: orliki, confirmUnpaid: true },
      { id: olaOrder.orderId, groupId: zaki, confirmUnpaid: true },
    ])
    expect(unconfirmed).toMatchObject({ ok: false, status: 409, code: 'order_unpaid_confirm_required' })
    expect(confirmed).toEqual({ ok: true, status: 200, code: null, unpaid: true })
    expect(again).toMatchObject({ ok: false, status: 409, code: 'order_already_handed_over' })
    expect(wrongGroup).toMatchObject({ ok: false, status: 403, code: 'charge_out_of_scope' })
    expect(notParticipant).toMatchObject({ ok: false, status: 403, code: 'charge_out_of_scope' })

    const jasRow = await handedOver(jasOrder.orderId)
    expect(jasRow.handed_over_at).not.toBeNull()
    expect(jasRow.handed_over_by_person_id).toBeNull()
    expect((await handedOver(adaOrder.orderId)).handed_over_at).toBeNull()
    expect((await handedOver(olaOrder.orderId)).handed_over_at).toBeNull()

    // A job of another club answers like an unknown order and changes nothing.
    const [foreign] = handOverAsJob(scopeB, [{ id: adaOrder.orderId, groupId: zaki, confirmUnpaid: true }])
    expect(foreign).toMatchObject({ ok: false, status: 404 })
    expect((await handedOver(adaOrder.orderId)).handed_over_at).toBeNull()

    // The session path is unchanged.
    const bySession = await call<{ code?: string; unpaid?: boolean }>(
      request,
      'POST',
      `/api/payments/orders/${adaOrder.orderId}/hand-over`,
      admin,
      { data: { groupId: zaki, confirmUnpaid: true } },
    )
    expect(bySession.status, JSON.stringify(bySession.body)).toBe(200)
    expect(bySession.body?.unpaid).toBe(true)
    expect((await handedOver(adaOrder.orderId)).handed_over_at).not.toBeNull()
  } finally {
    await clubB.cleanup()
    await clubA.cleanup()
  }
})
