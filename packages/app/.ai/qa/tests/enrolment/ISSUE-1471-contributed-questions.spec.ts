import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { expect, test, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { expectNoPageOverflow, scanBlockingViolations } from '../_fixtures/axe'
import { APP_ROOT, createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { childApplication, createGroup, openApplications } from '../_fixtures/enrolment'
import { uiText } from '../_fixtures/ui-text'

// #1471 (sign-up form spec DD-J17, BR-J7): an optional module adds questions to a section's sign-up form by registering
// `enrolment.questions.<module>`. The probe process (`_fixtures/enrolment-questions-probe`) registers a fixture module
// (`qa_questions`: three questions for one section, its answers in a JSON "table" with their scope) and a broken one
// (`qa_broken`, always throws) and calls the real routes and the daily job:
// - the form of that section lists the fixture's questions in the requested language after the core fields; the other
//   section's form has no `questions` at all; the broken contributor is left out and the form still answers;
// - a submit with a missing and an unknown answer is a 422 naming both fields; a valid one is stored by the fixture in
//   the application's transaction, in the club's scope;
// - the application's detail hands the stored answers to the review spot (`questionAnswers`);
// - the daily job anonymises the closed application and deletes the unconfirmed one, and the fixture is told to clear
//   the answers of both, in the job's transaction.
// In the browser (375 px, en and pl), the form read is answered with such a block (the build has no contributor): step 2
// ends with the questions, a missing required answer stops it at the question, the answers go into the body as
// `questions`, and a 422 naming an answer brings the reader back to step 2 with the message at that question; axe clean
// and no sideways scroll at 320 px.
test.describe.configure({ timeout: 480_000 })

const PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'enrolment-questions-probe', 'probe.mjs')
const DAY = 24 * 60 * 60 * 1000

type Call = {
  name: string
  scope: { tenantId: string; organizationId: string }
  sectionId?: string
  locale?: string
  applicationId?: string
  applicationIds?: string[]
  inTransaction?: boolean
}
type Answer = { status: number; body: Record<string, unknown> | null }
type ProbeResult = {
  form?: Answer
  otherForm?: Answer
  submits?: Answer[]
  detail?: Answer
  daily?: { deleted: number; anonymised: number } | null
  calls: Call[]
  store: Record<string, { tenantId: string; organizationId: string; answers: Record<string, unknown> }>
}

function runProbe(input: Record<string, unknown>): ProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [PROBE, JSON.stringify(input)], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the questions probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as ProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

async function applicationIds(club: Club): Promise<Array<{ id: string; state: string; anonymized: boolean }>> {
  return withClient(async (client) => {
    const rows = await client.query<{ id: string; state: string; anonymized: boolean }>(
      `select id, state, anonymized_at is not null as anonymized from enrolment_applications
        where tenant_id = $1 and organization_id = $2 order by created_at`,
      [club.tenant.tenantId, club.tenant.organizationId],
    )
    return rows.rows.map((row) => ({ id: row.id, state: row.state, anonymized: row.anonymized }))
  })
}

test.describe('ISSUE-1471: questions an optional module adds to the sign-up form', () => {
  let club: Club
  let storeDir: string

  test.beforeAll(async ({ request }) => {
    test.setTimeout(240_000)
    club = await createClub(request, 'issue-1471')
    storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-questions-store-'))
  })

  test.afterAll(async () => {
    fs.rmSync(storeDir, { recursive: true, force: true })
    await club.cleanup()
  })

  test('are listed, checked, stored, shown to the reviewer and cleared with the application', async ({ request }) => {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `q1471-${tag}`
    const sectionSlug = `plywanie-${tag}`
    const otherSectionSlug = `pilka-${tag}`
    const sectionId = await createStructure(request, admin, 'sections', { name: 'Pływanie' })
    const otherSectionId = await createStructure(request, admin, 'sections', { name: 'Piłka nożna' })
    const group = await createGroup(request, admin, { sectionId, name: 'Delfinki', kind: 'class_group' })
    const otherGroup = await createGroup(request, admin, {
      sectionId: otherSectionId,
      name: 'Żaki',
      kind: 'class_group',
    })
    await openApplications(request, club, { clubSlug, sectionId, sectionSlug, groupIds: [group] })
    await openApplications(request, club, {
      clubSlug,
      sectionId: otherSectionId,
      sectionSlug: otherSectionSlug,
      groupIds: [otherGroup],
    })
    const scope = { tenantId: club.tenant.tenantId, organizationId: club.tenant.organizationId }
    const base = { storeFile: path.join(storeDir, 'answers.json'), clubSlug, sectionSlug, otherSectionSlug, sectionId }

    // --- The form and the submit ---
    const first = runProbe({
      ...base,
      phase: 'form',
      submissions: [
        childApplication(`bad-${tag}@example.test`, { questions: { qa_questions: { level: 'expert' } } }),
        childApplication(`ola-${tag}@example.test`, {
          questions: { qa_questions: { swims: false, level: 'some', notes: '  Boi się wody ' } },
        }),
        childApplication(`zosia-${tag}@example.test`, {
          participantFirstName: 'Zosia',
          questions: { qa_questions: { swims: true, level: 'none' } },
        }),
      ],
    })
    expect(first.form?.status, JSON.stringify(first.form?.body)).toBe(200)
    expect(first.form?.body?.questions).toEqual([
      {
        module: 'qa_questions',
        questions: [
          { key: 'swims', kind: 'yes_no', label: 'Czy dziecko umie pływać?', hint: null, required: true },
          {
            key: 'level',
            kind: 'single_choice',
            label: 'Poziom',
            hint: null,
            required: true,
            choices: [
              { value: 'none', label: 'Brak' },
              { value: 'some', label: 'Trochę' },
            ],
          },
          { key: 'notes', kind: 'short_text', label: 'Coś jeszcze?', hint: null, required: false },
        ],
      },
    ])
    expect(first.otherForm?.status, JSON.stringify(first.otherForm?.body)).toBe(200)
    expect(first.otherForm?.body).not.toHaveProperty('questions')
    // The contributor ran in the club the slug named: for each form in the requested language, then once per submit
    // in the applicant's language.
    const listed = first.calls.filter((call) => call.name === 'questions')
    expect(listed.map((call) => [call.sectionId, call.locale])).toEqual([
      [sectionId, 'pl'],
      [otherSectionId, 'pl'],
      [sectionId, 'en'],
      [sectionId, 'en'],
      [sectionId, 'en'],
    ])
    for (const call of listed) expect(call.scope).toEqual(scope)

    const [refused, ola, zosia] = first.submits ?? []
    expect(refused.status).toBe(422)
    expect(refused.body).toEqual({
      code: 'application_field_invalid',
      fields: ['questions.qa_questions.level', 'questions.qa_questions.swims'],
    })
    expect(ola.status, JSON.stringify(ola.body)).toBe(202)
    expect(zosia.status, JSON.stringify(zosia.body)).toBe(202)
    const stores = first.calls.filter((call) => call.name === 'store')
    expect(stores).toHaveLength(2)
    for (const call of stores) {
      expect(call.scope).toEqual(scope)
      expect(call.inTransaction).toBe(true)
    }
    const rows = await applicationIds(club)
    expect(rows).toHaveLength(2)
    const [olaId, zosiaId] = rows.map((row) => row.id)
    expect(stores.map((call) => call.applicationId)).toEqual([olaId, zosiaId])
    expect(first.store[olaId]).toEqual({
      ...scope,
      answers: { swims: false, level: 'some', notes: 'Boi się wody' },
    })
    expect(first.store[zosiaId]).toEqual({ ...scope, answers: { swims: true, level: 'none' } })

    // --- The review: Ola's application confirmed and rejected today; Zosia's stays unconfirmed ---
    await withClient((client) =>
      client.query(
        `update enrolment_applications set state = 'rejected', decision_reason = 'Brak miejsc',
           confirmed_at = now(), decided_at = now(), closed_at = now(), updated_at = now()
         where tenant_id = $1 and id = $2`,
        [club.tenant.tenantId, olaId],
      ),
    )
    const second = runProbe({
      ...base,
      phase: 'review',
      ...scope,
      adminToken: admin,
      applicationId: olaId,
      dailyNow: new Date(Date.now() + 31 * DAY).toISOString(),
    })
    expect(second.detail?.status, JSON.stringify(second.detail?.body)).toBe(200)
    expect(second.detail?.body?.questionAnswers).toEqual([
      {
        module: 'qa_questions',
        answers: [
          { key: 'swims', label: 'swims', answer: 'no' },
          { key: 'level', label: 'level', answer: 'some' },
          { key: 'notes', label: 'notes', answer: 'Boi się wody' },
        ],
      },
    ])
    const read = second.calls.find((call) => call.name === 'answers')
    expect(read?.scope).toEqual(scope)

    // --- The daily job: Zosia's unconfirmed application deleted, Ola's closed one anonymised; both answers cleared ---
    expect(second.daily).toMatchObject({ deleted: 1, anonymised: 1 })
    const clears = second.calls.filter((call) => call.name === 'clear')
    expect(clears).toEqual([
      { name: 'clear', scope, applicationIds: [zosiaId], inTransaction: true },
      { name: 'clear', scope, applicationIds: [olaId], inTransaction: true },
    ])
    expect(second.store).toEqual({})
    expect(await applicationIds(club)).toEqual([{ id: olaId, state: 'rejected', anonymized: true }])
  })

  test('the form shows the questions after step 2, stops at a missing answer and shows a refused one', async ({
    page,
    request,
  }, testInfo) => {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `q1471b-${tag}`
    const sectionSlug = `plywanie-${tag}`
    const sectionId = await createStructure(request, admin, 'sections', { name: 'Pływanie B' })
    const group = await createGroup(request, admin, { sectionId, name: 'Foczki', kind: 'class_group' })
    await openApplications(request, club, { clubSlug, sectionId, sectionSlug, groupIds: [group] })

    const block = [
      {
        module: 'qa_questions',
        questions: [
          { key: 'swims', kind: 'yes_no', label: 'Swims?', hint: 'Without a float', required: true },
          {
            key: 'level',
            kind: 'single_choice',
            label: 'Level',
            hint: null,
            required: true,
            choices: [
              { value: 'none', label: 'None' },
              { value: 'some', label: 'Some' },
            ],
          },
          { key: 'notes', kind: 'short_text', label: 'Notes', hint: null, required: false },
        ],
      },
    ]
    await page.route('**/api/enrolment/public/*/sections/*/form**', async (route) => {
      const response = await route.fetch()
      const body = (await response.json()) as Record<string, unknown>
      await route.fulfill({ response, json: response.ok() ? { ...body, questions: block } : body })
    })
    const bodies: Array<Record<string, unknown>> = []
    let refuseNext = true
    await page.route('**/api/enrolment/public/*/sections/*/applications', async (route) => {
      bodies.push(route.request().postDataJSON() as Record<string, unknown>)
      if (refuseNext) {
        refuseNext = false
        await route.fulfill({
          status: 422,
          json: {
            error: 'Validation failed',
            code: 'application_field_invalid',
            fieldErrors: { 'questions.qa_questions.notes': 'invalid' },
          },
        })
        return
      }
      await route.continue()
    })

    const field = (key: string) => `questions.qa_questions.${key}`
    const fillStepThree = async (pageRef: Page, email: string): Promise<void> => {
      await pageRef.getByTestId('enrolment-guardianFirstName').fill('Anna')
      await pageRef.getByTestId('enrolment-guardianLastName').fill('Nowak')
      await pageRef.getByTestId('enrolment-email').fill(email)
      await pageRef.getByTestId('enrolment-phone').fill('600 100 200')
      await pageRef.getByTestId('enrolment-guardianStatement').check()
      await pageRef.getByTestId('enrolment-rulesAccepted').check()
      await pageRef.getByTestId('enrolment-privacyAcknowledged').check()
    }

    await page.setViewportSize({ width: 375, height: 812 })
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      refuseNext = true
      bodies.length = 0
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

      // Step 2 ends with the module's questions; the required ones stop the step until answered.
      const questions = page.getByTestId('enrolment-questions')
      await expect(questions).toBeVisible()
      await expect(questions).toContainText(uiText('enrolment.public.questions.title'))
      await expect(page.getByTestId(`enrolment-question-${field('swims')}`)).toContainText('Without a float')
      await page.getByTestId('enrolment-group-choose-for-us').click()
      await page.getByTestId('enrolment-next').click()
      await expect(page.getByTestId('enrolment-step-2')).toBeVisible()
      for (const key of ['swims', 'level']) {
        await expect(page.getByTestId(`enrolment-field-error-${field(key)}`)).toContainText(
          uiText('enrolment.public.errors.field.questionRequired'),
        )
      }
      await expect(page.getByTestId(`enrolment-field-error-${field('notes')}`)).toHaveCount(0)
      // The required-field rule (#1487): the summary lists both questions, the focus goes to the first one's first
      // radio, and a question group carries its mark's state.
      const problems = page.getByTestId('enrolment-problems')
      await expect(problems.getByRole('link')).toHaveCount(2)
      await expect(page.getByTestId(`enrolment-answer-${field('swims')}-true`)).toBeFocused()
      await expect(page.getByTestId(`enrolment-question-${field('swims')}`)).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByTestId(`enrolment-question-${field('swims')}`)).toHaveAttribute('aria-required', 'true')
      const scanned = await scanBlockingViolations(page, testInfo)
      if (scanned.length > 0) violations[`step 2 with questions (${locale})`] = scanned

      await page.getByTestId(`enrolment-answer-${field('swims')}-false`).check()
      await page.getByTestId(`enrolment-answer-${field('level')}-some`).check()
      await page.getByTestId(`enrolment-answer-${field('notes')}`).fill('  Boi się wody ')
      await expect(page.getByTestId(`enrolment-field-error-${field('swims')}`)).toHaveCount(0)
      await expect(page.getByTestId(`enrolment-field-error-${field('level')}`)).toHaveCount(0)
      await expect(problems).toHaveCount(0)
      await expectNoPageOverflow(page, 320)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.getByTestId('enrolment-next').click()

      // A refused answer brings the reader back to step 2 with the message at that question.
      await expect(page.getByTestId('enrolment-step-3')).toBeVisible()
      await fillStepThree(page, `anna-${locale}-${tag}@example.test`)
      await page.getByTestId('enrolment-submit').click()
      await expect(page.getByTestId('enrolment-step-2')).toBeVisible()
      await expect(page.getByTestId(`enrolment-field-error-${field('notes')}`)).toContainText(
        uiText('enrolment.public.errors.field.questionInvalid'),
      )
      expect(bodies[0]?.questions).toEqual({ qa_questions: { swims: false, level: 'some', notes: '  Boi się wody ' } })

      // Sent again (the server, which has no such module, ignores the answers).
      await page.getByTestId(`enrolment-answer-${field('notes')}`).fill('Boi się wody')
      await page.getByTestId('enrolment-next').click()
      await expect(page.getByTestId('enrolment-step-3')).toBeVisible()
      await page.getByTestId('enrolment-submit').click()
      await expect(page.getByTestId('enrolment-sent')).toBeVisible()
      expect(bodies).toHaveLength(2)
    }
    expect(violations).toEqual({})
  })
})
