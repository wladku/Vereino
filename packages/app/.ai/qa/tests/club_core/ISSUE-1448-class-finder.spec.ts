import { expect, test, type Page } from '@playwright/test'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { publicCall } from '../_fixtures/declaration-links'
import { createGroup, formApi, openApplications } from '../_fixtures/enrolment'
import { ageCategoryOptions, createSeason, getGroup, seedAgeCategories, updateGroup } from '../_fixtures/groups'
import { MIN_TARGET_PX } from '../_fixtures/touch-targets'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1448: the class finder of the public club page P-01. A parent picks the child's birth year (`?rocznik=`, in the
// server's HTML) and sees exactly the public groups of every public section that take a child born that year — a team
// by its birth years, a class group by the age on the sign-up form's reference date, split at the reference day when
// only part of the year fits — never a private group; a year no group takes shows the empty state with the club
// contact. The finder and the sign-up form agree: the same reference date and rule, and on both sides of the split
// day. #1482: a single-age group reads "Age 9", a year outside the ages of a child (3–17) shows only the empty state
// with no chip, a public group without ages is listed under "No age limit" once a year is chosen, and the finder's
// button says what the section page's says. At 375 px in en and pl, light and dark, axe clean, year chips at least 44 px, no sideways scroll.
test.describe.configure({ timeout: 600_000 })

type FitRule = { kind: 'birth_years'; from: number | null; to: number } | { kind: 'age' }
type FinderGroup = { id: string; sectionSlug: string; fitRule: FitRule | null; signUpPath: string | null }
type Finder = { referenceDate: string; groups: FinderGroup[] }

const nextDay = (date: string): string => {
  const probe = new Date(`${date}T00:00:00Z`)
  probe.setUTCDate(probe.getUTCDate() + 1)
  return probe.toISOString().slice(0, 10)
}

async function makePublic(page: { request: Parameters<typeof getGroup>[0]; token: string }, id: string) {
  const current = await getGroup(page.request, page.token, id)
  const updated = await updateGroup(
    page.request,
    page.token,
    { id, isPublic: true },
    (current.body as { updatedAt?: string } | null)?.updatedAt,
  )
  expect(updated.status, JSON.stringify(updated.body)).toBe(200)
}

/** The sign-up form's fit of `groupId` for a child born on `birthDate` (step 2 of P-J2). */
async function formFit(page: Page, clubSlug: string, sectionSlug: string, birthDate: string, groupId: string) {
  await page.goto(`/p/${clubSlug}/sections/${sectionSlug}/apply`)
  await page.getByTestId('enrolment-kind-child').click()
  await page.getByTestId('enrolment-participantFirstName').fill('Ola')
  await page.getByTestId('enrolment-participantLastName').fill('Nowak')
  await page.getByTestId('enrolment-participantBirthDate').fill(birthDate)
  await expect(page.getByTestId('enrolment-age-hint')).toBeVisible()
  await page.getByTestId('enrolment-next').click()
  const toggle = page.getByTestId('enrolment-groups-toggle')
  await expect(
    page.getByTestId('enrolment-groups-matching').or(page.getByTestId('enrolment-groups-none-matching')).first(),
  ).toBeVisible()
  if (await toggle.isVisible()) await toggle.click()
  return page.locator(`[data-group-id="${groupId}"]`).getAttribute('data-fit')
}

