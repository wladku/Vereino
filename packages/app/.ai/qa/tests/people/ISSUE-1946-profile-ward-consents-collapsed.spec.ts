import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { birthDateTurning, calendarDate, createClub, createPerson, createStaff, signInAs } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { getMe } from '../_fixtures/members'
import { createGuardianship, setConsents } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// Issue #1946 (phone review #1903): on `/club/profile` each child's consents are collapsed to one line saying how many
// are given; a child with a consent that waits for the guardian's answer starts open and carries the "needs an answer"
// tag. The toggle is a button with `aria-expanded` that Enter and Space switch, a link to the section opens it, and the
// page at 375 px is shorter collapsed than with every child's consents open (the layout before this change).

async function pageHeight(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight)
}

test('ISSUE-1946 profile: per-child consents collapsed with a summary, open when one needs an answer', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1946-consents')
  try {
    const token = club.adminToken
    const today = calendarDate()
    const section = await createStructure(request, token, 'sections', { name: 'Akademia' })
    const group = await createGroup(request, token, { sectionId: section, name: 'Orliki 1946', kind: 'team' })
    const guardian = await createStaff(request, club, {
      firstName: 'Kasia',
      lastName: 'Zgodna',
      birthDate: birthDateTurning(40),
    })
    const settled = await createPerson(request, token, {
      firstName: 'Adam',
      lastName: 'Zgodny',
      birthDate: birthDateTurning(9),
    })
    const pending = await createPerson(request, token, {
      firstName: 'Basia',
      lastName: 'Zgodna',
      birthDate: birthDateTurning(7),
    })
    for (const ward of [settled, pending]) {
      await createGuardianship(request, token, {
        guardianPersonId: guardian.personId,
        wardPersonId: ward,
        isPrimaryPayer: true,
        validFrom: today,
      })
      await addMembership(request, token, { groupId: group, personId: ward, role: 'participant', validFrom: today })
    }

    // Adam: all three consents given by the guardian. Basia: two given, "trips" not answered yet.
    const guardianToken = await signInAs(request, club, guardian.userId, guardian.email)
    const me = await getMe(request, guardianToken)
    const linkOf = (ward: string) => me.body?.wards.find((item) => item.personId === ward)?.guardianship
    const adam = linkOf(settled)
    const adamGiven = await setConsents(
      request,
      guardianToken,
      String(adam?.id),
      { regulations: true, image: true, trips: true },
      adam?.updatedAt,
    )
    expect(adamGiven.status, JSON.stringify(adamGiven.body)).toBe(200)
    const basia = linkOf(pending)
    const basiaGiven = await setConsents(
      request,
      guardianToken,
      String(basia?.id),
      { regulations: true, image: true },
      basia?.updatedAt,
    )
    expect(basiaGiven.status, JSON.stringify(basiaGiven.body)).toBe(200)

    await signInBrowser(page, request, club, guardian.userId, guardian.email)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.goto('/club/profile')

    const wardCard = (name: string) => page.getByTestId('club-profile-ward').filter({ hasText: name })
    const adamConsents = wardCard('Adam').getByTestId('club-profile-ward-consents')
    const basiaConsents = wardCard('Basia').getByTestId('club-profile-ward-consents')
    const adamToggle = adamConsents.getByTestId('club-profile-ward-consents-toggle')
    const basiaToggle = basiaConsents.getByTestId('club-profile-ward-consents-toggle')

    // Adam's section is collapsed: "3 of 3 given", no tag, the list hidden.
    await expect(adamToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(adamConsents.getByTestId('club-profile-ward-consents-summary')).toHaveText(
      uiText('people.club.profile.wards.consentsSummary', { exact: true, params: { given: '3', total: '3' } }),
    )
    await expect(adamConsents.getByTestId('club-profile-ward-consents-needs-answer')).toHaveCount(0)
    await expect(adamConsents.getByTestId('club-consent-list')).toBeHidden()
    const listId = await adamToggle.getAttribute('aria-controls')
    expect(listId).toBeTruthy()
    await expect(adamConsents.locator(`[id="${String(listId)}"]`)).toHaveCount(1)

    // Basia's section starts open: "2 of 3 given" and "needs an answer: 1".
    await expect(basiaToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(basiaConsents.getByTestId('club-profile-ward-consents-summary')).toHaveText(
      uiText('people.club.profile.wards.consentsSummary', { exact: true, params: { given: '2', total: '3' } }),
    )
    await expect(basiaConsents.getByTestId('club-profile-ward-consents-needs-answer')).toHaveText(
      uiText('people.club.profile.wards.consentsNeedAnswer', { exact: true, params: { count: '1' } }),
    )
    await expect(basiaConsents.getByTestId('club-consent-trips')).toBeVisible()

    await expectNoPageOverflow(page, 375)
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/profile ward consents collapsed',
      async () => {
        await expect(adamToggle).toBeVisible()
      },
      { platformBaseline: true },
    )
    expect(violations).toEqual({})

    // The page height at 375 px collapsed, and with every child's consents open (the layout before #1946).
    const collapsedHeight = await pageHeight(page)

    // Keyboard: Enter opens, Space closes; `aria-expanded` follows.
    await adamToggle.focus()
    await page.keyboard.press('Enter')
    await expect(adamToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(adamConsents.getByTestId('club-consent-regulations')).toBeVisible()
    await expect(adamConsents.getByTestId('club-consent-regulations')).toContainText('Kasia Zgodna')
    const expandedHeight = await pageHeight(page)
    await page.keyboard.press(' ')
    await expect(adamToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(adamConsents.getByTestId('club-consent-list')).toBeHidden()

    const heights = `collapsed ${String(collapsedHeight)} px, all consents open ${String(expandedHeight)} px`
    testInfo.annotations.push({ type: 'profile height at 375 px', description: heights })
    console.log(`ISSUE-1946 profile height at 375 px: ${heights}`)
    expect(collapsedHeight).toBeLessThan(expandedHeight)

    // A link to the section opens it.
    await page.goto(`/club/profile#club-profile-ward-consents-${settled}`)
    await expect(wardCard('Adam').getByTestId('club-profile-ward-consents-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  } finally {
    await club.cleanup()
  }
})
