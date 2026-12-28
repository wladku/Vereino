import { expect, test } from '@playwright/test'
import { setRoleAclFeatures } from '@open-mercato/core/helpers/integration/authFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays } from '../_fixtures/activities'
import {
  actionLogs,
  birthDateTurning,
  calendarDate,
  createClub,
  createPerson,
  getPerson,
  mercato,
  type Club,
} from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import {
  confirmPassword,
  invitedGuardianOf,
  linkFor,
  startLink,
  type InvitedGuardian,
} from '../_fixtures/invitation-links'
import { updateClubSettings } from '../_fixtures/members'
import { capturedTo } from '../_fixtures/messaging'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// Family invitations after the import spec phase 3 (#1848; REQ-FI05, DD-FI05, DD-FI08, Q-FI05, AC-FI06, AC-FI07):
// TEST-FI07 — guardians of children in a group whose accounts were invited 4, 5, 19 and 20 days ago, and one invited
// 10 days ago who holds a live personal link a coach shared. The job command `people.invitations.remind`, run through
// its CLI: a dry run, a run with the production switch off and a run with the club setting 0 send nothing; a real run
// sends exactly one reminder each to the 5- and 19-day guardians (N = 5, window N…N + 14), with a fresh 7-day link that
// no staff member issued; a second run sends nothing; once the shared link has died the 10-day guardian is reminded
// too; the link in the captured e-mail activates the account; every run is audited with counts only; the administrator
// sets N on `/backend/club/settings`.
test.describe.configure({ timeout: 420_000 })

type RemindResult = {
  dryRun: boolean
  switchOn: boolean
  days: number
  counts: {
    reminded: number
    skippedSent: number
    skippedOutsideWindow: number
    skippedLiveLink: number
    failed: number
  }
}

const ON = { VEREINO_INVITATION_REMINDERS: 'on' }

function remind(club: Club, options: { dryRun?: boolean; env?: Record<string, string> } = {}): RemindResult {
  return mercato(
    [
      'people',
      'invitation-reminders',
      '--tenant',
      club.tenant.tenantId,
      '--org',
      club.tenant.organizationId,
      ...(options.dryRun ? ['--dry-run'] : []),
    ],
    options.env ?? ON,
  ) as RemindResult
}

/** The end of the reminder's subject after the club's name, in either language. */
const REMINDER_SUBJECT_ENDS = (['en', 'pl'] as const).map((locale) =>
  uiTextIn(locale, 'people.email.invitationReminder.subject').replace('{club}', ''),
)

/**
 * The reminder e-mails (they carry a personal link `/club/i/…`) captured for one guardian; the first invitation carries
 * one too (#2049), so the subject tells them apart.
 */
function reminderMails(guardian: InvitedGuardian) {
  return capturedTo([guardian.email]).filter(
    (mail) =>
      REMINDER_SUBJECT_ENDS.some((end) => mail.subject.endsWith(end)) &&
      mail.links.some((link) => link.includes('/club/i/')),
  )
}

async function reminderDispatches(club: Club): Promise<number> {
  return withClient(async (client) => {
    const rows = await client.query<{ count: string }>(
      `select count(*)::text as count from foundation_dispatches
        where tenant_id = $1 and organization_id = $2 and idempotency_key like 'people:invitation-reminder:%'`,
      [club.tenant.tenantId, club.tenant.organizationId],
    )
    return Number(rows.rows[0]?.count ?? 0)
  })
}

