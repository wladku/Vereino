import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { birthDateTurning, calendarDate, call, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { awaitEmails } from '../_fixtures/communication'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { uniqueAddress } from '../_fixtures/messaging'
import { createGuardianship } from '../_fixtures/people'
import { createFee, generate, periodFromNow, type CodedBody } from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1799: "Send reminder" on the coach's payments page (M-18) says why a payer got nothing. Ola's only payer, Ewa,
// has neither an e-mail address nor an account: the group view lists her among the unreachable payers, the page names
// her and disables the button, and the route answers `sent: 0, unreachable: 1`. Adam's payer, Piotr, has an address:
// the view lists nobody, the reminder reaches him by e-mail and the toast says it was sent to one payer.
test.describe.configure({ timeout: 240_000 })

type RemindBody = CodedBody & {
  charges?: number
  recipients?: number
  sent?: number
  withoutEmail?: number
  unreachable?: number
}

type GroupView = CodedBody & { children?: { personId: string; unreachablePayerIds: string[] }[] }

test('ISSUE-1799 payment reminder names payers it cannot reach', async ({ page, request }) => {
  test.setTimeout(240_000)
  const club = await createClub(request, 'issue-1799')
  try {
    const admin = club.adminToken
    const since = calendarDate(-120)
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia' })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })

    const piotrEmail = uniqueAddress('piotr-1799')
    const piotr = await createPerson(request, admin, {
      firstName: 'Piotr',
      lastName: 'Kowal',
      birthDate: birthDateTurning(41),
      email: piotrEmail,
    })
    const ewa = await createPerson(request, admin, {
      firstName: 'Ewa',
      lastName: 'Bezmaila',
      birthDate: birthDateTurning(39),
    })
    const adam = await createPerson(request, admin, {
      firstName: 'Adam',
      lastName: 'Kowal',
      birthDate: birthDateTurning(9),
    })
    const ola = await createPerson(request, admin, {
      firstName: 'Ola',
      lastName: 'Bezmaila',
      birthDate: birthDateTurning(9),
    })
    for (const [ward, guardian] of [
      [adam, piotr],
      [ola, ewa],
    ] as const) {
      await createGuardianship(request, admin, {
        guardianPersonId: guardian,
        wardPersonId: ward,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: since,
      })
      await addMembership(request, admin, { groupId: zaki, personId: ward, role: 'participant', validFrom: since })
    }
    await createFee(request, admin, {
      name: 'Żaki',
      groupId: zaki,
      period: 'monthly',
      amount: 15000,
      dueDay: 28,
      validFrom: since,
    })
    // Last month's fee is overdue for both children.
    expect((await generate(request, admin, periodFromNow(-1))).status).toBe(200)

    const coach = await signedInStaff(request, club, { firstName: 'Marek', lastName: 'Trener', role: 'coach' })
    await addMembership(request, admin, { groupId: zaki, personId: coach.personId, role: 'coach', validFrom: since })

    const viewed = await call<GroupView>(request, 'GET', `/api/payments/group-charges?groupId=${zaki}`, coach.token)
    expect(viewed.status, JSON.stringify(viewed.body)).toBe(200)
    const unreachableOf = (personId: string) =>
      viewed.body?.children?.find((child) => child.personId === personId)?.unreachablePayerIds
    expect(unreachableOf(ola)).toEqual([ewa])
    expect(unreachableOf(adam)).toEqual([])

    const remind = (participantPersonId: string) =>
      call<RemindBody>(request, 'POST', '/api/payments/group-charges/remind', coach.token, {
        data: { groupId: zaki, participantPersonId },
      })
    const missed = await remind(ola)
    expect(missed.status, JSON.stringify(missed.body)).toBe(200)
    expect(missed.body).toMatchObject({ charges: 1, recipients: 0, sent: 0, withoutEmail: 0, unreachable: 1 })

    // M-18: Ola's card names Ewa and offers no reminder; Adam's card sends one and says so.
    page.setDefaultTimeout(30_000)
    const password = await signInBrowser(page, request, club, coach.userId, coach.email)
    coach.token = await getAuthToken(request, coach.email, password)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/coach/payments?groupId=${zaki}`)
    const olaCard = page.locator(`[data-testid="coach-child"][data-person-id="${ola}"]`)
    const adamCard = page.locator(`[data-testid="coach-child"][data-person-id="${adam}"]`)
    await expect(olaCard.getByTestId('coach-remind-unreachable')).toHaveText(
      uiText('payments.coach.remind.hintNobody', { exact: true, params: { names: 'Ewa Bezmaila' } }),
    )
    await expect(olaCard.getByTestId('coach-remind')).toBeDisabled()
    await expect(adamCard.getByTestId('coach-remind-unreachable')).toHaveCount(0)
    await adamCard.getByTestId('coach-remind').click()
    await expect(
      page.getByText(uiText('payments.coach.remind.sent', { exact: true, params: { count: '1' } })),
    ).toBeVisible()
    const [reminder] = await awaitEmails(piotrEmail, 'Adam')
    expect(reminder?.text).toContain('Żaki')
  } finally {
    await club.cleanup()
  }
})
