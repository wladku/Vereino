import { expect, test } from '@playwright/test'
import { addDays } from '../_fixtures/activities'
import { idsOf, previewBulk, sendBulk } from '../_fixtures/bulk-invitations'
import { birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { capturedTo, uniqueAddress } from '../_fixtures/messaging'
import { createGuardianship } from '../_fixtures/people'

// Family invitations after the import spec phase 1 (#1846; REQ-FI02, DD-FI03, DD-FI04, AC-FI03): TEST-FI03 — a group of
// 30 children with two guardians each, 60 "will be invited". A call with 51 ids is refused (400
// `bulk_invitation_too_many_ids`) and invites nobody. The client's chunks of 50 and 10: while the first runs, the second
// is refused with 423 `bulk_invitation_running` (the club lock); sent again afterwards it invites the rest. In the end
// exactly 60 accounts and 60 invitation e-mails exist.
test.describe.configure({ timeout: 600_000 })

const CHILDREN = 30

test('TEST-FI03 sends in chunks of at most 50, one at a time per club', async ({ request }) => {
  test.setTimeout(600_000)
  const club = await createClub(request, 'test-fi03')
  try {
    const admin = club.adminToken
    const since = addDays(calendarDate(), -30)
    const section = await createStructure(request, admin, 'sections', { name: 'Pływanie' })
    const group = await createGroup(request, admin, { sectionId: section, name: 'Rekiny', kind: 'class_group' })
    const emails: string[] = []
    for (let index = 0; index < CHILDREN; index += 1) {
      const childId = await createPerson(request, admin, {
        firstName: `Dziecko${String(index + 1)}`,
        lastName: 'Rekin',
        birthDate: birthDateTurning(10),
      })
      await addMembership(request, admin, { groupId: group, personId: childId, role: 'participant', validFrom: since })
      for (const parent of ['Mama', 'Tata']) {
        const email = uniqueAddress(`test-fi03-${parent.toLowerCase()}${String(index + 1)}`)
        emails.push(email)
        const guardianId = await createPerson(request, admin, {
          firstName: `${parent}${String(index + 1)}`,
          lastName: 'Rekin',
          birthDate: birthDateTurning(40),
          email,
        })
        await createGuardianship(request, admin, {
          guardianPersonId: guardianId,
          wardPersonId: childId,
          isPrimaryPayer: false,
          consents: { regulations: true },
          validFrom: since,
        })
      }
    }

    const preview = await previewBulk(request, admin, `groupId=${group}`)
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    expect(preview.body?.counts?.toInvite).toBe(60)
    const ids = idsOf(preview.body?.items?.toInvite)

    // 51 ids: refused before anything is sent.
    const tooMany = await sendBulk(request, admin, { groupId: group, personIds: ids.slice(0, 51) })
    expect(tooMany.status, JSON.stringify(tooMany.body)).toBe(400)
    expect(tooMany.body?.code).toBe('bulk_invitation_too_many_ids')
    expect((await previewBulk(request, admin, `groupId=${group}`)).body?.counts?.toInvite).toBe(60)

    // The first chunk holds the club lock while it sends 50 e-mails; the second, sent meanwhile, gets 423.
    const first = sendBulk(request, admin, { groupId: group, personIds: ids.slice(0, 50) })
    await new Promise((resolve) => setTimeout(resolve, 300))
    const concurrent = await sendBulk(request, admin, { groupId: group, personIds: ids.slice(50) })
    expect(concurrent.status, JSON.stringify(concurrent.body)).toBe(423)
    expect(concurrent.body?.code).toBe('bulk_invitation_running')
    const firstDone = await first
    expect(firstDone.status, JSON.stringify(firstDone.body)).toBe(200)
    expect(firstDone.body).toEqual({ invited: 50, failed: [], skipped: [] })

    // Sent again after the first chunk, the rest is invited.
    const second = await sendBulk(request, admin, { groupId: group, personIds: ids.slice(50) })
    expect(second.status, JSON.stringify(second.body)).toBe(200)
    expect(second.body).toEqual({ invited: 10, failed: [], skipped: [] })

    const after = await previewBulk(request, admin, `groupId=${group}`)
    expect(after.body?.counts).toMatchObject({ toInvite: 0, invited: 60 })
    expect(capturedTo(emails)).toHaveLength(60)
  } finally {
    await club.cleanup()
  }
})
