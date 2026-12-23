import { expect, test, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays } from '../_fixtures/activities'
import { bulkFamilies, bulkStaff, idsOf, previewBulk, sendBulk } from '../_fixtures/bulk-invitations'
import {
  assignRole,
  birthDateTurning,
  calendarDate,
  call,
  createClub,
  createPerson,
  getPerson,
} from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { signInBrowser } from '../_fixtures/club-structure'
import { capturedTo } from '../_fixtures/messaging'
import { createGuardianship } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// Family invitations after the import spec phase 2 (#1847; REQ-FI03, Q-FI01, IL-D03, AC-FI04): TEST-FI08 — the
// coordinator of "Piłka nożna" invites the own section's families on the TEST-FI01 fixture, but never Bogdan, whose
// second child swims in the "Pływanie" section, nor Anna, who is also a coach: both are left out of the coordinator's
// plan, and their ids sent anyway are skipped `not_in_plan`, while the administrator still plans them. The coordinator
// invites Ewa only, through `people.persons.create_account` with the coordinator's acting role. The coach of Orliki
// gets 403 from both bulk routes (no `people.invitations.bulk`). The coordinator's preview counts the two families left
// to the administrator (`heldForAdministrator: 2`, a number only, #1902), never those of another section, and the
// administrator's is 0; on the phone (375 px, pl and en) the sheet shows that number in one line.
test.describe.configure({ timeout: 420_000 })

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('TEST-FI08 a coordinator invites only the own sections’ families and a coach cannot send', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-fi08')
  try {
    const admin = club.adminToken
    const families = await bulkFamilies(request, club, 'test-fi08')
    const [anna, bogdan, ewa] = families.toInvite
    const since = addDays(calendarDate(), -30)

    // Bogdan's second child, Kuba, swims in "Basen" of another section; Anna is also a coach of the club.
    const swimming = await createStructure(request, admin, 'sections', { name: 'Pływanie' })
    const pool = await createGroup(request, admin, { sectionId: swimming, name: 'Basen', kind: 'team' })
    const kuba = await createPerson(request, admin, {
      firstName: 'Kuba',
      lastName: 'Bielski',
      birthDate: birthDateTurning(10),
    })
    await addMembership(request, admin, { groupId: pool, personId: kuba, role: 'participant', validFrom: since })
    await createGuardianship(request, admin, {
      guardianPersonId: bogdan.personId,
      wardPersonId: kuba,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: since,
    })
    await assignRole(request, admin, { personId: anna.personId, role: 'coach', validFrom: since })
    const { coach, coordinator } = await bulkStaff(request, club, families)

    // The coordinator's plan of the section, and of the own sections (no parameter): Ewa only, the others as before.
    for (const query of [`sectionId=${families.section}`, '']) {
      const plan = await previewBulk(request, coordinator.token, query)
      expect(plan.status, JSON.stringify(plan.body)).toBe(200)
      expect(idsOf(plan.body?.items?.toInvite)).toEqual([ewa.personId])
      expect(plan.body?.counts).toMatchObject({ toInvite: 1, noEmail: 1, noBirthDate: 1, sharedEmail: 1, joined: 1 })
      // Anna and Bogdan are left to the administrator: counted, never named (#1902).
      expect(plan.body?.heldForAdministrator).toBe(2)
      const listed = JSON.stringify(plan.body)
      for (const excluded of [anna, bogdan]) expect(listed).not.toContain(excluded.personId)
      // No address of a family; only `email.from` (the club's sender in the invitation e-mail preview, #1899) holds an `@`.
      const { email: invitationEmail, ...guardians } = plan.body ?? {}
      expect(JSON.stringify(guardians)).not.toContain('@')
      expect(JSON.stringify({ ...invitationEmail, from: null })).not.toContain('@')
    }
    // The other section is outside the reach: an empty plan.
    const foreignSection = await previewBulk(request, coordinator.token, `sectionId=${swimming}`)
    expect(foreignSection.body?.counts?.toInvite).toBe(0)
    expect(foreignSection.body?.items?.joined).toEqual([])
    expect(foreignSection.body?.heldForAdministrator).toBe(0)
    // The administrator still plans Anna and Bogdan, and holds nobody back.
    const adminPlan = await previewBulk(request, admin)
    expect(idsOf(adminPlan.body?.items?.toInvite)).toEqual([anna.personId, bogdan.personId, ewa.personId].sort())
    expect(adminPlan.body?.heldForAdministrator).toBe(0)

    // Sent anyway: Anna and Bogdan are skipped as unknown; Ewa is invited with the coordinator's acting role.
    const sent = await sendBulk(request, coordinator.token, {
      sectionId: families.section,
      personIds: [anna.personId, bogdan.personId, ewa.personId],
    })
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)
    expect(sent.body?.invited).toBe(1)
    expect(sent.body?.failed).toEqual([])
    expect(sent.body?.skipped).toEqual([
      { personId: anna.personId, category: 'not_in_plan' },
      { personId: bogdan.personId, category: 'not_in_plan' },
    ])
    for (const [guardian, state] of [
      [ewa, 'invited'],
      [anna, 'none'],
      [bogdan, 'none'],
    ] as const) {
      const person = await getPerson(request, admin, guardian.personId)
      const body = person.body as { account?: { state?: string }; userId?: string | null }
      expect(body.account?.state ?? 'none', guardian.firstName).toBe(state)
      if (body.userId) club.extraUserIds.push(body.userId)
    }
    expect(capturedTo([String(ewa.email)])).toHaveLength(1)
    expect(capturedTo([String(anna.email), String(bogdan.email)])).toHaveLength(0)
    // The account's own audit entry names the coordinator as the actor (counted on unencrypted columns only, lesson
    // `action-log-columns-encrypted-at-rest`).
    await expect
      .poll(async () => {
        const result = await withClient((client) =>
          client.query<{ count: string }>(
            'select count(*)::text as count from action_logs where resource_id = $1 and actor_user_id = $2',
            [ewa.personId, coordinator.userId],
          ),
        )
        return Number(result.rows[0]?.count ?? 0)
      })
      .toBeGreaterThan(0)

    // Without a selection the coordinator's send covers the own sections only: Bogdan is still skipped.
    const whole = await sendBulk(request, coordinator.token, { personIds: [bogdan.personId] })
    expect(whole.body).toEqual({
      invited: 0,
      failed: [],
      skipped: [{ personId: bogdan.personId, category: 'not_in_plan' }],
    })

    // A coach cannot preview or send (403); a coordinator cannot use the per-person account route either.
    expect((await previewBulk(request, coach.token)).status).toBe(403)
    expect((await sendBulk(request, coach.token, { personIds: [bogdan.personId] })).status).toBe(403)
    const perPerson = await call(request, 'POST', `/api/people/persons/${bogdan.personId}/account`, coordinator.token, {
      data: { email: String(bogdan.email) },
    })
    expect(perPerson.status).toBe(403)

    // The coordinator on the phone: the sheet shows the number of families left to the club office, pl and en (#1902).
    // Last: the browser sign-in ends the coordinator's API token (lesson `sign-in-browser-ends-the-api-token`).
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, coordinator.userId, coordinator.email)
    for (const locale of ['pl', 'en'] as const) {
      await setLocale(page, locale)
      await page.goto('/club/invitations')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await page.getByTestId('club-invitations-bulk-open').click()
      const sheet = page.getByTestId('club-invitations-bulk-sheet')
      await expect(sheet.getByTestId('club-invitations-bulk-held')).toHaveText(
        uiText('people.invitations.bulk.phone.heldForAdministrator', { exact: true, params: { count: 2 } }),
      )
      await expect(sheet).not.toContainText(anna.lastName)
      await expect(sheet).not.toContainText(bogdan.lastName)
      await expectNoPageOverflow(page, 375)
      await page.keyboard.press('Escape')
      await expect(sheet).toHaveCount(0)
    }
  } finally {
    await club.cleanup()
  }
})
