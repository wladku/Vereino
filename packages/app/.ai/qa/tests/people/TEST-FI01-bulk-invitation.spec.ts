import { expect, test } from '@playwright/test'
import { bulkFamilies, idsOf, previewBulk, sendBulk } from '../_fixtures/bulk-invitations'
import { actionLogs, createClub, getPerson } from '../_fixtures/club'
import { capturedTo } from '../_fixtures/messaging'

// Family invitations after the import spec phase 1 (#1846; REQ-FI01, REQ-FI02, AC-FI01, AC-FI02, AC-FI03, AC-FI07):
// TEST-FI01 — KS Victoria after an import: one section, two groups, six children; guardians with their own e-mail,
// without e-mail, without a birth date, two sharing one address, and one already active. The administrator previews the
// whole club, the section and one group: the counts and names per category match the fixture, and no answer holds an
// e-mail. **Send** with the "will be invited" ids creates exactly three accounts and three invitation e-mails; each
// account gets the existing `people.persons.create_account` audit entry marked `bulk`, and the run one entry with
// counts only. A second send of the same ids invites nobody: every id is skipped as already invited.
test.describe.configure({ timeout: 300_000 })

test('TEST-FI01 the administrator previews and invites every family of the club once', async ({ request }) => {
  const club = await createClub(request, 'test-fi01')
  try {
    const admin = club.adminToken
    const families = await bulkFamilies(request, club, 'test-fi01')
    const toInviteIds = families.toInvite.map((row) => row.personId).sort()

    // The whole club: exact counts and names per category, the children's first names and groups only.
    const whole = await previewBulk(request, admin)
    expect(whole.status, JSON.stringify(whole.body)).toBe(200)
    expect(whole.body?.selection).toBe('club')
    expect(whole.body?.counts).toEqual({
      toInvite: 3,
      invited: 0,
      joined: 1,
      blocked: 0,
      noEmail: 1,
      noBirthDate: 1,
      belowAge: 0,
      sharedEmail: 1,
    })
    expect(idsOf(whole.body?.items?.toInvite)).toEqual(toInviteIds)
    expect(idsOf(whole.body?.items?.noEmail)).toEqual([families.noEmail.personId])
    expect(idsOf(whole.body?.items?.noBirthDate)).toEqual([families.noBirthDate.personId])
    expect(idsOf(whole.body?.items?.sharedEmail)).toEqual([families.sharedEmail.personId])
    expect(idsOf(whole.body?.items?.joined)).toEqual([families.joined.personId])
    expect(whole.body?.items?.toInvite.map((item) => item.displayName)).toEqual([
      'Anna Adamska',
      'Bogdan Bielski',
      'Ewa Ewska',
    ])
    expect(whole.body?.items?.toInvite[0]?.children).toEqual([{ firstName: 'Ala', groupName: 'Orliki' }])
    const text = JSON.stringify(whole.body)
    for (const email of families.emails) expect(text).not.toContain(email)
    // No address of a family anywhere; the only `@` the answer may hold is the club's own sender address in `email.from`
    // (the invitation e-mail preview, #1899).
    const { email: invitationEmail, ...plan } = whole.body ?? {}
    expect(JSON.stringify(plan)).not.toContain('@')
    expect(JSON.stringify({ ...invitationEmail, from: null })).not.toContain('@')

    // The section reads the same families; one group only its own.
    const section = await previewBulk(request, admin, `sectionId=${families.section}`)
    expect(section.status).toBe(200)
    expect(section.body?.selection).toBe('section')
    expect(section.body?.counts).toEqual(whole.body?.counts)
    const zaki = await previewBulk(request, admin, `groupId=${families.zaki}`)
    expect(zaki.status).toBe(200)
    expect(zaki.body?.selection).toBe('group')
    expect(zaki.body?.counts).toMatchObject({ toInvite: 1, noBirthDate: 1, sharedEmail: 1, noEmail: 0, joined: 0 })
    expect(idsOf(zaki.body?.items?.toInvite)).toEqual([families.toInvite[2].personId])

    // Send: three accounts, three invitation e-mails, nothing for anyone else.
    const sent = await sendBulk(request, admin, { personIds: toInviteIds })
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)
    expect(sent.body).toEqual({ invited: 3, failed: [], skipped: [] })
    for (const guardian of families.toInvite) {
      const person = await getPerson(request, admin, guardian.personId)
      const account = (person.body as { account?: { state?: string; email?: string }; userId?: string }).account
      expect(account?.state, guardian.firstName).toBe('invited')
      expect(account?.email?.toLowerCase()).toBe(String(guardian.email).toLowerCase())
      const userId = (person.body as { userId?: string | null }).userId
      if (userId) club.extraUserIds.push(userId)
    }
    const mails = capturedTo(families.toInvite.map((row) => String(row.email)))
    expect(mails.map((mail) => mail.to).sort()).toEqual(families.toInvite.map((row) => String(row.email)).sort())
    expect(capturedTo([String(families.noBirthDate.email)])).toHaveLength(0)
    for (const guardian of [families.noEmail, families.noBirthDate, families.sharedEmail]) {
      const person = await getPerson(request, admin, guardian.personId)
      expect((person.body as { account?: { state?: string } }).account?.state ?? 'none', guardian.firstName).toBe(
        'none',
      )
    }

    // Audit: each account through the existing command, marked `bulk`; the run with counts only.
    await expect
      .poll(async () => (await actionLogs(request, admin, families.toInvite[0].personId)).map((row) => row.commandId))
      .toContain('people.persons.create_account')
    const created = (await actionLogs(request, admin, families.toInvite[0].personId)).find(
      (row) => row.commandId === 'people.persons.create_account',
    )
    expect(created?.context).toMatchObject({ actingRole: 'club_admin', bulk: true })
    await expect
      .poll(async () => (await actionLogs(request, admin, club.tenant.organizationId)).map((row) => row.commandId))
      .toContain('people.invitations.bulk_invite')
    const run = (await actionLogs(request, admin, club.tenant.organizationId)).find(
      (row) => row.commandId === 'people.invitations.bulk_invite',
    )
    expect(run?.context).toMatchObject({ selection: 'club', requested: 3, invited: 3, failed: 0, skipped: 0 })
    // The actor's own login is the row's `actorUserName`; the run's context holds no address.
    expect(JSON.stringify(run?.context)).not.toContain('@')

    // A second send of the same ids invites nobody; the preview now lists them as invited.
    const again = await sendBulk(request, admin, { personIds: toInviteIds })
    expect(again.status, JSON.stringify(again.body)).toBe(200)
    expect(again.body?.invited).toBe(0)
    expect(again.body?.failed).toEqual([])
    expect(again.body?.skipped?.map((row) => row.category)).toEqual(['invited', 'invited', 'invited'])
    expect(capturedTo(families.toInvite.map((row) => String(row.email)))).toHaveLength(3)
    const after = await previewBulk(request, admin)
    expect(after.body?.counts).toMatchObject({ toInvite: 0, invited: 3, joined: 1 })
  } finally {
    await club.cleanup()
  }
})