test('TEST-FI07 one reminder after N days to families who have not joined, never a second one', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-fi07')
  try {
    const admin = club.adminToken
    const section = await createStructure(request, admin, 'sections', { name: 'Piłka nożna' })
    const groupId = await createGroup(request, admin, { sectionId: section, name: 'Orliki', kind: 'team' })
    const since = addDays(calendarDate(), -40)

    // Five children in the group, each with a guardian whose account the administrator created (invited, no password).
    const guardianOf = async (childName: string, guardianName: string, invitedDaysAgo: number) => {
      const child = await createPerson(request, admin, {
        firstName: childName,
        lastName: 'Przypomnienie',
        birthDate: birthDateTurning(9),
      })
      await addMembership(request, admin, { groupId, personId: child, role: 'participant', validFrom: since })
      const guardian = await invitedGuardianOf(request, club, child, { firstName: guardianName, lastName: 'Rodzic' })
      // The account and the 7-day personal link its first invitation e-mail carried (#2049) were made that day.
      await withClient(async (client) => {
        await client.query(`update users set created_at = now() - make_interval(days => $2::int) where id = $1`, [
          guardian.userId,
          invitedDaysAgo,
        ])
        await client.query(
          `update people_invitation_links
              set created_at = created_at - make_interval(days => $2::int),
                  expires_at = expires_at - make_interval(days => $2::int)
            where person_id = $1`,
          [guardian.personId, invitedDaysAgo],
        )
      })
      return guardian
    }
    const four = await guardianOf('Ala', 'Czterodniowa', 4)
    const five = await guardianOf('Bartek', 'Pieciodniowy', 5)
    const nineteen = await guardianOf('Celina', 'Dziewietnastodniowa', 19)
    const twenty = await guardianOf('Darek', 'Dwudziestodniowy', 20)
    const shared = await guardianOf('Ela', 'Udostepniona', 10)
    // A coach (here the administrator) shared a personal link with the 10-day guardian: it is not replaced.
    await linkFor(request, admin, shared.personId)
    const everyone = [four, five, nineteen, twenty, shared]
    const expectedSkips = { skippedOutsideWindow: 2, skippedLiveLink: 1, skippedSent: 0, failed: 0 }

    // A dry run counts the two due reminders and sends nothing.
    const dry = remind(club, { dryRun: true })
    expect(dry).toMatchObject({ dryRun: true, switchOn: true, days: 5, counts: { reminded: 2, ...expectedSkips } })
    // The production switch off: the same counts, nothing sent (spec *Rollout*, Q-FI06).
    const off = remind(club, { env: { VEREINO_INVITATION_REMINDERS: 'off' } })
    expect(off).toMatchObject({ dryRun: false, switchOn: false, days: 5, counts: { reminded: 2, ...expectedSkips } })
    // The club setting 0: no reminder at all.
    const zero = await updateClubSettings(request, admin, { invitationReminderDays: 0 })
    expect(zero.status, JSON.stringify(zero.body)).toBe(200)
    expect(remind(club)).toMatchObject({ days: 0, counts: { reminded: 0, skippedOutsideWindow: 0, skippedSent: 0 } })
    expect(await reminderDispatches(club)).toBe(0)
    // Outside 0–30 the setting is refused.
    expect((await updateClubSettings(request, admin, { invitationReminderDays: 31 })).status).toBe(400)
    const restored = await updateClubSettings(request, admin, { invitationReminderDays: 5 })
    expect(restored.status, JSON.stringify(restored.body)).toBe(200)

    // The real run: exactly the 5- and 19-day guardians, one e-mail each.
    const first = remind(club)
    expect(first).toMatchObject({ dryRun: false, switchOn: true, days: 5, counts: { reminded: 2, ...expectedSkips } })
    await expect.poll(() => reminderMails(five).length, { timeout: 60_000 }).toBe(1)
    await expect.poll(() => reminderMails(nineteen).length, { timeout: 60_000 }).toBe(1)
    for (const guardian of [four, twenty, shared]) expect(reminderMails(guardian), guardian.firstName).toHaveLength(0)
    // The 5-day guardian's first invitation link was still live (2 days left) and did not hold the reminder back
    // (#2049); the reminder's link replaced it.
    const firstLinks = await withClient(async (client) => {
      const rows = await client.query<{ revoked: boolean; live: boolean }>(
        `select revoked_at is not null as revoked, expires_at > now() as live from people_invitation_links
          where person_id = $1 and created_by_user_id is not null`,
        [five.personId],
      )
      return rows.rows
    })
    expect(firstLinks).toEqual([{ revoked: true, live: true }])
    // The reminder's link was issued by the job, not by a staff member (Q-FI05).
    const issuedBy = await withClient(async (client) => {
      const rows = await client.query<{ person_id: string; created_by_user_id: string | null }>(
        `select person_id, created_by_user_id from people_invitation_links
          where person_id = any($1::uuid[]) and revoked_at is null and deleted_at is null`,
        [[five.personId, nineteen.personId]],
      )
      return rows.rows
    })
    expect(issuedBy).toHaveLength(2)
    for (const row of issuedBy) expect(row.created_by_user_id).toBeNull()

    // A second run sends nothing: both are already reminded.
    const second = remind(club)
    expect(second.counts).toMatchObject({ reminded: 0, skippedSent: 2, skippedLiveLink: 1, skippedOutsideWindow: 2 })
    expect(await reminderDispatches(club)).toBe(2)

    // Once the shared link has died, the 10-day guardian is reminded, still inside the window.
    await withClient((client) =>
      client.query(`update people_invitation_links set expires_at = now() - interval '1 minute' where person_id = $1`, [
        shared.personId,
      ]),
    )
    const third = remind(club)
    expect(third.counts).toMatchObject({ reminded: 1, skippedSent: 2, skippedLiveLink: 0, skippedOutsideWindow: 2 })
    await expect.poll(() => reminderMails(shared).length, { timeout: 60_000 }).toBe(1)
    expect(reminderMails(five)).toHaveLength(1)

    // The link in the e-mail works: it starts the activation and the password makes the account active.
    const mail = reminderMails(five)[0]
    const href = mail.links.find((link) => link.includes('/club/i/')) as string
    expect(mail.text).not.toContain(five.lastName)
    const started = await startLink(request, href)
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    await confirmPassword(request, String(started.body?.url))
    const person = await getPerson(request, admin, five.personId)
    expect((person.body as { account?: { state?: string } }).account?.state).toBe('active')

    // Every run is audited with counts only. The entries are the system actor's, so the administrator reads them with
    // `audit_logs.view_tenant` (lesson `audit-actions-list-needs-view-tenant`, as TEST-086).
    await setRoleAclFeatures(request, club.superToken, {
      roleId: club.tenant.roleId,
      features: ['audit_logs.view_self', 'audit_logs.undo_self', 'audit_logs.view_tenant'],
    })
    await expect
      .poll(
        async () =>
          (await actionLogs(request, admin, club.tenant.organizationId)).filter(
            (row) => row.commandId === 'people.invitations.remind',
          ).length,
      )
      .toBe(6)
    const runs = (await actionLogs(request, admin, club.tenant.organizationId)).filter(
      (row) => row.commandId === 'people.invitations.remind',
    )
    for (const run of runs) {
      expect(run.context).toMatchObject({ actingRole: 'system' })
      const text = JSON.stringify(run.context)
      expect(text).not.toContain('@')
      for (const guardian of everyone) expect(text).not.toContain(guardian.personId)
    }

    // The setting on the club settings page (last: the browser sign-in ends the administrator's API token).
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto('/backend/club/settings')
    const field = page.locator('[data-crud-field-id="invitationReminderDays"]')
    await expect(field).toContainText(uiText('club_core.settings.fields.invitationReminderDays'))
    await expect(field.locator('input')).toHaveValue('5')
    await field.locator('input').fill('7')
    await page
      .getByRole('button', { name: uiText('club_core.settings.save', { exact: true }) })
      .first()
      .click()
    await expect(page.getByText(uiText('club_core.settings.flash.saved')).first()).toBeVisible()
    const stored = await withClient(async (client) => {
      const rows = await client.query<{ days: number }>(
        'select invitation_reminder_days as days from club_core_club_settings where organization_id = $1',
        [club.tenant.organizationId],
      )
      return rows.rows[0]?.days
    })
    expect(stored).toBe(7)
  } finally {
    await club.cleanup()
  }
})
