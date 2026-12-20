import { expect, test } from '@playwright/test'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { getOccurrence, moveOccurrence } from '../_fixtures/activities'
import { bothSeries, familyFor, firstSession } from '../_fixtures/attendance'
import { call, createClub, mercato } from '../_fixtures/club'
import { signInBrowser, signOutBrowser } from '../_fixtures/club-structure'
import { getMe, putMe } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// Issue #1801 (club spec REQ-037, DD-39; the TEST-052 cases for the group page): a coach finds a parent's phone on the
// group's roster, not only on a session's attendance list. `GET /api/activities/groups/{id}/guardian-contacts` answers
// a coach of that group only: the consenting guardian with the wards of the group's participants today, nothing of a
// guardian who did not consent. A coach of another group, the section's coordinator, the administrator without the
// coach role and a coach assigned to one session of the group get 403. A withdrawn consent empties the next read. Every
// read commits one `activities_contact_access_log` row with the group (no session), actor, role and person ids — never
// the values. On the phone the coach's group page shows the section, reads only on request, and an empty list says how
// a guardian switches the sharing on; the coordinator's group page shows no section and reads nothing.
test.describe.configure({ timeout: 300_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type ContactsPage = {
  items?: {
    personId: string
    phone: string | null
    email: string | null
    wards: { personId: string }[]
  }[]
  code?: string
}

type LogRow = {
  id: string
  actorUserId: string
  actingRole: string
  occurrenceId: string | null
  groupId: string | null
  resourceKind: string
  resourceIds: string[]
  purpose: string
}

const A_PHONE = '+48 600 100 210'
const B_PHONE = '+48 600 300 410'

function readGroupContacts(request: Parameters<typeof call>[0], token: string, groupId: string) {
  return call<ContactsPage>(request, 'GET', `/api/activities/groups/${groupId}/guardian-contacts`, token)
}

test('ISSUE-1801 the group coach reads the consenting guardian from the group, everyone else gets 403, withdrawal hides, every read is logged with the group and ids only', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1801')
  try {
    const family = await familyFor(request, club)
    const meA = await getMe(request, family.guardian.token)
    const consented = await putMe(
      request,
      family.guardian.token,
      { shareContactWithCoaches: true, phone: A_PHONE },
      meA.body?.person.updatedAt,
    )
    expect(consented.status, JSON.stringify(consented.body)).toBe(200)
    const meB = await getMe(request, family.other.guardian.token)
    const phoneOnly = await putMe(request, family.other.guardian.token, { phone: B_PHONE }, meB.body?.person.updatedAt)
    expect(phoneOnly.status, JSON.stringify(phoneOnly.body)).toBe(200)

    // The coach of Żaki, with no session planned yet: A's phone and e-mail with both wards; nothing of B.
    const read = await readGroupContacts(request, family.coach.token, family.zaki)
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(read.body?.items).toHaveLength(1)
    const contact = read.body?.items?.[0]
    expect(contact).toMatchObject({ personId: family.guardian.personId, phone: A_PHONE, email: family.guardian.email })
    expect(contact?.wards.map((ward) => ward.personId).sort()).toEqual(
      [family.younger.personId, family.elder.personId].sort(),
    )
    expect(JSON.stringify(read.body)).not.toContain(B_PHONE)

    // The pool instructor assigned to one Żaki session coaches that session, not the group.
    const { training } = await bothSeries(request, club, family)
    const session = firstSession(training.sessions)
    const current = await getOccurrence(request, club.adminToken, session.id)
    const assigned = await moveOccurrence(
      request,
      family.academyCoordinator.token,
      session.id,
      { coachPersonId: family.instructor.personId },
      current.body?.updatedAt,
    )
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200)

    // A coach of another group (also assigned to one session), the coordinator, the administrator: 403, nothing read.
    for (const token of [family.instructor.token, family.academyCoordinator.token, club.adminToken]) {
      const refused = await readGroupContacts(request, token, family.zaki)
      expect(refused.status, JSON.stringify(refused.body)).toBe(403)
      expect(JSON.stringify(refused.body)).not.toContain(A_PHONE)
    }
    // An unknown group answers like a group of another club.
    const unknown = await readGroupContacts(request, family.coach.token, '00000000-0000-4000-8000-000000000000')
    expect(unknown.status).toBe(404)

    // A withdraws the consent: the next read is empty.
    const meA2 = await getMe(request, family.guardian.token)
    const withdrawn = await putMe(
      request,
      family.guardian.token,
      { shareContactWithCoaches: false },
      meA2.body?.person.updatedAt,
    )
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200)
    const after = await readGroupContacts(request, family.coach.token, family.zaki)
    expect(after.status, JSON.stringify(after.body)).toBe(200)
    expect(after.body?.items).toEqual([])

    // Two reads, two rows naming the group and no session; the refused reads wrote nothing; no values.
    const scope = ['--tenant', club.tenant.tenantId, '--org', club.tenant.organizationId]
    const log = mercato(['activities', 'contact-access-log', ...scope, '--group', family.zaki]) as { rows?: LogRow[] }
    expect(log.rows).toHaveLength(2)
    const second = log.rows?.at(0)
    const first = log.rows?.at(1)
    if (!first || !second) throw new Error('[test] two log rows expected')
    for (const row of [first, second]) {
      expect(row).toMatchObject({
        actorUserId: family.coach.userId,
        actingRole: 'coach',
        occurrenceId: null,
        groupId: family.zaki,
        resourceKind: 'people:person',
        purpose: 'coach_contacts',
      })
    }
    expect(first.resourceIds).toEqual([family.guardian.personId])
    expect(second.resourceIds).toEqual([])
    const all = mercato(['activities', 'contact-access-log', ...scope]) as { rows?: LogRow[] }
    expect(all.rows).toHaveLength(2)
    const serialized = JSON.stringify(all)
    expect(serialized).not.toContain(A_PHONE)
    expect(serialized).not.toContain(family.guardian.email)
  } finally {
    await club.cleanup()
  }
})

