import { expect, test } from '@playwright/test'
import { cancelOccurrence, getOccurrence } from '../_fixtures/activities'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { liftsClubFor } from '../_fixtures/lifts'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1909: on a cancelled session the member session page (`/club/occurrences/{id}`) no longer contradicts its own
// "Cancelled" badge: every person of the declarations carries a neutral "Cancelled" chip instead of "Expected", the
// declaration-kind chip is gone, and the lifts section renders nothing (no invitation to share cars to it). Before the
// cancel, the same guardian on the same page sees the kind chip, the per-person state and the lifts invitation.
test.describe.configure({ timeout: 300_000 })

test('ISSUE-1909 a cancelled session shows no Expected state, no declaration kind and no lifts', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1909-cancelled-session')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, lifts.g1.userId, lifts.g1.email)

    // Planned: the kind chip, a declaration state per child and the lifts invitation (G1 has not joined lifts).
    await page.goto(`/club/occurrences/${occurrence}`)
    await expect(page.getByTestId('club-session-title')).toBeVisible()
    await expect(page.getByTestId('club-session-kind')).toBeVisible()
    const declarations = page.getByTestId('club-session-declaration')
    await expect.poll(() => declarations.count()).toBeGreaterThan(0)
    await expect(page.locator('[data-testid="club-session-declaration"][data-cancelled="true"]')).toHaveCount(0)
    await expect(page.getByTestId('lifts-consent-prompt')).toBeVisible()

    const row = await getOccurrence(request, club.adminToken, occurrence)
    const cancelled = await cancelOccurrence(
      request,
      club.adminToken,
      occurrence,
      'Boisko zajęte – zawody miejskie',
      row.body?.updatedAt,
    )
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)

    // Cancelled: the badge and reason, a neutral "Cancelled" per person, no "Expected", no kind chip, no lifts.
    await page.reload()
    await expect(page.getByTestId('club-session-cancelled')).toContainText('Boisko zajęte – zawody miejskie')
    // #2094 (P41): who restores a session cancelled by mistake is for its coach, not for a guardian.
    await expect(page.getByTestId('club-session-cancelled-recovery')).toHaveCount(0)
    await expect.poll(() => declarations.count()).toBeGreaterThan(0)
    const total = await declarations.count()
    await expect(page.locator('[data-testid="club-session-declaration"][data-cancelled="true"]')).toHaveCount(total)
    for (let index = 0; index < total; index += 1) {
      await expect(declarations.nth(index)).toHaveText(
        uiText('activities.occurrences.status.cancelled', { exact: true }),
      )
    }
    await expect(declarations.getByText(uiText('activities.club.declaration.expected', { exact: true }))).toHaveCount(0)
    await expect(page.getByTestId('club-session-kind')).toHaveCount(0)
    await expect(page.getByTestId('lifts-section')).toHaveCount(0)
    await expect(page.getByTestId('lifts-consent-prompt')).toHaveCount(0)
    await expect(page.getByText(uiText('lifts.section.consentPrompt'))).toHaveCount(0)
  } finally {
    await club.cleanup()
  }
})
