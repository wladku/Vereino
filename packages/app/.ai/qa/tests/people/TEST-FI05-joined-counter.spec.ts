import { expect, test } from '@playwright/test'
import { bulkFamilies, bulkStaff, familiesSummary, sendBulk, type SummaryRow } from '../_fixtures/bulk-invitations'
import { createClub } from '../_fixtures/club'

// Family invitations after the import spec phase 2 (#1847; REQ-FI04, REQ-FI06, DD-FI06, AC-FI05): TEST-FI05 — the joined
// counter per group for the administrator, the coordinator of the section and the coach of Orliki. On the TEST-FI01
// families, with Bogdan invited: Orliki has Ala (Jan active → joined), Bartek (Bogdan invited) and Celina (Cezary without
// e-mail); Żaki has Darek, Ela and Franek, whose guardians have an e-mail and no account (not invited yet). The coach
// sees Orliki only; a group of another club, or outside the reach, reads an empty list; a member gets 403. The answer
// holds counts and names of groups and sections only — no person's name or e-mail.
test.describe.configure({ timeout: 420_000 })

test('TEST-FI05 the counter shows joined, invited, not invited and no e-mail per group for each reach', async ({
  request,
}) => {
  const club = await createClub(request, 'test-fi05')
  const other = await createClub(request, 'test-fi05-b')
  try {
    const families = await bulkFamilies(request, club, 'test-fi05')
    const bogdan = families.toInvite.find((guardian) => guardian.firstName === 'Bogdan')
    const invited = await sendBulk(request, club.adminToken, { personIds: [String(bogdan?.personId)] })
    expect(invited.status, JSON.stringify(invited.body)).toBe(200)
    expect(invited.body?.invited).toBe(1)
    const { coach, coordinator } = await bulkStaff(request, club, families)

    const orliki: SummaryRow = {
      groupId: families.orliki,
      groupName: 'Orliki',
      sectionId: families.section,
      sectionName: 'Piłka nożna',
      families: 3,
      joined: 1,
      invited: 1,
      notInvited: 0,
      noEmail: 1,
    }
    const zaki: SummaryRow = {
      groupId: families.zaki,
      groupName: 'Żaki',
      sectionId: families.section,
      sectionName: 'Piłka nożna',
      families: 3,
      joined: 0,
      invited: 0,
      notInvited: 3,
      noEmail: 0,
    }

    // The administrator and the coordinator of the section: both groups, by section then group name.
    for (const token of [club.adminToken, coordinator.token]) {
      const summary = await familiesSummary(request, token)
      expect(summary.status, JSON.stringify(summary.body)).toBe(200)
      expect(summary.body).toMatchObject({ items: [orliki, zaki], total: 2, page: 1, totalPages: 1 })
      const text = JSON.stringify(summary.body)
      expect(text).not.toContain('@')
      for (const name of ['Anna', 'Bogdan', 'Cezary', 'Ala', 'Bartek']) expect(text).not.toContain(name)
    }
    // Narrowed to one group, or to the section.
    expect((await familiesSummary(request, club.adminToken, `groupId=${families.zaki}`)).body?.items).toEqual([zaki])
    expect((await familiesSummary(request, coordinator.token, `sectionId=${families.section}`)).body?.items).toEqual([
      orliki,
      zaki,
    ])

    // The coach of Orliki: Orliki only; Żaki is outside the reach and reads nothing.
    const coachView = await familiesSummary(request, coach.token)
    expect(coachView.status, JSON.stringify(coachView.body)).toBe(200)
    expect(coachView.body?.items).toEqual([orliki])
    expect((await familiesSummary(request, coach.token, `groupId=${families.zaki}`)).body?.items).toEqual([])

    // Another club's administrator: this club's group and section read an empty list (D-034), never 403.
    for (const query of [`groupId=${families.orliki}`, `sectionId=${families.section}`]) {
      const foreign = await familiesSummary(request, other.adminToken, query)
      expect(foreign.status, JSON.stringify(foreign.body)).toBe(200)
      expect(foreign.body?.items).toEqual([])
    }

    // A guardian (no `people.invitations.share`): 403; a malformed id: 400.
    expect((await familiesSummary(request, families.joined.token)).status).toBe(403)
    expect((await familiesSummary(request, club.adminToken, 'groupId=not-a-uuid')).status).toBe(400)
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
