import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { publicCall } from '../_fixtures/declaration-links'
import { createGroup, openApplications } from '../_fixtures/enrolment'
import { publish, putSectionPublic } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1447: the public club page P-01 has one "Sign up a child" action in its hero, pinned to the top of a phone's
// screen once the hero scrolls away. It leads to the one open sign-up form, to the section list when several sections
// take sign-ups, and is absent while none does (a public section whose switch is on but no group takes applications
// counts as none). The pinned bar never covers the footer at the page end; at 375 px and desktop, en and pl, light and
// dark, axe clean, no sideways scroll.
test.describe.configure({ timeout: 600_000 })

type SignUpBlock = { sections: { sectionSlug: string; path: string }[] }

async function signUpBlock(clubSlug: string): Promise<SignUpBlock | undefined> {
  const page = await publicCall('GET', `/api/club_core/public/${clubSlug}`)
  expect(page.status, page.text).toBe(200)
  return (page.body?.blocks as { signUp?: SignUpBlock } | undefined)?.signUp
}

async function setLocale(page: Page, locale: 'en' | 'pl'): Promise<void> {
  await page
    .context()
    .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
}

test('ISSUE-1447 the club page sign-up action: none, one form, several sections; pinned on the phone', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1447-sign-up')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `s1447-${tag}`
    const judoSlug = `judo-${tag}`
    const swimSlug = `plywanie-${tag}`
    const longDescription = Array.from({ length: 40 }, (_, line) => `Opis klubu, wiersz ${String(line + 1)}.`).join(
      '\n',
    )
    await publish(request, admin, clubSlug, ['description_schedule', 'contact'], { publicDescription: longDescription })
    const judo = await createStructure(request, admin, 'sections', { name: 'Judo 1447' })
    const swim = await createStructure(request, admin, 'sections', { name: 'Pływanie 1447' })
    const judoGroup = await createGroup(request, admin, { sectionId: judo, name: 'Judo 6–9', kind: 'class_group' })
    const swimGroup = await createGroup(request, admin, { sectionId: swim, name: 'Pływanie 6–9', kind: 'class_group' })

    // None: a public section whose switch takes applications but no group does — no action, no dead end.
    const judoPublic = await putSectionPublic(request, admin, judo, {
      isPublic: true,
      publicSlug: judoSlug,
      acceptsApplications: true,
    })
    expect(judoPublic.status, JSON.stringify(judoPublic.body)).toBe(200)
    expect(await signUpBlock(clubSlug)).toBeUndefined()
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/p/${clubSlug}`)
    await expect(page.getByTestId('public-hero')).toBeVisible()
    await expect(page.getByTestId('public-section-' + judoSlug)).toBeVisible()
    await expect(page.getByTestId('public-sign-up')).toHaveCount(0)
    await page.getByTestId('public-footer').scrollIntoViewIfNeeded()
    await expect(page.getByTestId('public-sign-up-sticky')).toHaveCount(0)

    // One: the judo form opens; the action leads straight to it.
    await openApplications(request, club, { clubSlug, sectionId: judo, sectionSlug: judoSlug, groupIds: [judoGroup] })
    const formPath = `/p/${clubSlug}/sections/${judoSlug}/apply`
    expect(await signUpBlock(clubSlug)).toEqual({ sections: [{ sectionSlug: judoSlug, path: formPath }] })
    for (const locale of ['en', 'pl'] as const) {
      await setLocale(page, locale)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto(`/p/${clubSlug}`)
      const hero = page.getByTestId('public-sign-up')
      // On the first screen at 375 px, however long the description.
      await expect(hero).toBeInViewport()
      await expect(hero).toHaveText(uiText('club_core.public.signUp.button', { exact: true }))
      await expect(hero).toHaveAttribute('href', formPath)
      await expect(page.getByTestId('public-sign-up-sticky')).toHaveCount(0)
      // Scrolled away: the pinned copy at the top, thumb-sized, never over the footer at the page end.
      await page.getByTestId('public-footer').scrollIntoViewIfNeeded()
      const sticky = page.getByTestId('public-sign-up-sticky-button')
      await expect(sticky).toBeVisible()
      const stickyBox = await sticky.boundingBox()
      expect(stickyBox?.height ?? 0).toBeGreaterThanOrEqual(44)
      const bar = await page.getByTestId('public-sign-up-sticky').boundingBox()
      expect(bar?.y).toBe(0)
      const footer = await page.getByTestId('public-footer').boundingBox()
      expect((footer?.y ?? 0) >= (bar?.y ?? 0) + (bar?.height ?? 0)).toBe(true)
      await sticky.click()
      await expect(page).toHaveURL(new RegExp(`${formPath}$`))
      await expect(page.getByTestId('enrolment-apply-form')).toBeVisible()
    }

    // Desktop: the hero button, never the pinned bar.
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`/p/${clubSlug}`)
    await expect(page.getByTestId('public-sign-up')).toBeInViewport()
    await page.getByTestId('public-footer').scrollIntoViewIfNeeded()
    await expect(page.getByTestId('public-sign-up-sticky')).toHaveCount(0)

    // Several: swimming opens too; the action leads to the section list on the page.
    await openApplications(request, club, { clubSlug, sectionId: swim, sectionSlug: swimSlug, groupIds: [swimGroup] })
    expect((await signUpBlock(clubSlug))?.sections.map((section) => section.sectionSlug).sort()).toEqual(
      [judoSlug, swimSlug].sort(),
    )
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      await setLocale(page, locale)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto(`/p/${clubSlug}`)
      const hero = page.getByTestId('public-sign-up')
      await expect(hero).toHaveAttribute('href', '#sections')
      await hero.click()
      await expect(page).toHaveURL(/#sections$/)
      await expect(page.getByTestId(`public-section-${swimSlug}`)).toBeInViewport()
      // The pinned bar is up now and the section list's heading is not hidden under it.
      await expect(page.getByTestId('public-sign-up-sticky')).toBeVisible()
      const bar = await page.getByTestId('public-sign-up-sticky').boundingBox()
      const heading = await page.locator('#public-sections-title').boundingBox()
      expect((heading?.y ?? 0) >= (bar?.y ?? 0) + (bar?.height ?? 0)).toBe(true)
      await expect(page.getByTestId('public-sign-up-sticky-button')).toHaveAttribute('href', '#sections')

      const found = await scanInColorSchemes(page, testInfo, `issue-1447-club-page-${locale}`, async () => {
        await expect(page.getByTestId('public-sign-up')).toBeVisible()
      })
      if (Object.keys(found).length > 0) violations[locale] = found
      await expectNoPageOverflow(page, 375)
    }
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
