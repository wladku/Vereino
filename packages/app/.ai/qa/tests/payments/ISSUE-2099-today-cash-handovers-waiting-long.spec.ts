import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { birthDateTurning, calendarDate, call, createClub, createPerson, type Club } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import { chargeOf, createFee, generate, listCharges, periodFromNow, type CodedBody } from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-2099 (P46 of the gap analysis round 4; D-042's dashboard point, owner decision of 2026-12-28): the Today row
// "Handovers to confirm" also says how many pending handovers have waited more than 3 days, the threshold of the
// reminder (#2053). In KS Victoria coach Rafał sends two cash handovers that the treasurer Beata has not confirmed:
// - just sent: the row reads as before ("Waiting: 2 · …") and shows no waiting-long line;
// - one sent three days less an hour ago: still no line (the reminder's boundary);
// - one sent three days and an hour ago: "1 waiting more than 3 days", in en and pl.
// The sending time is moved back in the database: the row reads the handovers' `sentAt`, no job or route is involved.
test.describe.configure({ timeout: 300_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

type Held = CodedBody & { held?: { paymentId: string }[] }
type Sent = CodedBody & { id?: string; status?: string }

async function backdateSent(club: Club, handoverId: string, sentAt: Date): Promise<void> {
  await withClient(async (client) => {
    const { rowCount } = await client.query(
      `update payments_cash_handovers set sent_at = $1
        where id = $2 and tenant_id = $3 and organization_id = $4 and status = 'pending'`,
      [sentAt.toISOString(), handoverId, club.tenant.tenantId, club.tenant.organizationId],
    )
    expect(rowCount).toBe(1)
  })
}

test('ISSUE-2099 Today shows the cash handovers waiting more than three days', async ({ page, request }) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-2099')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const since = calendarDate(-120)
    const openToday = async (locale: 'en' | 'pl') => {
      expect((await updateClubSettings(request, admin, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
      await page.goto('/club')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByTestId('club-tile-cash-handovers-state')).toHaveText(
        uiText('payments.cashHandovers.tile.state', { params: { count: '2' } }),
      )
    }

    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
    const parent = await createPerson(request, admin, {
      firstName: 'Ewa',
      lastName: 'Czekająca',
      birthDate: birthDateTurning(40),
    })
    const children: string[] = []
    for (const firstName of ['Ola', 'Ela']) {
      const child = await createPerson(request, admin, {
        firstName,
        lastName: 'Czekająca',
        birthDate: birthDateTurning(9),
      })
      await createGuardianship(request, admin, {
        guardianPersonId: parent,
        wardPersonId: child,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: since,
      })
      await addMembership(request, admin, { groupId: zaki, personId: child, role: 'participant', validFrom: since })
      children.push(child)
    }
    const fee = await createFee(request, admin, {
      name: 'Żaki',
      groupId: zaki,
      period: 'monthly',
      amount: 10000,
      dueDay: 28,
      validFrom: since,
    })
    const period = periodFromNow(0)
    expect((await generate(request, admin, period)).status).toBe(200)
    const charges = await listCharges(request, admin, `&period=${period}`)
    const rafal = await signedInStaff(request, club, { firstName: 'Rafał', lastName: 'Trener', role: 'coach' })
    await addMembership(request, admin, { groupId: zaki, personId: rafal.personId, role: 'coach', validFrom: since })
    const beata = await signedInStaff(request, club, { firstName: 'Beata', lastName: 'Skarbnik', role: 'treasurer' })
    for (const child of children) {
      const charge = chargeOf(charges, child, fee)
      const taken = await call<CodedBody>(request, 'POST', '/api/payments/group-charges/cash', rafal.token, {
        data: { groupId: zaki, participantPersonId: child, chargeIds: [charge.id], amount: 10000, paidOn: today },
      })
      expect(taken.status, JSON.stringify(taken.body)).toBe(201)
    }
    const held = await call<Held>(request, 'GET', '/api/payments/my-cash-handovers', rafal.token)
    expect(held.status, JSON.stringify(held.body)).toBe(200)
    const handoverIds: string[] = []
    for (const payment of held.body?.held ?? []) {
      const sent = await call<Sent>(request, 'POST', '/api/payments/my-cash-handovers', rafal.token, {
        data: { paymentIds: [payment.paymentId] },
      })
      expect(sent.status, JSON.stringify(sent.body)).toBe(201)
      expect(sent.body?.status).toBe('pending')
      handoverIds.push(String(sent.body?.id))
    }
    expect(handoverIds).toHaveLength(2)
    const [older, newer] = handoverIds

    await signInBrowser(page, request, club, beata.userId, beata.email)
    const waitingLong = page.getByTestId('club-tile-cash-handovers-waiting-long')

    // --- Just sent: the row is as it was, with no waiting-long line ---
    await openToday('en')
    await expect(waitingLong).toHaveCount(0)

    // --- Three days less an hour: not yet (the reminder's boundary) ---
    const now = Date.now()
    await backdateSent(club, newer, new Date(now - 3 * DAY_MS + HOUR_MS))
    await openToday('en')
    await expect(waitingLong).toHaveCount(0)

    // --- Three days and an hour: one waits more than three days, in both languages ---
    await backdateSent(club, older, new Date(now - 3 * DAY_MS - HOUR_MS))
    for (const locale of ['en', 'pl'] as const) {
      await openToday(locale)
      await expect(waitingLong, locale).toHaveText(
        uiText('payments.cashHandovers.tile.overdue', { params: { count: '1', days: '3' }, exact: true }),
      )
    }
  } finally {
    await club.cleanup()
  }
})
