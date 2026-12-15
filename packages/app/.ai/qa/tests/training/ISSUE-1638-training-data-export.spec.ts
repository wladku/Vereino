import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { ensureLibrary, ownOutline, publishOutline, uniqueTopic } from '../_fixtures/library'

// Training outlines spec REQ-O04 (*Security* → *Export and anonymisation*; person data export spec DD-X01; #1638): the
// person data export of a coach holds the `training` sections — the outlines they authored (header fields, parts and
// exercises) and the library terms they accepted — while a person who wrote no outline gets both sections empty, and
// an outline written in another club never appears.
test.describe.configure({ timeout: 480_000 })

test('ISSUE-1638 the person data export lists the outlines a coach authored', async ({ request }) => {
  test.setTimeout(480_000)
  ensureLibrary()
  const clubA = await createClub(request, 'issue-1638-a')
  const clubB = await createClub(request, 'issue-1638-b')
  try {
    const familyA = await familyFor(request, clubA)
    const familyB = await familyFor(request, clubB)
    const coach = familyA.coach.token
    const first = await ownOutline(request, coach, uniqueTopic('Eksport pierwszy'))
    const secondTopic = uniqueTopic('Eksport drugi')
    const second = await ownOutline(request, coach, secondTopic)
    const shared = await publishOutline(request, coach, second.id, { visibility: 'clubs', acceptTerms: true })
    expect(shared.status, JSON.stringify(shared.body)).toBe(201)
    const foreignTopic = uniqueTopic('Eksport obcy')
    const foreign = await ownOutline(request, familyB.coach.token, foreignTopic)

    // The coach: both outlines with their content, the accepted terms; nothing of club B.
    const exported = documentOf(await exportPerson(request, clubA.adminToken, familyA.coach.personId))
    const outlines = section(exported, 'training_outlines')
    expect(outlines).toMatchObject({ module: 'training', activity: 'A16', portable: true })
    expect(outlines.rows.map((row) => row.id).sort()).toEqual([first.id, second.id].sort())
    const published = outlines.rows.find((row) => row.id === second.id)
    expect(published).toMatchObject({
      topic: secondTopic,
      ageCategory: 'U11',
      durationMinutes: 75,
      copiedFromLibrary: false,
      publishedVisibility: 'clubs',
      parts: {
        warm_up: [expect.objectContaining({ name: 'Rondo 4×1', minutes: 15, imageAttachmentId: null })],
        main: [expect.objectContaining({ name: 'Gra 1×1 na małe bramki', minutes: 40 })],
        cool_down: [expect.objectContaining({ name: 'Rozciąganie', minutes: 10 })],
      },
    })
    const terms = section(exported, 'training_authors')
    expect(terms.rows).toEqual([
      expect.objectContaining({ termsVersion: expect.any(String), acceptedAt: expect.any(String) }),
    ])
    const trainingJson = JSON.stringify(exported.sections.filter((entry) => entry.module === 'training'))
    expect(trainingJson).not.toContain(foreign.id)
    expect(trainingJson).not.toContain(foreignTopic)

    // A person who wrote no outline: both sections, empty.
    const other = documentOf(await exportPerson(request, clubA.adminToken, familyA.instructor.personId))
    expect(section(other, 'training_outlines').rows).toEqual([])
    expect(section(other, 'training_authors').rows).toEqual([])

    // Club B's coach sees only their own outline.
    const exportedB = documentOf(await exportPerson(request, clubB.adminToken, familyB.coach.personId))
    expect(section(exportedB, 'training_outlines').rows.map((row) => row.id)).toEqual([foreign.id])
    expect(section(exportedB, 'training_authors').rows).toEqual([])
  } finally {
    await clubB.cleanup()
    await clubA.cleanup()
  }
})
