import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import {
  ageCategories,
  createSection,
  getSection,
  sectionAgeCategoryOptions,
  updateSection,
} from '../_fixtures/disciplines'
import { createGroup, getGroup, seedAgeCategories, updateGroup } from '../_fixtures/groups'

// Issue #1501 (any-discipline spec phase 1, TEST-AD03; REQ-AD02, Q-AD05): a section's discipline does not change while a
// live group of the section carries an age category — 409 `section_discipline_in_use` with the count of groups and a
// field error on `discipline`; once the category is cleared, the change passes and the swimming categories stay.
test.describe.configure({ timeout: 180_000 })

test('TEST-AD03 a discipline change is refused while groups carry a category and passes once they are cleared', async ({
  request,
}) => {
  const club = await createClub(request, 'test-ad03-discipline-change')
  try {
    const token = club.adminToken
    seedAgeCategories(club)
    const pool = await createSection(request, token, { name: 'Basen', discipline: 'swimming' })
    const options = await sectionAgeCategoryOptions(request, token, pool)
    const youngest = String(options.body?.items[0]?.id)
    const dolphins = await createGroup(request, token, {
      sectionId: pool,
      name: 'Delfinki',
      kind: 'class_group',
      ageCategoryEntryId: youngest,
    })
    await createGroup(request, token, { sectionId: pool, name: 'Rekiny', kind: 'class_group' })

    const refused = await updateSection(request, token, { id: pool, discipline: 'football' })
    expect(refused.status).toBe(409)
    expect(refused.body?.code).toBe('section_discipline_in_use')
    expect(refused.body?.details?.groups).toBe(1)
    expect(Object.keys(refused.body?.fieldErrors ?? {})).toEqual(['discipline'])
    expect((await getSection(request, token, pool))?.discipline).toBe('swimming')

    // A rename without a discipline change passes as before.
    expect((await updateSection(request, token, { id: pool, name: 'Basen Dev' })).status).toBe(200)

    // Clearing the group's category unblocks the change.
    const group = await getGroup(request, token, dolphins)
    const cleared = await updateGroup(request, token, { id: dolphins, ageCategoryEntryId: null }, group.body?.updatedAt)
    expect(cleared.status).toBe(200)
    const changed = await updateSection(request, token, { id: pool, discipline: 'football' })
    expect(changed.status, JSON.stringify(changed.body)).toBe(200)
    expect((await getSection(request, token, pool))?.discipline).toBe('football')
    expect((await sectionAgeCategoryOptions(request, token, pool)).body?.discipline).toBe('football')
    // The swimming categories stay with the club for its next swimming section.
    expect((await ageCategories(request, token, 'swimming')).body?.items).toHaveLength(6)
  } finally {
    await club.cleanup()
  }
})