test('ISSUE-1448 the club page finds the classes of every section for a birth year', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1448-class-finder')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `f1448-${tag}`
    const footballSlug = `pilka-${tag}`
    const judoSlug = `judo-${tag}`
    const year = new Date().getUTCFullYear()
    seedAgeCategories(club)
    const zak = (await ageCategoryOptions(request, admin)).items.find((item) => item.value === 'zak')
    expect(zak, 'the seeded Żak category').toBeTruthy()
    const season = await createSeason(request, admin, {
      name: `${String(year - 1)}–${String(year + 1)}`,
      startsOn: `${String(year - 1)}-09-01`,
      endsOn: `${String(year + 1)}-08-31`,
    })
    const football = await createStructure(request, admin, 'sections', { name: 'Piłka nożna 1448' })
    const judo = await createStructure(request, admin, 'sections', { name: 'Judo 1448' })
    const team = await createGroup(request, admin, {
      sectionId: football,
      name: 'Żaki',
      kind: 'team',
      ageCategoryEntryId: zak?.id,
      seasonId: season,
    })
    await openApplications(request, club, {
      clubSlug,
      sectionId: football,
      sectionSlug: footballSlug,
      groupIds: [team],
    })
    const form = await publicCall('GET', formApi(clubSlug, footballSlug))
    expect(form.status, form.text).toBe(200)
    const reference = String(form.body?.referenceDate)
    const teamRule = (form.body?.groups as { id: string; fitRule: FitRule }[]).find((g) => g.id === team)?.fitRule
    expect(teamRule?.kind).toBe('birth_years')
    // The child's year: the team's youngest birth year. Born then, a child is `older` by the reference day, else one less.
    const birthYear = teamRule?.kind === 'birth_years' ? teamRule.to : year - 8
    const older = Number(reference.slice(0, 4)) - birthYear

    // Judo: a group only the older part of the year fits, a public group that takes no applications and fits nobody
    // born then, and a private group that would fit the whole year.
    const split = await createGroup(request, admin, {
      sectionId: judo,
      name: 'Judo starsi',
      kind: 'class_group',
      ageFrom: older,
      ageTo: older + 2,
    })
    const elder = await createGroup(request, admin, {
      sectionId: judo,
      name: 'Judo kadeci',
      kind: 'class_group',
      ageFrom: older + 5,
      ageTo: older + 7,
      acceptsApplications: false,
    })
    const hidden = await createGroup(request, admin, {
      sectionId: judo,
      name: 'Judo prywatna',
      kind: 'class_group',
      ageFrom: older - 1,
      ageTo: older + 1,
    })
    // A public group without ages (#1482): it matches no year, so it is listed apart.
    const open = await createGroup(request, admin, {
      sectionId: judo,
      name: 'Judo otwarta',
      kind: 'class_group',
      acceptsApplications: false,
    })
    // A single-age public group (#1482): "Age N", never "Age N–N"; four years older than the split group's youngest.
    const single = await createGroup(request, admin, {
      sectionId: judo,
      name: 'Judo jednolatki',
      kind: 'class_group',
      ageFrom: older + 4,
      ageTo: older + 4,
      acceptsApplications: false,
    })
    await openApplications(request, club, { clubSlug, sectionId: judo, sectionSlug: judoSlug, groupIds: [split] })
    await makePublic({ request, token: admin }, elder)
    await makePublic({ request, token: admin }, open)
    await makePublic({ request, token: admin }, single)

    // The block: every public group of both sections, never the private one, on the form's reference date and rules.
    const clubPage = await publicCall('GET', `/api/club_core/public/${clubSlug}`)
    expect(clubPage.status, clubPage.text).toBe(200)
    const finder = (clubPage.body?.blocks as { finder?: Finder }).finder
    expect(finder?.referenceDate).toBe(reference)
    expect(finder?.groups.map((group) => group.id).sort()).toEqual([elder, open, single, split, team].sort())
    expect(finder?.groups.find((group) => group.id === open)?.fitRule).toBeNull()
    expect(finder?.groups.some((group) => group.id === hidden)).toBe(false)
    expect(finder?.groups.find((group) => group.id === team)?.fitRule).toEqual(teamRule)
    expect(finder?.groups.find((group) => group.id === elder)?.signUpPath).toBeNull()
    expect(finder?.groups.find((group) => group.id === split)?.signUpPath).toBe(
      `/p/${clubSlug}/sections/${judoSlug}/apply`,
    )
    const splitDay = `${String(birthYear)}-${reference.slice(5)}`

    await page.setViewportSize({ width: 375, height: 812 })
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/p/${clubSlug}`)
      await expect(page.getByTestId('public-finder')).toContainText(uiText('club_core.public.finder.title'))
      const chip = page.getByTestId(`public-finder-year-${String(birthYear)}`)
      const box = await chip.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TARGET_PX)
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_TARGET_PX)
      await chip.click()
      await expect(page).toHaveURL(new RegExp(`/p/${clubSlug}\\?rocznik=${String(birthYear)}$`))
      const results = page.getByTestId('public-finder-results')
      await expect(results.getByTestId(`public-finder-group-${team}`)).toBeVisible()
      await expect(results.getByTestId(`public-finder-group-${split}`)).toBeVisible()
      await expect(results.locator('li[data-testid^="public-finder-group-"]')).toHaveCount(2)
      // The finder's button says what the section page's "Apply" button says (#1482).
      await expect(
        results.getByTestId(`public-finder-group-${team}`).getByTestId('public-finder-group-sign-up'),
      ).toHaveText(uiText('enrolment.public.apply.button', { exact: true }))
      // The group without ages: under "No age limit", never among the year's results.
      const ageless = page.getByTestId('public-finder-ageless')
      await expect(ageless).toContainText(uiText('club_core.public.finder.ageless'))
      await expect(ageless.getByTestId(`public-finder-group-${open}`)).toBeVisible()
      await expect(results.getByTestId(`public-finder-group-${open}`)).toHaveCount(0)
      await expect(
        results.getByTestId(`public-finder-group-${split}`).getByTestId('public-finder-group-part'),
      ).toContainText(uiText('club_core.public.finder.part.until'))
      await expect(
        results.getByTestId(`public-finder-group-${team}`).getByTestId('public-finder-group-sign-up'),
      ).toHaveAttribute('href', `/p/${clubSlug}/sections/${footballSlug}/apply`)
      await expect(
        results.getByTestId(`public-finder-group-${split}`).getByTestId('public-finder-group-link'),
      ).toHaveAttribute('href', `/p/${clubSlug}/sections/${judoSlug}#group-${split}`)
      await expectNoPageOverflow(page, 375)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `/p/[club]?rocznik= (${locale})`, async () => {
          await expect(page.getByTestId('public-finder-results')).toBeVisible()
        }),
      )

      // A single-age group: one age, never "N–N" (#1482).
      const singleYear = Number(reference.slice(0, 4)) - (older + 4)
      await page.goto(`/p/${clubSlug}?rocznik=${String(singleYear)}`)
      const singleCard = page.getByTestId('public-finder-results').getByTestId(`public-finder-group-${single}`)
      await expect(singleCard).toBeVisible()
      await expect(singleCard).not.toContainText(`${String(older + 4)}–${String(older + 4)}`)

      // A year no group takes: the empty state with the club contact link (served by the server for the link alone).
      const empty = birthYear + 2
      await page.goto(`/p/${clubSlug}?rocznik=${String(empty)}`)
      await expect(page.getByTestId('public-finder-empty')).toContainText(
        uiText('club_core.public.finder.empty', { params: { year: empty } }),
      )
      await expect(page.getByTestId(`public-finder-year-${String(empty)}`)).toHaveAttribute('aria-current', 'true')
      await expect(page.getByTestId('public-finder-results')).toHaveCount(0)
      // A child year still lists the groups without ages.
      await expect(page.getByTestId('public-finder-ageless').getByTestId(`public-finder-group-${open}`)).toBeVisible()

      // A year outside the ages of a child: only the empty state, no chip, no groups (#1482).
      for (const outside of [1900, 9999]) {
        await page.goto(`/p/${clubSlug}?rocznik=${String(outside)}`)
        await expect(page.getByTestId('public-finder-empty')).toContainText(
          uiText('club_core.public.finder.empty', { params: { year: outside } }),
        )
        await expect(page.getByTestId(`public-finder-year-${String(outside)}`)).toHaveCount(0)
        await expect(page.getByTestId('public-finder-results')).toHaveCount(0)
        await expect(page.getByTestId('public-finder-ageless')).toHaveCount(0)
      }
    }
    expect(violations).toEqual({})

    // Without JavaScript the server's HTML already holds the result.
    const html = await request.get(`/p/${clubSlug}?rocznik=${String(birthYear)}`)
    const body = await html.text()
    expect(body).toContain(`data-testid="public-finder-group-${team}"`)
    expect(body).toContain(`data-testid="public-finder-group-${split}"`)
    expect(body).not.toContain(`data-testid="public-finder-group-${elder}"`)
    expect(body).not.toContain(`data-testid="public-finder-group-${hidden}"`)

    // The sign-up form agrees on both sides of the split day: born on it fits, born the next day does not.
    expect(await formFit(page, clubSlug, judoSlug, splitDay, split)).toBe('fits')
    expect(await formFit(page, clubSlug, judoSlug, nextDay(splitDay), split)).toBe('outside')
  } finally {
    await club.cleanup()
  }
})
