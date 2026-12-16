import { expect, test } from '@playwright/test'
import { createClub } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { ageCategoryOptions, createGroup, sectionGroupsThroughDirectory, seedAgeCategories } from '../_fixtures/groups'

// Issue #1648: an optional module that plans a section's groups reads, through the DI service `groups.directory`
// (`listGroups` filtered by section), each group's level name (`levelLabel`) and age category (`ageCategoryEntryId`)
// instead of importing `groups` entities. The read is scoped to the caller's club: club B's section asked in club A's
// scope returns nothing.
test.describe.configure({ timeout: 300_000 })

test("ISSUE-1648 a section's groups carry their level label and age category; another club's section returns nothing", async ({
  request,
}) => {
  const clubA = await createClub(request, 'issue-1648-club-a')
  try {
    const clubB = await createClub(request, 'issue-1648-club-b')
    try {
      const scopeA = { tenantId: clubA.tenant.tenantId, organizationId: clubA.tenant.organizationId }
      const scopeB = { tenantId: clubB.tenant.tenantId, organizationId: clubB.tenant.organizationId }
      expect(seedAgeCategories(clubA)).toEqual({ created: true })
      const orlik = (await ageCategoryOptions(request, clubA.adminToken)).items.find(
        (item) => item.value === 'orlik',
      )?.id
      expect(orlik).toBeTruthy()

      const academy = await createStructure(request, clubA.adminToken, 'sections', { name: 'Akademia' })
      const pool = await createStructure(request, clubA.adminToken, 'sections', { name: 'Basen' })
      const orliki = await createGroup(request, clubA.adminToken, {
        sectionId: academy,
        name: 'Orliki 2016',
        kind: 'team',
        ageCategoryEntryId: orlik,
        levelLabel: 'Zaawansowani',
      })
      const beginners = await createGroup(request, clubA.adminToken, {
        sectionId: academy,
        name: 'Początkujący',
        kind: 'class_group',
      })
      // A group of another section of the same club is not part of the answer.
      await createGroup(request, clubA.adminToken, { sectionId: pool, name: 'Delfinki', kind: 'class_group' })
      const sectionB = await createStructure(request, clubB.adminToken, 'sections', { name: 'Sekcja B' })
      await createGroup(request, clubB.adminToken, {
        sectionId: sectionB,
        name: 'Drużyna B',
        kind: 'class_group',
        levelLabel: 'Poziom B',
      })

      const items = sectionGroupsThroughDirectory(scopeA, academy)
      expect(items.map((item) => item.id).sort()).toEqual([orliki, beginners].sort())
      expect(items.find((item) => item.id === orliki)).toMatchObject({
        sectionId: academy,
        name: 'Orliki 2016',
        levelLabel: 'Zaawansowani',
        ageCategoryEntryId: orlik,
      })
      expect(items.find((item) => item.id === beginners)).toMatchObject({ levelLabel: null, ageCategoryEntryId: null })

      // Cross-club: club B's section id asked in club A's scope returns nothing; in its own scope it answers.
      expect(sectionGroupsThroughDirectory(scopeA, sectionB)).toEqual([])
      expect(sectionGroupsThroughDirectory(scopeB, sectionB).map((item) => item.levelLabel)).toEqual(['Poziom B'])
    } finally {
      await clubB.cleanup()
    }
  } finally {
    await clubA.cleanup()
  }
})
