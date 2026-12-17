import { expect, test, type Page } from '@playwright/test'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { publicCall } from '../_fixtures/declaration-links'
import { createGroup, openApplications } from '../_fixtures/enrolment'
import { ageCategoryOptions, seedAgeCategories } from '../_fixtures/groups'

// ISSUE-1676: the public lists order a section's groups youngest first, not by name. The youngest age of a team with a
// "U" category is `U − 1` (Skrzaty U6–U7: 5), of any other group its `ageFrom`; two groups of the same youngest age go
// by name, groups without an age come last. The section page (`groups` block and its cards) and the club page's
// `finder` block (and the year finder's list for one birth year, `?rocznik=`) show the same order.
test.describe.configure({ timeout: 300_000 })

type Card = { id: string }
type FinderGroup = { id: string }

/** The `data-testid`s of the `li` elements matching `selector`, in page order, mapped back to the group ids. */
async function idsInPage(page: Page, selector: string, prefix: string, ids: readonly string[]): Promise<string[]> {
  const testIds = await page
    .locator(selector)
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-testid')))
  return testIds.flatMap((testId) => {
    const id = testId?.startsWith(prefix) ? testId.slice(prefix.length) : null
    return id && ids.includes(id) ? [id] : []
  })
}

test('ISSUE-1676 public groups are listed youngest first on the section page and in the year finder', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-1676-youngest-first')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `y1676-${tag}`
    const sectionSlug = `pilka-${tag}`
    seedAgeCategories(club)
    const options = (await ageCategoryOptions(request, admin)).items
    const category = (value: string) => {
      const entry = options.find((item) => item.value === value)
      expect(entry, `the seeded ${value} category`).toBeTruthy()
      return entry?.id
    }
    const section = await createStructure(request, admin, 'sections', { name: 'Piłka nożna 1676' })
    const team = (name: string, value: string) =>
      createGroup(request, admin, { sectionId: section, name, kind: 'team', ageCategoryEntryId: category(value) })
    const classGroup = (name: string, ages: { ageFrom?: number; ageTo?: number }) =>
      createGroup(request, admin, { sectionId: section, name, kind: 'class_group', ...ages })

    // Created in name order, so neither creation order nor name order is the expected one.
    const akademia = await classGroup('Akademia', { ageFrom: 9, ageTo: 11 })
    const bramkarze = await classGroup('Bramkarze', {})
    const orliki = await team('Orliki', 'orlik')
    const skrzaty = await team('Skrzaty', 'skrzat')
    const smyki = await classGroup('Smyki', { ageFrom: 6, ageTo: 10 })
    const zaki = await team('Żaki', 'zak')
    const aged = [akademia, orliki, skrzaty, smyki, zaki]
    const all = [...aged, bramkarze]
    await openApplications(request, club, { clubSlug, sectionId: section, sectionSlug, groupIds: all })

    // Skrzaty 5, Smyki 6, Żaki 7, Akademia 9 before Orliki 9 (same age, by name), Bramkarze without an age last.
    const expected = [skrzaty, smyki, zaki, akademia, orliki, bramkarze]

    const sectionPage = await publicCall('GET', `/api/club_core/public/${clubSlug}/sections/${sectionSlug}`)
    expect(sectionPage.status, sectionPage.text).toBe(200)
    const cards = (sectionPage.body?.blocks as { groups?: { items: Card[] } }).groups?.items ?? []
    expect(cards.map((card) => card.id)).toEqual(expected)

    const clubPage = await publicCall('GET', `/api/club_core/public/${clubSlug}`)
    expect(clubPage.status, clubPage.text).toBe(200)
    const finder = (clubPage.body?.blocks as { finder?: { referenceDate: string; groups: FinderGroup[] } }).finder
    expect(finder?.groups.map((group) => group.id)).toEqual(expected)

    // The rendered section page keeps the order.
    await page.goto(`/p/${clubSlug}/sections/${sectionSlug}`)
    await expect(page.getByTestId('public-groups')).toBeVisible()
    await expect
      .poll(() => idsInPage(page, '[data-testid="public-groups"] > li', 'public-group-', all))
      .toEqual(expected)

    // A child born ten years before the reference year: Smyki (6–10), Akademia (9–11) and Orliki (U10–U11) take
    // the child (Bramkarze, without ages, is listed apart under "No age limit"); youngest first that is Smyki, then Akademia and Orliki by name (by name alone Smyki would be last).
    const year = Number(String(finder?.referenceDate).slice(0, 4)) - 10
    await page.goto(`/p/${clubSlug}?rocznik=${String(year)}`)
    await expect(page.getByTestId('public-finder')).toBeVisible()
    await expect
      .poll(() => idsInPage(page, 'li[data-testid^="public-finder-group-"]', 'public-finder-group-', aged))
      .toEqual([smyki, akademia, orliki])
  } finally {
    await club.cleanup()
  }
})
