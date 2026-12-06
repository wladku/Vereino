import { expect, test } from '@playwright/test'
import { calendarDate, createClub, createPerson, getPerson, uniqueSuffix } from '../_fixtures/club'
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

// ISSUE-1053 (security report #1032, A04): an acceptance that reuses an existing person (a possible duplicate, DD-J11)
// never ties that person to an address or a family an applicant typed.
// 1. A reused guardian is invited only at the e-mail the club holds: a different typed address gets no account
//    (`invitationNote: stored_address`); a reused guardian without a stored address gets no invitation at all
//    (`no_stored_address`), and the club's record keeps no address.
// 2. A reused child gains a guardian it does not have yet only with the decider's confirmation: without
//    `confirmNewGuardian` the accept answers 409 `guardian_confirmation_required` and writes nothing. On the sheet the
//    warning shows for a new guardian of an existing child and hides for the child's own guardian.
test.describe.configure({ timeout: 360_000 })

type Duplicate = { personId: string; role: string; wardIds: string[] }

async function candidates(request: Parameters<typeof applicationDetail>[0], token: string, id: string) {
  return ((await applicationDetail(request, token, id)).body?.duplicates ?? []) as Duplicate[]
}

test('ISSUE-1053 a reused person keeps its own address and family', async ({ request, page }) => {
  const club = await createClub(request, 'issue-1053-reuse')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `i1053-${tag}`
    const sectionSlug = `pilka-${tag}`
    const today = calendarDate()
    const section = await createStructure(request, admin, 'sections', { name: 'Piłka nożna 1053' })
    const zaki = await createGroup(request, admin, {
      sectionId: section,
      name: 'Żaki',
      kind: 'class_group',
      ageFrom: 7,
      ageTo: 9,
    })
    const orliki = await createGroup(request, admin, {
      sectionId: section,
      name: 'Orliki',
      kind: 'class_group',
      ageFrom: 10,
      ageTo: 11,
    })
    await openApplications(request, club, { clubSlug, sectionId: section, sectionSlug, groupIds: [zaki, orliki] })

    // --- 1a. A reused guardian whose stored address differs from the typed one ---
    const ewaStored = `ewa-${tag}@example.test`
    const ewa = await createPerson(request, admin, {
      firstName: 'Ewa',
      lastName: 'Lis',
      birthDate: '1985-01-01',
      email: ewaStored,
      phone: '600 500 600',
    })
    const typed = `someone-else-${tag}@example.test`
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(typed, {
        participantFirstName: 'Ada',
        participantLastName: 'Lis',
        participantBirthDate: '2017-02-02',
        guardianFirstName: 'Ewa',
        guardianLastName: 'Lis',
        phone: '600 500 600',
      }),
    )
    const ada = await applicationIn(request, admin, 'new', 'Ada Lis')
    expect(ada).toBeTruthy()
    await expect
      .poll(async () =>
        (await candidates(request, admin, String(ada?.id)))
          .filter((entry) => entry.role === 'guardian')
          .map((entry) => entry.personId),
      )
      .toContain(ewa)
    const adaFresh = await applicationDetail(request, admin, String(ada?.id))
    const adaAccepted = await acceptApplication(request, admin, String(ada?.id), {
      groupId: zaki,
      startDay: today,
      guardian: { personId: ewa },
      // #1234: a reused guardian whose stored e-mail is not the typed one needs the confirmation.
      confirmNewGuardian: true,
      updatedAt: adaFresh.body?.updatedAt,
    })
    expect(adaAccepted.status, JSON.stringify(adaAccepted.body)).toBe(200)
    expect(adaAccepted.body).toMatchObject({
      guardianPersonId: ewa,
      invitation: 'sent',
      invitationNote: 'stored_address',
    })
    await expect
      .poll(async () => (await getPerson(request, admin, ewa)).body?.userId ?? null, { timeout: 30_000 })
      .not.toBeNull()
    const ewaRecord = (await getPerson(request, admin, ewa)).body as {
      userId: string
      email: string
      account?: { email: string | null }
    }
    club.extraUserIds.push(ewaRecord.userId)
    // The account belongs to the address the club holds, never to the one the applicant typed.
    expect(ewaRecord.email).toBe(ewaStored)
    expect(ewaRecord.account?.email).toBe(ewaStored)

    // --- 1b. A reused guardian without a stored address: no invitation ---
    const piotr = await createPerson(request, admin, {
      firstName: 'Piotr',
      lastName: 'Wrona',
      birthDate: '1980-01-01',
      phone: '600 700 800',
    })
    const piotrTyped = `piotr-${tag}@example.test`
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(piotrTyped, {
        participantFirstName: 'Jan',
        participantLastName: 'Wrona',
        participantBirthDate: '2017-04-04',
        guardianFirstName: 'Piotr',
        guardianLastName: 'Wrona',
        phone: '600 700 800',
      }),
    )
    const jan = await applicationIn(request, admin, 'new', 'Jan Wrona')
    await expect
      .poll(async () =>
        (await candidates(request, admin, String(jan?.id)))
          .filter((entry) => entry.role === 'guardian')
          .map((entry) => entry.personId),
      )
      .toContain(piotr)
    const janFresh = await applicationDetail(request, admin, String(jan?.id))
    const janAccepted = await acceptApplication(request, admin, String(jan?.id), {
      groupId: zaki,
      startDay: today,
      guardian: { personId: piotr },
      // #1234: a reused guardian whose stored e-mail is not the typed one needs the confirmation.
      confirmNewGuardian: true,
      updatedAt: janFresh.body?.updatedAt,
    })
    expect(janAccepted.status, JSON.stringify(janAccepted.body)).toBe(200)
    expect(janAccepted.body).toMatchObject({ invitation: 'skipped', invitationNote: 'no_stored_address' })
    const piotrRecord = (await getPerson(request, admin, piotr)).body as { userId?: string | null; email?: string }
    expect(piotrRecord.userId ?? null).toBeNull()
    expect(piotrRecord.email ?? null).toBeNull()

    // --- 2. A reused child: its own guardian needs no confirmation, a new one does ---
    const zosia = await createPerson(request, admin, { firstName: 'Zosia', lastName: 'Kowal', birthDate: '2017-06-01' })
    const marekEmail = `marek-${tag}@example.test`
    const marek = await createPerson(request, admin, {
      firstName: 'Marek',
      lastName: 'Kowal',
      birthDate: '1984-03-03',
      email: marekEmail,
    })
    await createGuardianship(request, admin, {
      guardianPersonId: marek,
      wardPersonId: zosia,
      relation: 'parent',
      isPrimaryPayer: true,
      validFrom: '2020-01-01',
    })
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(marekEmail, {
        participantFirstName: 'Zosia',
        participantLastName: 'Kowal',
        participantBirthDate: '2017-06-01',
        guardianFirstName: 'Marek',
        guardianLastName: 'Kowal',
        phone: '600 900 100',
      }),
    )
    const byMarek = await applicationIn(request, admin, 'new', 'Zosia Kowal')
    await expect
      .poll(async () => (await candidates(request, admin, String(byMarek?.id))).map((entry) => entry.personId))
      .toEqual(expect.arrayContaining([zosia, marek]))
    const marekCandidate = (await candidates(request, admin, String(byMarek?.id))).find(
      (entry) => entry.personId === marek && entry.role === 'guardian',
    )
    expect(marekCandidate?.wardIds).toEqual([zosia])

    // On the sheet: an existing child with a new guardian shows the warning; the child's own guardian hides it.
    const desk = await signedInStaff(request, club, { firstName: 'Ala', lastName: `Admin${tag}`, role: 'club_admin' })
    await signInBrowser(page, request, club, desk.userId, desk.email)
    await page.goto(`/club/applications/${String(byMarek?.id)}`)
    await expect(page.getByTestId('enrolment-application')).toBeVisible()
    await page.getByTestId('enrolment-action-accept').click()
    const sheet = page.getByTestId('enrolment-accept-sheet')
    await expect(sheet).toBeVisible()
    await sheet.locator(`[data-testid="enrolment-accept-group"][data-group-id="${zaki}"]`).click()
    await sheet.locator(`[data-testid="enrolment-accept-child"] [data-person-id="${zosia}"]`).click()
    const warning = sheet.getByTestId('enrolment-accept-new-guardian')
    await expect(warning).toBeVisible()
    await expect(warning).toContainText(uiText('enrolment.club.accept.newGuardianWarning'))
    await sheet.getByTestId('enrolment-accept-submit').click()
    await expect(sheet.getByTestId('enrolment-accept-problem')).toContainText(
      uiText('enrolment.errors.guardian_confirmation_required'),
    )
    await sheet.locator(`[data-testid="enrolment-accept-guardian"] [data-person-id="${marek}"]`).click()
    await expect(warning).toBeHidden()
    await sheet.getByTestId('enrolment-accept-invite').uncheck()
    await sheet.getByTestId('enrolment-accept-submit').click()
    await expect(page.getByTestId('enrolment-decision-done')).toBeVisible()
    const byMarekRow = await acceptedRow(club, String(byMarek?.id))
    expect(byMarekRow).toMatchObject({
      state: 'accepted',
      accepted_child_person_id: zosia,
      accepted_guardian_person_id: marek,
    })

    // An applicant who only knows the child's name and birth date: a new guardian needs the confirmation.
    const marta = `marta-${tag}@example.test`
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(marta, {
        participantFirstName: 'Zosia',
        participantLastName: 'Kowal',
        participantBirthDate: '2017-06-01',
        guardianFirstName: 'Marta',
        guardianLastName: 'Obca',
        phone: '600 300 400',
      }),
    )
    const byMarta = await applicationIn(request, admin, 'new', 'Zosia Kowal')
    await expect
      .poll(async () =>
        (await candidates(request, admin, String(byMarta?.id)))
          .filter((entry) => entry.role === 'participant')
          .map((entry) => entry.personId),
      )
      .toContain(zosia)
    const byMartaFresh = await applicationDetail(request, admin, String(byMarta?.id))
    const unconfirmed = await acceptApplication(request, admin, String(byMarta?.id), {
      groupId: orliki,
      startDay: today,
      child: { personId: zosia },
      sendInvitation: false,
      updatedAt: byMartaFresh.body?.updatedAt,
    })
    expect(unconfirmed.status, JSON.stringify(unconfirmed.body)).toBe(409)
    expect(unconfirmed.body?.code).toBe('guardian_confirmation_required')
    // Nothing was written: the application is still open and the child has only its own guardian.
    expect((await acceptedRow(club, String(byMarta?.id))).state).toBe('new')
    expect((await guardianships(request, admin, `wardPersonId=${zosia}`)).items).toHaveLength(1)
    const confirmed = await acceptApplication(request, admin, String(byMarta?.id), {
      groupId: orliki,
      startDay: today,
      child: { personId: zosia },
      confirmNewGuardian: true,
      sendInvitation: false,
      updatedAt: byMartaFresh.body?.updatedAt,
    })
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
    const links = await guardianships(request, admin, `wardPersonId=${zosia}`)
    expect(links.items.map((item) => item.guardianPersonId)).toEqual(
      expect.arrayContaining([marek, String(confirmed.body?.guardianPersonId)]),
    )
    expect(links.items).toHaveLength(2)
  } finally {
    await club.cleanup()
  }
})
