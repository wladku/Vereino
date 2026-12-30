import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan } from '../_fixtures/axe'
import { familyFor } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { getMe, putMe } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// Issue #2134 (gap analysis round 5, P59): a member who trains themselves and holds none of the five guided roles (here
// the family's 16-year-old with an own account, an active participant membership and no ward) gets the guide
// "If you train yourself" behind the profile's Help link, in the reader's language, next to the index.

const HELP_BASE = 'https://github.com/wladku/Vereino/blob/main/docs/help'

test('ISSUE-2134 the profile Help link opens the guide for training yourself to a participant', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-2134-help')
  try {
    const family = await familyFor(request, club)
    const elder = family.elder
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, club, elder.userId, elder.email)
    const token = await getAuthToken(request, elder.email, password)

    for (const locale of ['pl', 'en'] as const) {
      const me = await getMe(request, token)
      expect(me.body?.isParticipant).toBe(true)
      const saved = await putMe(
        request,
        token,
        { preferredLocale: locale },
        (me.body as { person?: { updatedAt?: string | null } } | null)?.person?.updatedAt,
      )
      expect(saved.status, JSON.stringify(saved.body)).toBe(200)

      await page.goto('/club/profile')
      const help = page.getByTestId('club-profile-help')
      await expect(help.getByRole('heading', { level: 2 })).toHaveText(
        uiTextIn(locale, 'people.club.profile.help.title'),
      )
      const guideLink = help.getByTestId('club-profile-help-guide')
      await expect(guideLink).toHaveAttribute('href', `${HELP_BASE}/${locale}/training-yourself.md`)
      await expect(guideLink).toContainText(uiTextIn(locale, 'people.club.profile.help.guide'))
      await expect(help.getByTestId('club-profile-help-index')).toHaveAttribute(
        'href',
        `${HELP_BASE}/${locale}/README.md`,
      )
      await expectNoPageOverflow(page, 375)
    }
  } finally {
    await club.cleanup()
  }
})
