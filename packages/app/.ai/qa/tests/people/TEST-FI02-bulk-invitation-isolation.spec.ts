import { expect, test } from '@playwright/test'
import { bulkFamilies, previewBulk, sendBulk } from '../_fixtures/bulk-invitations'
import { createClub, getPerson } from '../_fixtures/club'
import { signedInStaff } from '../_fixtures/groups'

// Family invitations after the import spec phase 1 (#1846; REQ-FI06, AC-FI03, AC-FI07, D-034): TEST-FI02 — two clubs,
// each with the TEST-FI01 families. Club A's administrator previews club B's group and section: an empty plan, as an
// id that exists nowhere. A send naming club B's guardian (with or without club B's group) invites nobody in either
// club: the id is skipped `not_in_plan`, like an unknown id. A coach and a member of club A are refused (403) on both
// methods: only the club administrator sends in phase 1.
test.describe.configure({ timeout: 420_000 })

const EMPTY_COUNTS = {
  toInvite: 0,
  invited: 0,
  joined: 0,
  blocked: 0,
  noEmail: 0,
  noBirthDate: 0,
  belowAge: 0,
  sharedEmail: 0,
}

test('TEST-FI02 club B groups and guardians are unknown to club A, and only the administrator sends', async ({
  request,
}) => {
  const clubA = await createClub(request, 'test-fi02-a')
  const clubB = await createClub(request, 'test-fi02-b')
  try {
    const familiesA = await bulkFamilies(request, clubA, 'test-fi02-a')
    const familiesB = await bulkFamilies(request, clubB, 'test-fi02-b')
    const admin = clubA.adminToken
    const unknown = '00000000-0000-4000-8000-000000000000'

    // Club B's group and section read an empty plan, exactly as an id that exists nowhere.
    for (const query of [`groupId=${familiesB.zaki}`, `sectionId=${familiesB.section}`, `groupId=${unknown}`]) {
      const preview = await previewBulk(request, admin, query)
      expect(preview.status, query).toBe(200)
      expect(preview.body?.counts, query).toEqual(EMPTY_COUNTS)
      expect(JSON.stringify(preview.body)).not.toContain('Victoria')
    }

    // Club B's guardian is skipped like an unknown id; nothing is created in either club.
    const guardianB = familiesB.toInvite[0].personId
    for (const body of [
      { personIds: [guardianB] },
      { groupId: familiesB.orliki, personIds: [guardianB] },
      { personIds: [unknown] },
    ]) {
      const sent = await sendBulk(request, admin, body)
      expect(sent.status, JSON.stringify(sent.body)).toBe(200)
      expect(sent.body?.invited).toBe(0)
      expect(sent.body?.skipped).toEqual([{ personId: body.personIds[0], category: 'not_in_plan' }])
    }
    const personB = await getPerson(request, clubB.adminToken, guardianB)
    expect((personB.body as { account?: { state?: string } }).account?.state ?? 'none').toBe('none')
    const previewA = await previewBulk(request, admin)
    expect(previewA.body?.counts?.toInvite).toBe(3)

    // A coach and a member of club A: refused on both methods.
    const coach = await signedInStaff(request, clubA, { firstName: 'Tomasz', lastName: 'Trener', role: 'coach' })
    for (const token of [coach.token, familiesA.joined.token]) {
      expect((await previewBulk(request, token)).status).toBe(403)
      const sent = await sendBulk(request, token, { personIds: familiesA.toInvite.map((row) => row.personId) })
      expect(sent.status).toBe(403)
    }
    expect((await previewBulk(request, admin)).body?.counts?.toInvite).toBe(3)
  } finally {
    await clubB.cleanup()
    await clubA.cleanup()
  }
})
