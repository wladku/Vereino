import { spawnSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays } from '../_fixtures/activities'
import {
  APP_ROOT,
  birthDateTurning,
  calendarDate,
  createClub,
  createPerson,
  mercato,
  type Club,
} from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import {
  confirmPassword,
  invitedGuardianOf,
  linkFor,
  startLink,
  type InvitedGuardian,
} from '../_fixtures/invitation-links'
import { createGuardianship } from '../_fixtures/people'

// Counts-only activation report (gap analysis round 3, P27; owner decision 2026-12-27; #2050): the shell-only
// `people invitations status --tenant --org` over the family contacts of one club. Six children in a group: one guardian
// activates without a link (the first e-mail), one through a personal link a staff member took, one through a link the
// reminder job issued (no creator), one is still invited, one guardian's every link has ended (expired), and one
// guardian of two children counts once. The answer is counts only: no name, e-mail or id; without `status`, `--tenant`
// or `--org` the command refuses with its usage text, which states the limits of the split.
test.describe.configure({ timeout: 300_000 })

type StatusCounts = {
  invited: number
  activatedFirstEmail: number
  activatedReminderLink: number
  activatedStaffLink: number
  stillInvited: number
  expired: number
}

function status(club: Club): { counts: StatusCounts; raw: string } {
  const counts = mercato([
    'people',
    'invitations',
    'status',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
  ]) as StatusCounts
  return { counts, raw: JSON.stringify(counts) }
}

test('ISSUE-2050 people invitations status splits activation by channel, counts only', async ({ request }) => {
  const club = await createClub(request, 'issue-2050')
  try {
    const admin = club.adminToken
    const section = await createStructure(request, admin, 'sections', { name: 'Piłka nożna' })
    const groupId = await createGroup(request, admin, { sectionId: section, name: 'Orliki', kind: 'team' })
    const since = addDays(calendarDate(), -40)
    const child = async (firstName: string) => {
      const personId = await createPerson(request, admin, {
        firstName,
        lastName: 'Aktywacja',
        birthDate: birthDateTurning(9),
      })
      await addMembership(request, admin, { groupId, personId, role: 'participant', validFrom: since })
      return personId
    }
    const guardian = async (childName: string, firstName: string) =>
      invitedGuardianOf(request, club, await child(childName), { firstName, lastName: 'Rodzic' })

    const firstEmail = await guardian('Ala', 'Pierwszomailowa')
    const staff = await guardian('Bartek', 'Trenerska')
    const reminder = await guardian('Celina', 'Przypomniana')
    const waiting = await guardian('Darek', 'Czekajaca')
    const expired = await guardian('Ela', 'Wygasla')
    // A guardian of two children counts once (still invited: the invitation e-mail's setup link is live).
    const twoChildren = await guardian('Franek', 'Dwojga')
    await createGuardianship(request, admin, {
      guardianPersonId: twoChildren.personId,
      wardPersonId: await child('Gosia'),
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: calendarDate(-30),
    })

    // Nothing activated yet: every contact is still invited (the invitation e-mail's setup link lives 48 hours).
    const before = status(club)
    expect(before.counts).toEqual({
      invited: 6,
      activatedFirstEmail: 0,
      activatedReminderLink: 0,
      activatedStaffLink: 0,
      stillInvited: 6,
      expired: 0,
    })

    // The first e-mail: the account sets its password without any personal link.
    await activateWithoutLink(firstEmail)
    // A staff member's link: taken by the administrator, opened, password set.
    await activateThroughLink(request, admin, staff)
    // The reminder job's link: the same, then the link loses its creator as the job's own links have none (Q-FI05).
    await activateThroughLink(request, admin, reminder)
    await withClient((client) =>
      client.query(`update people_invitation_links set created_by_user_id = null where person_id = $1`, [
        reminder.personId,
      ]),
    )
    // Still invited with a live personal link only (the setup links ended).
    await linkFor(request, admin, waiting.personId)
    await endSetupLinks(waiting)
    // Expired: a personal link that has died and no live setup link.
    await linkFor(request, admin, expired.personId)
    await endSetupLinks(expired)
    await withClient((client) =>
      client.query(`update people_invitation_links set expires_at = now() - interval '1 minute' where person_id = $1`, [
        expired.personId,
      ]),
    )

    const after = status(club)
    expect(after.counts).toEqual({
      invited: 6,
      activatedFirstEmail: 1,
      activatedReminderLink: 1,
      activatedStaffLink: 1,
      stillInvited: 2,
      expired: 1,
    })
    // Counts only: no e-mail, name or id of the club or a person.
    expect(after.raw).not.toContain('@')
    for (const contact of [firstEmail, staff, reminder, waiting, expired, twoChildren]) {
      expect(after.raw).not.toContain(contact.personId)
      expect(after.raw).not.toContain(contact.userId)
      expect(after.raw).not.toContain(contact.firstName)
    }
    expect(after.raw).not.toContain(club.tenant.organizationId)

    // Without `status`, `--tenant` or `--org` the command refuses and prints its usage with the limits of the split.
    for (const args of [
      ['invitations', '--tenant', club.tenant.tenantId, '--org', club.tenant.organizationId],
      ['invitations', 'status', '--tenant', club.tenant.tenantId],
    ]) {
      const refused = runMercato(['people', ...args])
      expect(refused.status, refused.stdout).not.toBe(0)
      expect(refused.stderr).toContain('Usage: mercato people invitations status')
      expect(refused.stderr).toContain('Limits:')
    }
  } finally {
    await club.cleanup()
  }
})

/** Sets a password straight on the platform user, as the platform's own setup page does after the first e-mail. */
async function activateWithoutLink(contact: InvitedGuardian): Promise<void> {
  await withClient((client) =>
    client.query(`update users set password_hash = 'x-not-a-real-hash', last_login_at = now() where id = $1`, [
      contact.userId,
    ]),
  )
}

async function activateThroughLink(
  request: Parameters<typeof linkFor>[0],
  token: string,
  contact: InvitedGuardian,
): Promise<void> {
  const href = await linkFor(request, token, contact.personId)
  const started = await startLink(request, href)
  expect(started.status, JSON.stringify(started.body)).toBe(200)
  await confirmPassword(request, String(started.body?.url))
}

async function endSetupLinks(contact: InvitedGuardian): Promise<void> {
  await withClient((client) =>
    client.query(`update password_resets set used_at = now() where user_id = $1 and used_at is null`, [contact.userId]),
  )
}

/** `yarn mercato` without the fixture's exit check, for the refused calls. */
function runMercato(args: string[]) {
  return spawnSync('yarn', ['mercato', ...args], {
    cwd: APP_ROOT,
    env: { ...process.env, OM_LOG_DESTINATION: 'stderr' },
    encoding: 'utf8',
    timeout: 180_000,
  })
}
