import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { capturedCount, getAuthToken } from '../_fixtures/auth'
import { call, uniqueSuffix } from '../_fixtures/club'
import { linkFor, startLink, confirmPassword } from '../_fixtures/invitation-links'
import {
  createPilotClub,
  deletePilotClubs,
  seedPilot,
  seededCounts,
  writeProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PL01, TEST-PL03, TEST-PL06 (pilot club seed spec phase 1, PL-REQ-01, 03, 04, 05, 06, 12, PL-AC-01, 03, 04, 05,
// 06, 09; #968): `club_core seed-pilot` turns a fresh club into a pilot club — display data, place, section, season,
// two groups, an opponent, 18 fictional children with guardians without e-mail, "Rodzic Testowy" as guardian and main
// payer of one child in each group, the test coach coaching both groups, a second coach, and two invited test accounts
// with no e-mail sent. A dry run writes nothing (TEST-PL06), a second run writes nothing, and another club stays
// untouched (TEST-PL03). The club's administrator activates the test coach with the personal invitation link.
test.describe.configure({ timeout: 900_000 })

type Seeded = {
  status: string
  counts: Record<string, { created: number; existing: number }>
  sectionId: string
  groups: { key: string; name: string; id: string; children: number }[]
  testCoach: { personId: string; userId: string; email: string; name: string }
  testParent: { personId: string; userId: string; email: string; name: string }
  testChildren: { name: string; group: string; personId: string }[]
}

async function personRows(organizationId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ email: string | null; phone: string | null; birth_date: string | null }>(
      `select email, phone, birth_date::text as birth_date from people_persons where organization_id = $1 and deleted_at is null`,
      [organizationId],
    )
    return rows
  })
}

async function rolesOf(userId: string): Promise<string[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ name: string }>(
      `select r.name from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = $1 and ur.deleted_at is null`,
      [userId],
    )
    return rows.map((row) => row.name).sort()
  })
}

async function invitedUser(userId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ password_hash: string | null; resets: string }>(
      `select u.password_hash, (select count(*)::text from password_resets p where p.user_id = u.id) as resets
         from users u where u.id = $1`,
      [userId],
    )
    return rows[0]
  })
}

test('TEST-PL01 seed-pilot seeds a fresh club once, writes nothing on a dry run or a re-run, and leaves another club alone', async ({
  request,
}) => {
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const clubA = createPilotClub(`pl01-a-${suffix}`)
    clubs.push(clubA)
    const clubB = createPilotClub(`pl01-b-${suffix}`)
    clubs.push(clubB)
    const profile = writeProfile(suffix)
    const before = { a: await seededCounts(clubA.organizationId), b: await seededCounts(clubB.organizationId) }

    // TEST-PL06: the dry run prints the plan and writes nothing, not even the anchor.
    const dry = seedPilot(clubA.slug, profile.path, { dryRun: true })
    expect(dry.exitCode, JSON.stringify(dry.output) + dry.stderr.slice(-2000)).toBe(0)
    expect(dry.output).toMatchObject({
      status: 'dry-run',
      slug: clubA.slug,
      alreadySeeded: 0,
      planned: { groups: 2, children: 18, guardians: 17, coaches: 2, accounts: 2, memberships: 21 },
    })
    expect(await seededCounts(clubA.organizationId)).toEqual(before.a)

    // The first run seeds the club.
    const first = seedPilot(clubA.slug, profile.path)
    expect(first.exitCode, JSON.stringify(first.output) + first.stderr.slice(-3000)).toBe(0)
    const seeded = first.output as unknown as Seeded
    expect(seeded.status).toBe('seeded')
    expect(seeded.counts.Person).toEqual({ created: 37, existing: 0 })
    expect(seeded.counts.Guardianship).toEqual({ created: 18, existing: 0 })
    expect(seeded.counts.User).toEqual({ created: 2, existing: 0 })
    expect(seeded.groups.map((group) => [group.name, group.children])).toEqual([
      ['Żaki', 9],
      ['Orliki', 9],
    ])
    expect(seeded.testChildren.map((child) => child.group)).toEqual(['Żaki', 'Orliki'])
    expect(seeded.testParent.name).toBe('Rodzic Testowy')
    expect(seeded.testCoach.name).toBe('Marek Trener (test)')

    const after = await seededCounts(clubA.organizationId)
    expect(after.people_persons - before.a.people_persons).toBe(37)
    expect(after.people_guardianships).toBe(18)
    expect(after.groups_groups).toBe(2)
    expect(after.groups_memberships).toBe(21)
    expect(after.people_role_assignments - before.a.people_role_assignments).toBe(2)
    expect(after.users - before.a.users).toBe(2)

    // Only the administrator and the two test persons carry an e-mail (stored encrypted); nobody has a phone.
    const persons = await personRows(clubA.organizationId)
    expect(persons.filter((person) => person.email !== null)).toHaveLength(3)
    expect(persons.every((person) => person.phone === null)).toBe(true)

    // The test accounts are invited (no password, no reset token) and no e-mail went to either address.
    for (const account of [seeded.testCoach, seeded.testParent]) {
      const user = await invitedUser(account.userId)
      expect(user?.password_hash).toBeNull()
      expect(user?.resets).toBe('0')
    }
    expect(capturedCount(profile.coachEmail)).toBe(0)
    expect(capturedCount(profile.parentEmail)).toBe(0)
    expect(await rolesOf(seeded.testCoach.userId)).toEqual(expect.arrayContaining(['vereino_coach']))
    expect(await rolesOf(seeded.testParent.userId)).toEqual(expect.arrayContaining(['vereino_payer']))

    // TEST-PL03: the other club is untouched.
    expect(await seededCounts(clubB.organizationId)).toEqual(before.b)

    // A second run creates and changes nothing.
    const second = seedPilot(clubA.slug, profile.path)
    expect(second.exitCode, JSON.stringify(second.output) + second.stderr.slice(-2000)).toBe(0)
    expect(second.output).toMatchObject({ status: 'unchanged' })
    const counts = (second.output as unknown as Seeded).counts
    expect(Object.values(counts).every((count) => count.created === 0)).toBe(true)
    expect(counts.Person).toEqual({ created: 0, existing: 37 })
    expect(await seededCounts(clubA.organizationId)).toEqual(after)
    const dryAgain = seedPilot(clubA.slug, profile.path, { dryRun: true })
    expect(dryAgain.output).toMatchObject({ status: 'dry-run', alreadySeeded: expect.any(Number) })
    expect(Number(dryAgain.output?.alreadySeeded)).toBeGreaterThan(80)

    // The club's administrator activates the test coach with the personal invitation link (#888).
    const adminPassword = `Vereino-${uniqueSuffix()}-Aa1!`
    const reset = await call(request, 'PUT', '/api/auth/users', superToken, {
      data: { id: clubA.adminUserId, password: adminPassword },
    })
    expect(reset.status, JSON.stringify(reset.body)).toBe(200)
    const adminToken = await getAuthToken(request, clubA.adminEmail, adminPassword)
    const url = await linkFor(request, adminToken, seeded.testCoach.personId)
    const started = await startLink(request, url)
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const password = await confirmPassword(request, String(started.body?.url))
    const coachToken = await getAuthToken(request, profile.coachEmail, password)
    const groups = await call<{ items: { id: string }[] }>(request, 'GET', '/api/groups/groups', coachToken)
    expect(groups.status, JSON.stringify(groups.body)).toBe(200)
    expect(groups.body?.items.map((group) => group.id).sort()).toEqual(seeded.groups.map((group) => group.id).sort())
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
