import { expect, request as playwrightRequest, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { call, createClub, uniqueSuffix } from '../_fixtures/club'
import { ensureLibrary, setLibraryLevel } from '../_fixtures/library'
import { publicGet } from '../_fixtures/publication'

// Exercise library spec TEST-EX12 (REQ-EX05, AC-EX05; `/library/e/[id]`, DD-EX02, DD-EX06; E52-S04, #1690): without a
// session, an exercise shared with the public opens on `/library/e/[id]` and through its public API with its image
// (200); one shared with clubs only answers 404 on all of them, like an id that exists nowhere. A guest may report a
// public exercise once per client address; the route is rate-limited (429 with the opt-in test limiter). On the phone
// (375 px) the page reads without app chrome, carries the licence notice and "Report", and passes axe.
test.describe.configure({ timeout: 300_000 })

const LIMITED = { 'x-om-test-rate-limit': 'on' }

test('TEST-EX12 a public shared exercise opens without signing in, a clubs-only one does not', async ({
  request,
  browser,
}, testInfo) => {
  ensureLibrary()
  const club = await createClub(request, 'test-ex12')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    await setLibraryLevel(request, club, 'public')
    const name = `Slalom z piłką ${uniqueSuffix()}`
    const share = async (exerciseName: string, visibility: 'clubs' | 'public', acceptTerms: boolean) => {
      const created = await call<{ id: string }>(request, 'POST', '/api/training/exercises', coach, {
        data: { name: exerciseName, minutes: 10, organisation: 'Tor z pachołków', parts: ['warm_up'] },
      })
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      const shared = await call<{ sharedId?: string }>(
        request,
        'POST',
        `/api/training/exercises/${String(created.body?.id)}/publish`,
        coach,
        { data: { visibility, ...(acceptTerms ? { acceptTerms: true } : {}) } },
      )
      expect(shared.status, JSON.stringify(shared.body)).toBe(201)
      return String(shared.body?.sharedId)
    }
    const publicId = await share(name, 'public', true)
    const clubsId = await share(`${name} kluby`, 'clubs', false)

    // --- The public API, without a session ---
    const api = await publicGet(request, `/api/training/public/library/exercises/${publicId}`)
    expect(api.status).toBe(200)
    const body = JSON.parse(api.bytes.toString('utf8')) as {
      name: string
      source: string
      mine: unknown
      licence: string
      imageUrl: string | null
    }
    expect(body).toMatchObject({ name, source: 'shared', mine: null, licence: 'CC-BY-SA-4.0', imageUrl: null })
    expect(JSON.stringify(body)).not.toContain(club.tenant.organizationId)
    expect((await publicGet(request, `/api/training/public/library/exercises/${clubsId}`)).status).toBe(404)
    expect((await publicGet(request, `/api/training/public/library/exercises/${crypto.randomUUID()}`)).status).toBe(404)
    expect((await publicGet(request, `/api/training/public/library/exercises/${clubsId}/image`)).status).toBe(404)
    // Signed in, a club user reads the clubs-only exercise: it is shared with clubs on Vereino.
    expect((await call(request, 'GET', `/api/training/library/exercises/${clubsId}`, coach)).status).toBe(200)

    // --- The page, server-rendered for a guest, noindex ---
    const html = await publicGet(request, `/library/e/${publicId}`)
    expect(html.status).toBe(200)
    const text = html.bytes.toString('utf8')
    expect(text).toContain(name)
    expect(text).toMatch(/<meta name="robots" content="noindex, ?nofollow"/)

    // --- A guest report: once per client address, then the rate limit ---
    const guest = await playwrightRequest.newContext({ baseURL: process.env.BASE_URL || 'http://localhost:3000' })
    try {
      const report = (id: string) =>
        guest.post(`/api/training/public/library/exercises/${id}/report`, {
          headers: LIMITED,
          data: { reason: 'other', note: 'Zgłoszenie gościa' },
        })
      expect((await report(clubsId)).status()).toBe(404)
      const statuses: number[] = []
      for (let attempt = 0; attempt < 6; attempt += 1) statuses.push((await report(publicId)).status())
      expect(statuses[0]).toBe(201)
      expect(statuses.slice(1).every((status) => status === 409 || status === 429)).toBe(true)
      expect(statuses).toContain(429)
    } finally {
      await guest.dispose()
    }
    // A guest report does not hide it.
    expect((await publicGet(request, `/api/training/public/library/exercises/${publicId}`)).status).toBe(200)

    // --- On a phone, without a session ---
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } })
    try {
      const page = await context.newPage()
      await page.goto(`/library/e/${publicId}`)
      await expect(page.getByTestId('training-public-title')).toHaveText(name)
      await expect(page.getByTestId('training-library-licence')).toBeVisible()
      await expect(page.getByTestId('training-library-report-open')).toBeVisible()
      await expect(page.getByTestId('training-library-stars')).toHaveCount(0)
      expect(
        await scanInColorSchemes(page, testInfo, '/library/e/[id]', async () => {
          await expect(page.getByTestId('training-public-title')).toHaveText(name)
        }),
      ).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
      await page.goto(`/library/e/${clubsId}`)
      await expect(page.getByTestId('training-public-missing')).toBeVisible()
    } finally {
      await context.close()
    }
  } finally {
    await club.cleanup()
  }
})
