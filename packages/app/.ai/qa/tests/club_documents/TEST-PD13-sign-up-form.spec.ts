import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { expectNoPageOverflow, scanBlockingViolations } from '../_fixtures/axe'
import { calendarDate, call, createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { draftDocument, published, statesOf, SAMPLE_BODY } from '../_fixtures/club-documents'
import { publicCall } from '../_fixtures/declaration-links'
import {
  acceptApplication,
  applicationDetail,
  applicationIn,
  childApplication,
  confirmedApplication,
  createGroup,
  decideApplication,
  formApi,
  openApplications,
  runEnrolmentJob,
  submitApplication,
} from '../_fixtures/enrolment'
import { uiText } from '../_fixtures/ui-text'

// TEST-PD13 (participation declarations spec REQ-PD11, J-PD08, Q-PD10, Q-PD17, AC-PD10, phase 3; #1699): the D-041
// sign-up form asks for the club's documents. With a club-wide and a section-wide document published (plus a document
// of another section, a group-wide one, a draft and an archived one that the form never asks for):
// - the form of the section lists one required yes/no per asking document, club-wide first, labelled with the
//   version's title and number in the form's language, to be agreed to, and linked to the version's public text;
// - the public text page shows a published club- or section-wide version and answers 404 for a group-wide or an
//   archived document, another club's slug and a malformed id;
// - a "no" or a missing answer is the field error `questions.club_documents.<key>`; a submit with every document
//   confirmed stores the shown versions; on acceptance the guardian's confirmations are recorded for the child with
//   channel `signup` and the submit time, so the child is not missing; the review page lists the confirmed documents;
// - the daily job's anonymisation of a rejected application clears its stored answers.
// In the browser (375 px, en and pl): the form's question links to the text, a "no" stops step 2 with the message
// that the document must be confirmed; the public page shows the text (axe clean, no sideways scroll at 320 px).
test.describe.configure({ timeout: 480_000 })

const HOUR = 60 * 60 * 1000

type FormQuestion = { key: string; kind: string; label: string; required: boolean; mustAgree?: true; link?: string }
type FormBody = { questions?: Array<{ module: string; questions: FormQuestion[] }> }

const keyOf = (versionId: string): string => `v${versionId.replace(/-/g, '')}`
const publicVersionApi = (clubSlug: string, versionId: string): string =>
  `/api/club_documents/public/${encodeURIComponent(clubSlug)}/versions/${versionId}`

async function signupAnswerCount(club: Club, applicationId: string): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      `select count(*)::text as count from club_documents_signup_answers
        where organization_id = $1 and application_id = $2`,
      [club.tenant.organizationId, applicationId],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

async function signupConfirmations(club: Club, subjectPersonId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      document_id: string
      version_id: string
      by_person_id: string
      recorded_by_person_id: string
      by_role: string
      channel: string
      confirmed_at: Date
      answered_at: Date
    }>(
      `select c.document_id, c.version_id, c.by_person_id, c.recorded_by_person_id, c.by_role, c.channel,
              c.confirmed_at, a.answered_at
         from club_documents_confirmations c
         left join club_documents_signup_answers a
           on a.organization_id = c.organization_id and a.version_id = c.version_id
        where c.organization_id = $1 and c.subject_person_id = $2
        order by c.document_id`,
      [club.tenant.organizationId, subjectPersonId],
    )
    return rows
  })
}

