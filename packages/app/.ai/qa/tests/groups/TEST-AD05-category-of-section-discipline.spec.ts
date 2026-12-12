import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { createSection, sectionAgeCategoryOptions } from '../_fixtures/disciplines'
import { createGroup, getGroup, postGroup, seedAgeCategories, updateGroup } from '../_fixtures/groups'

// Issue #1501 (any-discipline spec phase 1, TEST-AD05; REQ-AD04): a group's age category comes from its section's
// discipline. The picker answers the section's categories and the kinds that may carry one; a swimming class group
// takes a swimming category, a football class group still refuses one, a category of another discipline answers 422
// `age_category_not_in_discipline`, and a group moved to a section of another discipline loses its category.
test.describe.configure({ timeout: 180_000 })

test('TEST-AD05 groups pick the age categories of their section discipline', async ({ request }) => {
  const club = await createClub(request, 'test-ad05-category-discipline')
  try {
    const token = club.adminToken
    seedAgeCategories(club)
    const academy = await createSection(request, token, { name: 'Akademia Dev' })
    const pool = await createSection(request, token, { name: 'Basen', discipline: 'swimming' })

    const swimming = await sectionAgeCategoryOptions(request, token, pool)
    expect(swimming.status).toBe(200)
    expect(swimming.body?.discipline).toBe('swimming')
    expect(swimming.body?.groupKinds).toEqual(['team', 'class_group'])
    const football = await sectionAgeCategoryOptions(request, token, academy)
    expect(football.body?.discipline).toBe('football')
    expect(football.body?.groupKinds).toEqual(['team'])
    const swimmingEntry = String(swimming.body?.items.find((item) => item.label === 'Dzieci 9–10')?.id)
    const orlik = String(football.body?.items.find((item) => item.value === 'orlik')?.id)

    // An unknown section answers 404.
    const unknown = await sectionAgeCategoryOptions(request, token, '00000000-0000-4000-8000-000000000001')
    expect(unknown.status).toBe(404)

    // Swimming: a class group takes a swimming category.
    const dolphins = await createGroup(request, token, {
      sectionId: pool,
      name: 'Delfinki',
      kind: 'class_group',
      ageCategoryEntryId: swimmingEntry,
    })
    expect((await getGroup(request, token, dolphins)).body?.ageCategoryName).toBe('Dzieci 9–10')

    // Football: a class group still refuses a category (as before).
    const footballClass = await postGroup(request, token, {
      sectionId: academy,
      name: 'Ogólnorozwojowe',
      kind: 'class_group',
      ageCategoryEntryId: orlik,
    })
    expect(footballClass.status).toBe(422)
    expect(footballClass.body?.code).toBe('group_team_fields_on_class_group')

    // Another discipline's category is refused in both directions.
    const swimmingOnTeam = await postGroup(request, token, {
      sectionId: academy,
      name: 'Orliki',
      kind: 'team',
      ageCategoryEntryId: swimmingEntry,
    })
    expect(swimmingOnTeam.status).toBe(422)
    expect(swimmingOnTeam.body?.code).toBe('age_category_not_in_discipline')
    const pzpnInPool = await postGroup(request, token, {
      sectionId: pool,
      name: 'Rekiny',
      kind: 'team',
      ageCategoryEntryId: orlik,
    })
    expect(pzpnInPool.status).toBe(422)
    expect(pzpnInPool.body?.code).toBe('age_category_not_in_discipline')

    // A group moved to a section of another discipline loses its category in the same command.
    const before = await getGroup(request, token, dolphins)
    const moved = await updateGroup(request, token, { id: dolphins, sectionId: academy }, before.body?.updatedAt)
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    const after = await getGroup(request, token, dolphins)
    expect(after.body?.sectionId).toBe(academy)
    expect(after.body?.ageCategoryEntryId ?? null).toBeNull()

    // Naming a category of the target discipline in the move keeps it (checked against the new discipline).
    const team = await createGroup(request, token, {
      sectionId: academy,
      name: 'Orliki Dev',
      kind: 'team',
      ageCategoryEntryId: orlik,
    })
    const teamNow = await getGroup(request, token, team)
    const movedTeam = await updateGroup(
      request,
      token,
      { id: team, sectionId: pool, ageCategoryEntryId: swimmingEntry },
      teamNow.body?.updatedAt,
    )
    expect(movedTeam.status, JSON.stringify(movedTeam.body)).toBe(200)
    expect((await getGroup(request, token, team)).body?.ageCategoryName).toBe('Dzieci 9–10')
  } finally {
    await club.cleanup()
  }
})
