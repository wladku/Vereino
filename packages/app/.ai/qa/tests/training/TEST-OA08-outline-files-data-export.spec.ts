import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { ownOutline, uniqueTopic } from '../_fixtures/library'
import { attachOutlineFile } from '../_fixtures/outline-files'
import { pdf } from '../_fixtures/publication'

// Training outline attachments spec TEST-OA08 (REQ-OA07, AC-OA07; #1732), the data export half (the cross-club half is
// `ISSUE-628-cross-club-isolation` with the new routes in the isolation inventory): the person data export of a coach
// lists the files of the outlines they authored by name, kind, size and attachment id — never the bytes.
test.describe.configure({ timeout: 300_000 })

test('TEST-OA08 the data export lists an outline’s files without their bytes', async ({ request }) => {
  const club = await createClub(request, 'test-oa08')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const outline = await ownOutline(request, coach, uniqueTopic('Eksport plików'))
    const file = pdf('Plan treningu.pdf')
    const added = await attachOutlineFile(request, coach, outline.id, outline.updatedAt, file)
    expect(added.status, JSON.stringify(added.body)).toBe(201)

    const exported = documentOf(await exportPerson(request, club.adminToken, family.coach.personId))
    const row = section(exported, 'training_outlines').rows.find((item) => item.id === outline.id)
    expect(row?.files).toEqual([
      {
        attachmentId: added.body?.file?.attachmentId,
        kind: 'pdf',
        fileName: 'Plan treningu.pdf',
        size: file.buffer.length,
        addedAt: expect.any(String),
      },
    ])
    expect(JSON.stringify(exported)).not.toContain(file.buffer.toString('base64'))
    expect(JSON.stringify(exported)).not.toContain('/Type /Catalog')
  } finally {
    await club.cleanup()
  }
})
