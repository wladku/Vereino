import { expect, test, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { OPTIMISTIC_LOCK_HEADER, birthDateTurning, calendarDate, createPerson } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { awaitEmails } from '../_fixtures/communication'
import { publicCall } from '../_fixtures/declaration-links'
import { addMembership, createGroup } from '../_fixtures/groups'
import { uniqueAddress } from '../_fixtures/messaging'
import { postCampaign } from '../_fixtures/orders'
import { createGuardianship } from '../_fixtures/people'
import {
  createCliClub,
  markCounted,
  operatorSession,
  pilotOf,
  pilotWrite,
  removeCliClub,
  runPilotDaily,
  signInWithNewPassword,
  startEndingIn,
  type CliClub,
} from '../_fixtures/pilot-register'
import { publish } from '../_fixtures/publication'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1282 (pilot register spec REQ-PR12; follow-up of #1233 / #1255): a personal order link places no order in a
// club made read-only by its lapsed pilot. A counted club past its pilot without a decision; a guardian without an
// account guards Ola and Kuba (Żaki) and gets an order link for the kit campaign. Before the lapse (the daily job with
// the switch off) the link orders for Ola. With the switch on, at read-only: a new order for Kuba, a change and a
// cancellation of Ola's order all answer 403 `club_unavailable` and store nothing; the link page still opens and, at
// 375 px in English and in Polish, says the club takes no orders instead of the generic failure. Due for deletion
// refuses the same way; marking the club paid lets the link order again.
test.describe.configure({ timeout: 600_000 })

const ZONE = 'Europe/Warsaw'
const ON = { VEREINO_PILOT_LAPSE_RULE: 'on' }

type LinkForm = {
  products: { id: string; name: string }[]
  orders: { id: string; participantPersonId: string; updatedAt: string }[]
}

async function setLapseStart(pilotId: string, startedOn: string): Promise<void> {
  await withClient(async (client) => {
    await client.query(`update pilot_register_pilots set lapse_started_on = $2 where id = $1`, [pilotId, startedOn])
  })
}

async function storedOrders(campaignId: string): Promise<{ count: number; latest: string | null }> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string; latest: Date | null }>(
      `select count(*) filter (where status = 'submitted' and deleted_at is null) as count, max(updated_at) as latest
         from payments_orders where campaign_id = $1`,
      [campaignId],
    )
    const row = result.rows[0]
    return { count: Number(row?.count ?? 0), latest: row?.latest ? row.latest.toISOString() : null }
  })
}

function expectUnavailable(answer: { status: number; text: string; body: Record<string, unknown> | null }): void {
  expect(answer.status, answer.text).toBe(403)
  expect(answer.body?.code).toBe('club_unavailable')
}

/** The link page at 375 px in `locale`: picks Kuba, answers the shirt and submits; the refusal is shown, not stored. */
async function submitOnPhone(page: Page, href: string, kuba: string, shirtId: string, locale: 'en' | 'pl') {
  await page.context().clearCookies()
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(href)
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
  await page.goto(`${href}?child=${encodeURIComponent(kuba)}`)
  await expect(page.getByTestId('order-form')).toBeVisible()
  await page.getByTestId(`order-product-${shirtId}`).click()
  // A child-only product names its price with the size ("128 — PLN 60.00").
  await page.getByRole('option').filter({ hasText: '128' }).click()
  await page.getByTestId('order-phone').fill('600 300 400')
  await page.getByTestId('order-submit').click()
  const error = page.getByTestId('order-error')
  await expect(error).toBeVisible()
  await expect(error).toHaveText(uiTextIn(locale, 'payments.orders.link.unavailable'))
  await expect(page.getByTestId('order-summary')).toHaveCount(0)
  await expectNoPageOverflow(page)
}

