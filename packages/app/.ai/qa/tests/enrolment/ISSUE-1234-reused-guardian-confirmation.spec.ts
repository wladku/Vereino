import { expect, test } from '@playwright/test'
import { calendarDate, createClub, createPerson, uniqueSuffix } from '../_fixtures/club'
import { create as createStructure, signInBrowser } from '../_fixtures/club-structure'
import {
  acceptApplication,
  acceptedRow,
  applicationDetail,
  applicationIn,
  childApplication,
  confirmedApplication,
  createGroup,
  openApplications,
} from '../_fixtures/enrolment'
import { signedInStaff } from '../_fixtures/groups'
import { createGuardianship, guardianships } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1234 (security report #1208, M-4, A04): a new child attached to a reused existing guardian (a possible
// duplicate, DD-J11) needs the decider's confirmation when the e-mail the applicant typed is not the one the club holds
// for that guardian (or the club holds none). An applicant who knows an adult's name and phone could otherwise give a
// child to a stranger's account and make them its payer.
// 1. A sibling whose guardian typed the stored address is accepted without a confirmation.
// 2. A guardian found by phone with another typed e-mail: without `confirmNewGuardian` the accept answers 409
//    `guardian_confirmation_required` and writes nothing; on the sheet the warning for a reused guardian shows, and the
//    acceptance goes through once the decider ticks the confirmation.
// 3. A reused guardian without a stored address needs the confirmation too.
test.describe.configure({ timeout: 360_000 })

type Duplicate = { personId: string; role: string; reason: string }

async function guardianCandidates(request: Parameters<typeof applicationDetail>[0], token: string, id: string) {
  return (((await applicationDetail(request, token, id)).body?.duplicates ?? []) as Duplicate[])
    .filter((entry) => entry.role === 'guardian')
    .map((entry) => entry.personId)
}

test('ISSUE-1234 a reused guardian gains a new child only with a matching address or a confirmation', async ({
  request,
  page,
}) => {
  const club = await createClub(request, 'issue-1234-guardian')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `i1234-${tag}`
    const sectionSlug = `pilka-${tag}`
    const today = calendarDate()
    const section = await createStructure(request, admin, 'sections', { name: 'Piłka nożna 1234' })
    const zaki = await createGroup(request, admin, {
      sectionId: section,
      name: 'Żaki',
      kind: 'class_group',
      ageFrom: 7,
      ageTo: 9,
    })
    await openApplications(request, club, { clubSlug, sectionId: section, sectionSlug, groupIds: [zaki] })

    // An existing family: Ewa guards Ada.
    const ewaStored = `ewa-${tag}@example.test`
    const ewa = await createPerson(request, admin, {
      firstName: 'Ewa',
      lastName: 'Lis',
      birthDate: '1985-01-01',
      email: ewaStored,
      phone: '600 500 600',
    })
    const ada = await createPerson(request, admin, { firstName: 'Ada', lastName: 'Lis', birthDate: '2016-02-02' })
    await createGuardianship(request, admin, {
      guardianPersonId: ewa,
      wardPersonId: ada,
      relation: 'parent',
      isPrimaryPayer: true,
      validFrom: '2020-01-01',
    })

    // --- 1. A sibling: the typed address is the stored one, no confirmation ---
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(ewaStored, {
        participantFirstName: 'Ola',
        participantLastName: 'Lis',
        participantBirthDate: '2017-03-03',
        guardianFirstName: 'Ewa',
        guardianLastName: 'Lis',
        phone: '600 500 600',
      }),
    )
    const ola = await applicationIn(request, admin, 'new', 'Ola Lis')
    await expect.poll(async () => guardianCandidates(request, admin, String(ola?.id))).toContain(ewa)
    const olaFresh = await applicationDetail(request, admin, String(ola?.id))
    const sibling = await acceptApplication(request, admin, String(ola?.id), {
      groupId: zaki,
      startDay: today,
      guardian: { personId: ewa },
      sendInvitation: false,
      updatedAt: olaFresh.body?.updatedAt,
    })
    expect(sibling.status, JSON.stringify(sibling.body)).toBe(200)
    expect(sibling.body).toMatchObject({ guardianPersonId: ewa })

    // --- 2. Found by phone, another typed e-mail: 409 until confirmed ---
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(`someone-else-${tag}@example.test`, {
        participantFirstName: 'Iga',
        participantLastName: 'Lis',
        participantBirthDate: '2017-05-05',
        guardianFirstName: 'Ewa',
        guardianLastName: 'Lis',
        phone: '600 500 600',
      }),
    )
    const iga = await applicationIn(request, admin, 'new', 'Iga Lis')
    await expect.poll(async () => guardianCandidates(request, admin, String(iga?.id))).toContain(ewa)
    const igaFresh = await applicationDetail(request, admin, String(iga?.id))
    const unconfirmed = await acceptApplication(request, admin, String(iga?.id), {
      groupId: zaki,
      startDay: today,
      guardian: { personId: ewa },
      sendInvitation: false,
      updatedAt: igaFresh.body?.updatedAt,
    })
    expect(unconfirmed.status, JSON.stringify(unconfirmed.body)).toBe(409)
    expect(unconfirmed.body?.code).toBe('guardian_confirmation_required')
    // Nothing was written: the application is still open and Ewa guards only her own two children.
    expect((await acceptedRow(club, String(iga?.id))).state).toBe('new')
    expect((await guardianships(request, admin, `guardianPersonId=${ewa}`)).items).toHaveLength(2)

    // On the sheet: choosing the existing guardian shows the reused-guardian warning; the confirmation lets it through.
    const desk = await signedInStaff(request, club, { firstName: 'Ala', lastName: `Admin${tag}`, role: 'club_admin' })
    await signInBrowser(page, request, club, desk.userId, desk.email)
    await page.goto(`/club/applications/${String(iga?.id)}`)
    await expect(page.getByTestId('enrolment-application')).toBeVisible()
    await page.getByTestId('enrolment-action-accept').click()
    const sheet = page.getByTestId('enrolment-accept-sheet')
    await expect(sheet).toBeVisible()
    const warning = sheet.getByTestId('enrolment-accept-new-guardian')
    await expect(warning).toBeHidden()
    await sheet.locator(`[data-testid="enrolment-accept-guardian"] [data-person-id="${ewa}"]`).click()
    await expect(warning).toBeVisible()
    await expect(warning).toHaveAttribute('data-confirmation', 'reused_guardian')
    await expect(warning).toContainText(uiText('enrolment.club.accept.reusedGuardianWarning'))
    await sheet.getByTestId('enrolment-accept-invite').uncheck()
    await sheet.getByTestId('enrolment-accept-submit').click()
    await expect(sheet.getByTestId('enrolment-accept-problem')).toContainText(
      uiText('enrolment.errors.guardian_confirmation_required'),
    )
    await sheet.getByTestId('enrolment-accept-confirm-guardian').check()
    await sheet.getByTestId('enrolment-accept-submit').click()
    await expect(page.getByTestId('enrolment-decision-done')).toBeVisible()
    expect(await acceptedRow(club, String(iga?.id))).toMatchObject({
      state: 'accepted',
      accepted_guardian_person_id: ewa,
    })

    // --- 3. A reused guardian without a stored address: 409 until confirmed ---
    const piotr = await createPerson(request, admin, {
      firstName: 'Piotr',
      lastName: 'Wrona',
      birthDate: '1980-01-01',
      phone: '600 700 800',
    })
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(`piotr-${tag}@example.test`, {
        participantFirstName: 'Jan',
        participantLastName: 'Wrona',
        participantBirthDate: '2017-04-04',
        guardianFirstName: 'Piotr',
        guardianLastName: 'Wrona',
        phone: '600 700 800',
      }),
    )
    const jan = await applicationIn(request, admin, 'new', 'Jan Wrona')
    await expect.poll(async () => guardianCandidates(request, admin, String(jan?.id))).toContain(piotr)
    const janFresh = await applicationDetail(request, admin, String(jan?.id))
    const janBody = { groupId: zaki, startDay: today, guardian: { personId: piotr }, sendInvitation: false }
    const janUnconfirmed = await acceptApplication(request, admin, String(jan?.id), {
      ...janBody,
      updatedAt: janFresh.body?.updatedAt,
    })
    expect(janUnconfirmed.status, JSON.stringify(janUnconfirmed.body)).toBe(409)
    expect(janUnconfirmed.body?.code).toBe('guardian_confirmation_required')
    const janConfirmed = await acceptApplication(request, admin, String(jan?.id), {
      ...janBody,
      confirmNewGuardian: true,
      updatedAt: janFresh.body?.updatedAt,
    })
    expect(janConfirmed.status, JSON.stringify(janConfirmed.body)).toBe(200)
    expect(janConfirmed.body).toMatchObject({ guardianPersonId: piotr })
  } finally {
    await club.cleanup()
  }
})
