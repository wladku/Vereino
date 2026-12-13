import { expect, test } from '@playwright/test'
import { birthDateTurning, calendarDate, createClub, createPerson, createStaff } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { createActivity } from '../_fixtures/activities'
import { updateClubSettings } from '../_fixtures/members'
import { createGuardianship } from '../_fixtures/people'
import { chargeOf, createFee, generate, listCharges, periodFromNow } from '../_fixtures/payments'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1533 (follow-up of #1466 / PR #1476): on `/club/payments` (M-08) a one-off charge (a camp, `period_label`
// `one_off`) names its period with the catalog's "One-off" / "Jednorazowo" (`payments.fees.period.one_off`, as the
// backend pages do), never the stored `one_off`; a monthly charge still reads as the month name. Phone width, both
// locales.
test.describe.configure({ timeout: 300_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

test('ISSUE-1533 M-08 shows a one-off charge as "One-off" in both locales at 375 px', async ({ page, request }) => {
  const club = await createClub(request, 'issue-1533')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const period = periodFromNow(1)
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const pitch = await createStructure(request, admin, 'places', {
      name: 'Boisko A',
      kind: 'pitch',
      capacityGroups: 1,
    })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
    const anna = await createStaff(request, club, {
      firstName: 'Anna',
      lastName: 'Lis',
      birthDate: birthDateTurning(41),
    })
    const kuba = await createPerson(request, admin, {
      firstName: 'Kuba',
      lastName: 'Lis',
      birthDate: birthDateTurning(8),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: anna.personId,
      wardPersonId: kuba,
      relation: 'parent',
      isPrimaryPayer: true,
      validFrom: today,
    })
    await addMembership(request, admin, { groupId: zaki, personId: kuba, role: 'participant', validFrom: today })
    const { id: campId } = await createActivity(request, admin, {
      groupId: zaki,
      name: 'Obóz zimowy',
      type: 'camp',
      placeId: pitch,
      startsOn: `${period}-15`,
      startTime: '09:00',
      endTime: '17:00',
    })
    const monthlyFee = await createFee(request, admin, {
      name: 'Żaki',
      groupId: zaki,
      period: 'monthly',
      amount: 15000,
      dueDay: 10,
      validFrom: today,
    })
    const campFee = await createFee(request, admin, {
      name: 'Obóz zimowy',
      activityId: campId,
      period: 'one_off',
      amount: 90000,
      dueDay: 1,
      validFrom: today,
    })
    const generated = await generate(request, admin, period)
    expect(generated.status, JSON.stringify(generated.body)).toBe(200)
    expect(generated.body).toMatchObject({ created: 2, payerMissing: 0 })
    const charges = await listCharges(request, admin, '')
    const camp = chargeOf(charges, kuba, campFee)
    expect(camp).toMatchObject({ periodLabel: 'one_off' })
    const monthly = chargeOf(charges, kuba, monthlyFee)

    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, anna.userId, anna.email)
    const monthDay = new Date(`${period}-15T12:00:00Z`)
    for (const locale of ['pl', 'en'] as const) {
      // A member page follows the club's default locale (the guardian has no preferred one, DD-34) and the cookie;
      // `<html lang>` proves the switch.
      expect((await updateClubSettings(request, admin, { defaultLocale: locale })).status).toBe(200)
      await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
      await page.goto('/club/payments')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      const campRow = page.locator(`[data-testid="club-charge"][data-charge-id="${camp.id}"]`)
      await expect(campRow).toContainText(uiTextIn(locale, 'payments.fees.period.one_off'))
      await expect(campRow).not.toContainText('one_off')
      // Other period labels are unchanged: the monthly charge still reads as the month name.
      const monthName = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        monthDay,
      )
      const monthlyRow = page.locator(`[data-testid="club-charge"][data-charge-id="${monthly.id}"]`)
      await expect(monthlyRow).toContainText(monthName)
    }
  } finally {
    await club.cleanup()
  }
})