test('ISSUE-1801 the coach opens the guardians’ contacts on the group page on a phone: the empty list says how to share, then the consenting guardian with tap-to-call; the coordinator sees no section; axe in both schemes', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'issue-1801-ui')
  try {
    const family = await familyFor(request, club)
    const scope = ['--tenant', club.tenant.tenantId, '--org', club.tenant.organizationId]
    page.setDefaultTimeout(30_000)

    // The coordinator's group page: the roster, but no contacts section and no read.
    await signInBrowser(page, request, club, family.academyCoordinator.userId, family.academyCoordinator.email)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(`/club/groups/${family.zaki}`)
    await expect(page.getByTestId('club-roster-member').first()).toBeVisible()
    await expect(page.getByTestId('club-contacts')).toHaveCount(0)

    // The coach: the section is there, nothing is read until asked; nobody consented yet → the how-to-share hint.
    await signOutBrowser(page)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await prepareForAccessibilityScan(page)
    await page.goto(`/club/groups/${family.zaki}`)
    const section = page.getByTestId('club-contacts')
    await expect(section).toBeVisible()
    const before = mercato(['activities', 'contact-access-log', ...scope]) as { rows?: unknown[] }
    expect(before.rows).toEqual([])
    await section.getByRole('button', { name: uiText('activities.club.contacts.show') }).click()
    await expect(section.getByTestId('club-contacts-empty')).toContainText(
      uiText('activities.club.contacts.emptyGroup'),
    )
    await expect(section.getByTestId('club-contacts-how-to-share')).toBeVisible()

    // Guardian A consents; the next read shows A with tap-to-call.
    const me = await getMe(request, family.guardian.token)
    const consented = await putMe(
      request,
      family.guardian.token,
      { shareContactWithCoaches: true, phone: A_PHONE },
      me.body?.person.updatedAt,
    )
    expect(consented.status, JSON.stringify(consented.body)).toBe(200)

    const violations: Record<string, unknown> = {}
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.reload()
      await section.getByRole('button', { name: uiText('activities.club.contacts.show') }).click()
      const contact = section.getByTestId('club-contact')
      await expect(contact).toHaveCount(1)
      await expect(contact).toContainText(family.guardian.email)
      const phone = contact.getByTestId('club-contact-phone')
      await expect(phone).toHaveText(A_PHONE)
      await expect(phone).toHaveAttribute('href', 'tel:+48600100210')
      const found = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
      if (found.length > 0) violations[`group contacts (${colorScheme})`] = found
    }
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 320, height: 720 })
    await expectNoPageOverflow(page)
    expect(violations).toEqual({})

    // Three reads by the coach (the empty one and one per scheme), each naming the group.
    const logged = mercato(['activities', 'contact-access-log', ...scope, '--group', family.zaki]) as {
      rows?: LogRow[]
    }
    expect(logged.rows).toHaveLength(3)
    expect(logged.rows?.every((row) => row.actorUserId === family.coach.userId && row.occurrenceId === null)).toBe(true)
  } finally {
    await club.cleanup()
  }
})