test('TEST-PD13 documents in the sign-up form', async ({ request, page }, testInfo) => {
  const club = await createClub(request, 'test-pd13-sign-up-form')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `pd13-${tag}`
    const sectionSlug = `plywanie-${tag}`
    const section = await createStructure(request, admin, 'sections', { name: 'Pływanie PD13' })
    const other = await createStructure(request, admin, 'sections', { name: 'Tenis PD13' })
    const zaki = await createGroup(request, admin, {
      sectionId: section,
      name: 'Żaki PD13',
      kind: 'class_group',
      ageFrom: 7,
      ageTo: 10,
    })
    await openApplications(request, club, { clubSlug, sectionId: section, sectionSlug, groupIds: [zaki] })

    // --- The documents: two asking ones, and five the form never asks for ---
    const membership = await draftDocument(request, admin, {
      kind: 'membership',
      title: 'Deklaracja członkowska',
      scopeKind: 'club',
    })
    const membershipVersion = await published(request, admin, membership)
    const rules = await draftDocument(request, admin, {
      title: 'Regulamin sekcji Pływanie',
      scopeKind: 'section',
      sectionId: section,
    })
    const rulesVersion = await published(request, admin, rules)
    const otherRules = await draftDocument(request, admin, {
      title: 'Regulamin sekcji Tenis',
      scopeKind: 'section',
      sectionId: other,
    })
    const otherVersion = await published(request, admin, otherRules)
    const groupDocument = await draftDocument(request, admin, {
      title: 'Zasady grupy Żaki',
      scopeKind: 'group',
      groupId: zaki,
    })
    const groupVersion = await published(request, admin, groupDocument)
    await draftDocument(request, admin, { title: 'Szkic', scopeKind: 'club' })
    const archived = await draftDocument(request, admin, { title: 'Stary regulamin', scopeKind: 'club' })
    const archivedVersion = await published(request, admin, archived)
    const archivedDetail = await call<{ updatedAt?: string }>(
      request,
      'GET',
      `/api/club_documents/documents/${archived}`,
      admin,
    )
    const archiving = await call(request, 'POST', `/api/club_documents/documents/${archived}/archive`, admin, {
      data: { updatedAt: archivedDetail.body?.updatedAt },
    })
    expect(archiving.status, JSON.stringify(archiving.body)).toBe(200)

    // --- The form lists the asking documents, club-wide first ---
    const form = await publicCall('GET', `${formApi(clubSlug, sectionSlug)}?locale=pl`)
    expect(form.status, form.text).toBe(200)
    const block = (form.body as FormBody).questions?.find((entry) => entry.module === 'club_documents')
    expect(block?.questions).toEqual([
      {
        key: keyOf(membershipVersion.versionId),
        kind: 'yes_no',
        label: 'Zapoznałem/zapoznałam się z: Deklaracja członkowska (wersja 1)',
        hint: null,
        required: true,
        mustAgree: true,
        link: `/p/${clubSlug}/documents/${membershipVersion.versionId}`,
      },
      {
        key: keyOf(rulesVersion.versionId),
        kind: 'yes_no',
        label: 'Zapoznałem/zapoznałam się z: Regulamin sekcji Pływanie (wersja 1)',
        hint: null,
        required: true,
        mustAgree: true,
        link: `/p/${clubSlug}/documents/${rulesVersion.versionId}`,
      },
    ])
    const english = await publicCall('GET', `${formApi(clubSlug, sectionSlug)}?locale=en`)
    expect(
      (english.body as FormBody).questions?.find((entry) => entry.module === 'club_documents')?.questions[0]?.label,
    ).toBe('I have read: Deklaracja członkowska (version 1)')

    // --- The public text page ---
    const text = await publicCall('GET', publicVersionApi(clubSlug, rulesVersion.versionId))
    expect(text.status, text.text).toBe(200)
    expect(text.body).toMatchObject({
      club: { slug: clubSlug },
      version: {
        id: rulesVersion.versionId,
        title: 'Regulamin sekcji Pływanie',
        kind: 'rules',
        number: 1,
        body: SAMPLE_BODY,
        current: true,
        changeReason: null,
      },
    })
    expect((await publicCall('GET', publicVersionApi(clubSlug, otherVersion.versionId))).status).toBe(200)
    for (const versionId of [groupVersion.versionId, archivedVersion.versionId, 'not-a-uuid']) {
      const refused = await publicCall('GET', publicVersionApi(clubSlug, versionId))
      expect(refused.status, `${versionId} ${refused.text}`).toBe(404)
      expect((refused.body as { code?: string }).code).toBe('club_documents_version_not_found')
    }
    expect((await publicCall('GET', publicVersionApi(`no-such-club-${tag}`, rulesVersion.versionId))).status).toBe(404)

    // --- A "no" or a missing answer is a field error; every document confirmed is stored ---
    const field = (versionId: string) => `questions.club_documents.${keyOf(versionId)}`
    const anna = `anna-pd13-${tag}@example.test`
    const refused = await submitApplication(
      clubSlug,
      sectionSlug,
      childApplication(anna, {
        groupId: zaki,
        chooseForUs: false,
        questions: { club_documents: { [keyOf(membershipVersion.versionId)]: false } },
      }),
    )
    expect(refused.status, refused.text).toBe(422)
    expect((refused.body as { fieldErrors?: Record<string, string> }).fieldErrors).toEqual({
      [field(membershipVersion.versionId)]: 'required',
      [field(rulesVersion.versionId)]: 'required',
    })
    const agreed = { [keyOf(membershipVersion.versionId)]: true, [keyOf(rulesVersion.versionId)]: true }
    const submittedAt = Date.now()
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(anna, { groupId: zaki, chooseForUs: false, questions: { club_documents: agreed } }),
    )
    const ola = await applicationIn(request, admin, 'new', 'Ola Nowak')
    expect(ola).toBeTruthy()
    expect(await signupAnswerCount(club, String(ola?.id))).toBe(2)
    const detail = await applicationDetail(request, admin, String(ola?.id))
    const reviewed = (detail.body as { questionAnswers?: Array<{ module: string; answers: Array<{ key: string }> }> })
      .questionAnswers
    expect(reviewed?.map((entry) => entry.module)).toEqual(['club_documents'])
    expect(new Set(reviewed?.[0]?.answers.map((answer) => answer.key))).toEqual(
      new Set([keyOf(membershipVersion.versionId), keyOf(rulesVersion.versionId)]),
    )

    // --- Acceptance records the guardian's confirmations for the child ---
    const accepted = await acceptApplication(request, admin, String(ola?.id), {
      groupId: zaki,
      startDay: calendarDate(),
      sendInvitation: false,
      updatedAt: ola?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    const childId = String(accepted.body?.participantPersonId)
    const guardianId = String(accepted.body?.guardianPersonId)
    const rows = await signupConfirmations(club, childId)
    expect(rows).toHaveLength(2)
    expect(new Set(rows.map((row) => row.version_id))).toEqual(
      new Set([membershipVersion.versionId, rulesVersion.versionId]),
    )
    for (const row of rows) {
      expect(row).toMatchObject({
        by_person_id: guardianId,
        recorded_by_person_id: guardianId,
        by_role: 'guardian',
        channel: 'signup',
      })
      expect(row.confirmed_at.getTime()).toBe(row.answered_at.getTime())
      expect(row.confirmed_at.getTime()).toBeGreaterThanOrEqual(submittedAt - 5_000)
    }
    for (const documentId of [membership, rules]) {
      expect((await statesOf(request, admin, documentId)).get(childId)?.state).toBe('confirmed')
    }

    // --- Anonymising a rejected application clears its answers ---
    const bartek = `bartek-pd13-${tag}@example.test`
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(bartek, {
        participantFirstName: 'Bartek',
        groupId: zaki,
        chooseForUs: false,
        questions: { club_documents: agreed },
      }),
    )
    const bartekRow = await applicationIn(request, admin, 'new', 'Bartek Nowak')
    expect(await signupAnswerCount(club, String(bartekRow?.id))).toBe(2)
    const rejected = await decideApplication(request, admin, String(bartekRow?.id), 'reject', {
      reason: 'Brak miejsc',
      updatedAt: bartekRow?.updatedAt,
    })
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200)
    const daily = runEnrolmentJob(club, 'daily', new Date(Date.now() + 31 * 24 * HOUR).toISOString())
    expect(daily.anonymised).toBeGreaterThanOrEqual(1)
    expect(await signupAnswerCount(club, String(bartekRow?.id))).toBe(0)

    // --- In the browser: the question links to the text; a "no" stops step 2; the public page reads well ---
    await page.setViewportSize({ width: 375, height: 812 })
    const violations: Record<string, unknown> = {}
    const membershipField = field(membershipVersion.versionId)
    const rulesField = field(rulesVersion.versionId)
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/p/${clubSlug}/sections/${sectionSlug}/apply`)
      await expect(page.getByTestId('enrolment-apply-form')).toBeVisible()
      await page.getByTestId('enrolment-kind-child').click()
      await page.getByTestId('enrolment-participantFirstName').fill('Ola')
      await page.getByTestId('enrolment-participantLastName').fill('Nowak')
      await page.getByTestId('enrolment-participantBirthDate').fill('2017-03-14')
      await page.getByTestId('enrolment-next').click()

      await expect(page.getByTestId('enrolment-questions-club_documents')).toBeVisible()
      const link = page.getByTestId(`enrolment-question-link-${rulesField}`)
      await expect(link).toHaveAttribute('href', `/p/${clubSlug}/documents/${rulesVersion.versionId}`)
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toContainText(uiText('enrolment.public.questions.readText'))
      await page.getByTestId('enrolment-group-choose-for-us').click()
      await page.getByTestId(`enrolment-answer-${membershipField}-false`).check()
      await page.getByTestId(`enrolment-answer-${rulesField}-true`).check()
      await page.getByTestId('enrolment-next').click()
      await expect(page.getByTestId('enrolment-step-2')).toBeVisible()
      await expect(page.getByTestId(`enrolment-field-error-${membershipField}`)).toContainText(
        uiText('enrolment.public.errors.field.questionMustAgree'),
      )
      await expect(page.getByTestId(`enrolment-field-error-${rulesField}`)).toHaveCount(0)
      const scannedForm = await scanBlockingViolations(page, testInfo)
      if (scannedForm.length > 0) violations[`form with documents (${locale})`] = scannedForm
      await page.getByTestId(`enrolment-answer-${membershipField}-true`).check()
      await expect(page.getByTestId(`enrolment-field-error-${membershipField}`)).toHaveCount(0)

      await page.goto(`/p/${clubSlug}/documents/${rulesVersion.versionId}`)
      await expect(page.getByTestId('club-documents-public-heading')).toHaveText('Regulamin sekcji Pływanie')
      await expect(page.getByTestId('club-documents-public-kind')).toHaveText(uiText('club_documents.kinds.rules'))
      await expect(page.getByTestId('club-documents-public-body')).toContainText('§2. Uczestnik przychodzi')
      await expect(page.getByTestId('club-documents-public-superseded')).toHaveCount(0)
      const scannedPage = await scanBlockingViolations(page, testInfo)
      if (scannedPage.length > 0) violations[`public text (${locale})`] = scannedPage
      await expectNoPageOverflow(page, 320)
      await page.setViewportSize({ width: 375, height: 812 })

      await page.goto(`/p/${clubSlug}/documents/${groupVersion.versionId}`)
      await expect(page.getByTestId('club-documents-public-not-found')).toBeVisible()
    }
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