test('ISSUE-1282 an order link places no order in a club made read-only by its lapsed pilot', async ({
  request,
  page,
}, testInfo) => {
  const { token: operator } = await operatorSession(request)
  let club: CliClub | null = null
  try {
    club = createCliClub('i1282')
    const counted = await markCounted(request, operator, await pilotOf(request, operator, club.slug))
    const today = calendarDate(0, ZONE)
    const past = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: counted.updatedAt,
      startDate: startEndingIn(today, -10, -3),
      lengthMonths: 1,
      status: 'deciding',
      reason: 'pilot ended for the test',
    })
    expect(past.status, JSON.stringify(past.body)).toBe(200)
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    await publish(request, admin.token, club.slug, [])

    // The campaign of Żaki; Piotr (no account) guards Ola and Kuba.
    const since = calendarDate(-60, ZONE)
    const section = await createStructure(request, admin.token, 'sections', { name: 'Akademia piłkarska' })
    const zaki = await createGroup(request, admin.token, { sectionId: section, name: 'Żaki', kind: 'team' })
    const piotrEmail = uniqueAddress('i1282-piotr')
    const piotr = await createPerson(request, admin.token, {
      firstName: 'Piotr',
      lastName: 'Opiekun',
      birthDate: birthDateTurning(40),
      email: piotrEmail,
    })
    const ward = async (firstName: string) => {
      const id = await createPerson(request, admin.token, {
        firstName,
        lastName: 'Opiekun',
        birthDate: birthDateTurning(9),
      })
      await createGuardianship(request, admin.token, {
        guardianPersonId: piotr,
        wardPersonId: id,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: since,
      })
      await addMembership(request, admin.token, { groupId: zaki, personId: id, role: 'participant', validFrom: since })
      return id
    }
    const ola = await ward('Ola')
    const kuba = await ward('Kuba')
    const campaignName = `Stroje I1282 ${club.slug}`
    const created = await postCampaign(request, admin.token, {
      name: campaignName,
      sectionId: section,
      groupIds: [zaki],
      closesOn: calendarDate(14, ZONE),
      paymentDueOn: calendarDate(21, ZONE),
      open: true,
      products: [
        { key: 'shirt', name: 'Koszulka', sizesChild: ['116', '128'], priceChild: 6000, requiredAnswer: true },
      ],
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const campaignId = String(created.body?.id)
    const requested = await publicCall('POST', `/api/payments/public/order-campaigns/${campaignId}/link-request`, {
      email: piotrEmail,
      clubSlug: club.slug,
    })
    expect(requested.status, requested.text).toBe(202)
    const [mail] = await awaitEmails(piotrEmail, campaignName)
    const href = mail.links.find((link) => link.includes('/club/o/')) as string
    expect(href, JSON.stringify(mail.links)).toBeTruthy()
    const token = decodeURIComponent(new URL(href).pathname.split('/').pop() ?? '')
    const linkApi = `/api/payments/order-links/${encodeURIComponent(token)}`
    const linkForm = async (): Promise<LinkForm> => {
      const answer = await publicCall('GET', linkApi)
      expect(answer.status, answer.text).toBe(200)
      return answer.body as unknown as LinkForm
    }
    const shirtId = (await linkForm()).products.find((product) => product.name === 'Koszulka')?.id as string
    const answers = (participantPersonId: string, size: string) => ({
      participantPersonId,
      setSelected: false,
      choices: { [shirtId]: size },
      contactEmail: piotrEmail,
      contactPhone: '600 300 400',
    })

    // Before the lapse (the job's switch off): the link orders for Ola.
    expect(runPilotDaily(club).lapse).toMatchObject({ done: false, skipped: 'switch_off' })
    const olaOrder = await publicCall('POST', `${linkApi}/orders`, answers(ola, '116'))
    expect(olaOrder.status, olaOrder.text).toBe(201)

    // Read-only: no new order, no change, no cancellation; nothing stored.
    expect(runPilotDaily(club, ON).lapse).toMatchObject({ done: true, stage: 'grace' })
    await setLapseStart(counted.id, calendarDate(-15, ZONE))
    expect(runPilotDaily(club, ON).lapse).toMatchObject({ done: true, stage: 'read_only' })
    const before = await storedOrders(campaignId)
    expect(before.count).toBe(1)
    expectUnavailable(await publicCall('POST', `${linkApi}/orders`, answers(kuba, '128')))
    const stored = (await linkForm()).orders.find((order) => order.participantPersonId === ola)
    if (!stored) throw new Error("[test] Ola's order is not on the link page")
    const lock = { [OPTIMISTIC_LOCK_HEADER]: stored.updatedAt }
    expectUnavailable(
      await publicCall(
        'POST',
        `${linkApi}/orders`,
        { ...answers(ola, '128'), id: stored.id, participantPersonId: undefined },
        lock,
      ),
    )
    expectUnavailable(await publicCall('POST', `${linkApi}/orders/${stored.id}/cancel`, {}, lock))
    expect(await storedOrders(campaignId)).toEqual(before)

    // The page: the refusal says the club takes no orders, in English and in Polish, at 375 px.
    await submitOnPhone(page, new URL(href).pathname, kuba, shirtId, 'en')
    await testInfo.attach('i1282-order-link-unavailable-375-en', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
    await submitOnPhone(page, new URL(href).pathname, kuba, shirtId, 'pl')
    await testInfo.attach('i1282-order-link-unavailable-375-pl', {
      body: await page.screenshot(),
      contentType: 'image/png',
    })
    expect(await storedOrders(campaignId)).toEqual(before)

    // Due for deletion: refused the same way.
    await setLapseStart(counted.id, calendarDate(-105, ZONE))
    expect(runPilotDaily(club, ON).lapse).toMatchObject({ done: true, stage: 'due_for_deletion' })
    expectUnavailable(await publicCall('POST', `${linkApi}/orders`, answers(kuba, '128')))
    expect(await storedOrders(campaignId)).toEqual(before)

    // Paid: the lapse is cleared and the link orders again.
    const unpaid = await pilotOf(request, operator, club.slug)
    const paid = await pilotWrite(request, operator, counted.id, 'mark-paid', {
      updatedAt: unpaid.updatedAt,
      firstPaidMonth: `${today.slice(0, 8)}01`,
      agreedTierLabel: 'S',
    })
    expect(paid.status, JSON.stringify(paid.body)).toBe(200)
    const kubaOrder = await publicCall('POST', `${linkApi}/orders`, answers(kuba, '128'))
    expect(kubaOrder.status, kubaOrder.text).toBe(201)
    expect((await storedOrders(campaignId)).count).toBe(2)
  } finally {
    if (club) await removeCliClub(request, club)
  }
})
