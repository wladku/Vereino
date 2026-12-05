import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { postLogin } from '../_fixtures/auth'
import { uiText } from '../_fixtures/ui-text'
import { cleanApi, grantRole, staffAccount } from './second-factor/_fixtures/second-factor'

// ISSUE-1152: (1) a session that a role change ended (a coach made treasurer, staff second factor DD-2F10) reaches
// `/login` with `?signed_out=role_changed`, and the sign-in page says why; the session refresh adds nothing for a browser
// without a token or with a live session. (2) The member header of a club without a short name (and without a logo)
// shows the club's name instead of the generic "Club".
test.describe.configure({ timeout: 240_000 })

const REFRESH = '/api/auth/session/refresh?redirect=%2Fbackend'

test('ISSUE-1152 the sign-in page says a role change ended the session; the header names a club without a logo', async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  page.setDefaultTimeout(30_000)
  const club = await createClub(request, 'issue-1152')
  // `api` carries no cookies of its own (each refresh names its cookies); `signIn` keeps the API sign-in's cookies apart.
  const api = await cleanApi(playwright, baseURL)
  const signIn = await cleanApi(playwright, baseURL)
  try {
    const coach = await staffAccount(request, club, 'Tomasz', 'coach')

    // `signInBrowser` sets a new password, which ends the user's other sessions: sign the browser in first, then the API.
    const password = await signInBrowser(page, request, club, coach.userId, coach.email)

    // The refresh without any token, and with a live session's token: the platform's plain `/login` address.
    const bare = await api.get(REFRESH, { maxRedirects: 0 })
    expect(bare.status()).toBe(307)
    expect(bare.headers().location).toMatch(/\/login\?redirect=%2Fbackend$/)
    const live = await postLogin(signIn, coach.email, password)
    expect(live.status).toBe(200)
    const liveToken = String(live.body?.token)
    const kept = await api.get(REFRESH, {
      maxRedirects: 0,
      headers: { cookie: `auth_token=${liveToken}; session_token=not-a-session` },
    })
    expect(kept.headers().location).toMatch(/\/login\?redirect=%2Fbackend$/)

    // (2) The member header: no short name and no logo, so the club's own name, never the generic word.
    const me = await page.request.get('/api/people/me')
    expect(me.status()).toBe(200)
    const profile = (await me.json()) as {
      club?: { shortName?: string | null; name?: string | null; logoUrl?: string | null }
    }
    expect(profile.club?.shortName ?? null).toBeNull()
    expect(profile.club?.logoUrl ?? null).toBeNull()
    const clubName = profile.club?.name ?? ''
    expect(clubName.length).toBeGreaterThan(0)
    await page.goto('/club')
    await expect(page.getByTestId('club-name')).toHaveText(clubName)
    // Leave `/club` before the role change: a Today widget still loading would meet the ended session first, take the
    // reason through its own refresh and clear the cookie, so the page load below would reach the plain `/login`.
    await page.goto('about:blank')

    // (1) The coach is made treasurer: the role sync ends the session. The next page load reaches `/login` with the
    // reason, and the page says why in the form's message area.
    await grantRole(request, club, coach.personId, coach.userId, 'treasurer')
    const ended = await api.get(REFRESH, {
      maxRedirects: 0,
      headers: { cookie: `auth_token=${liveToken}` },
    })
    expect(ended.status()).toBe(307)
    expect(ended.headers().location).toMatch(/\/login\?redirect=%2Fbackend&signed_out=role_changed$/)

    await page.goto('/club')
    await expect(page).toHaveURL(/\/login\?.*signed_out=role_changed/)
    await expect(page.locator('form[data-auth-ready="1"]')).toBeVisible()
    await expect(page.getByText(uiText('foundation.signedOut.roleChanged'))).toBeVisible()
  } finally {
    await api.dispose()
    await signIn.dispose()
    await club.cleanup()
  }
})
