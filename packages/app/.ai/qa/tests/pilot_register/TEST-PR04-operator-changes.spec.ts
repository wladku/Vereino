import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, uniqueSuffix } from '../_fixtures/club'
import { capturedEmails, signInThroughForm } from '../_fixtures/members'
import {
  OPERATOR_EMAIL,
  createCliClub,
  historyOf,
  initOperator,
  markCounted,
  operatorSession,
  pilotOf,
  removeCliClub,
  removeOperatorUser,
  type CliClub,
  type PilotRow,
} from '../_fixtures/pilot-register'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// TEST-PR04 (pilot register spec REQ-PR04, REQ-PR05, J-PR01 step 3, J-PR02 steps 4–5, PR-AC-05; #993): the operator sets
// a start, changes the length with a reason, extends, marks the club paid from a month with the agreed tier and marks
// it ended: the dates recompute, a stale `updatedAt` answers 409 `version_conflict`, invalid values 400 and invalid
// transitions 409 `pilot_invalid_transition`, and the history lists every change with the operator and the reason. In the
// browser the operator finds the club in the list, opens it and changes the length through the Edit dialog (desktop
// and 375 px, en and pl, light and dark; screenshots attached as evidence). #999: the operator's sign-in through the
// form lands on Operator › Pilots (no club dashboard, no "not linked to a person" notice), Mark as paid with an empty
// agreed tier shows a message on that field and sends nothing, and `init-operator-scope --locale pl` e-mails a Polish
// invitation. #1051: the operator account it creates leaves one audit entry.
test.describe.configure({ timeout: 600_000 })

type Answer = { status: number; body: (PilotRow & { code?: string }) | null }

async function write(
  request: APIRequestContext,
  token: string,
  method: 'PUT' | 'POST',
  url: string,
  data: Record<string, unknown>,
): Promise<Answer> {
  const answer = await call<PilotRow & { code?: string }>(request, method, url, token, { data })
  return { status: answer.status, body: answer.body ?? null }
}

async function setLocale(page: Page, locale: 'en' | 'pl') {
  const response = await page.request.post('/api/auth/locale', { data: { locale } })
  expect(response.ok()).toBe(true)
}

test('TEST-PR04 the operator changes a pilot with reasons and sees the history', async ({
  request,
  page,
}, testInfo) => {
  const { token: operator, password } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const club = createCliClub('pr04')
    clubs.push(club)
    const counted = await markCounted(request, operator, await pilotOf(request, operator, club.slug))
    const base = `/api/pilot_register/pilots/${counted.id}`

    // The operator sets the start (the agreement was signed then): the pilot starts with the computed dates.
    const started = await write(request, operator, 'PUT', base, {
      updatedAt: counted.updatedAt,
      startDate: '2027-01-15',
      reason: 'agreement signed',
    })
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    expect(started.body).toMatchObject({
      status: 'pilot',
      startDate: '2027-01-15',
      endDate: '2027-04-14',
      firstPaidMonth: '2027-05-01',
      priceGuaranteedUntil: '2028-04-30',
    })

    // J-PR01 step 3: six months, as promised.
    const longer = await write(request, operator, 'PUT', base, {
      updatedAt: started.body?.updatedAt,
      lengthMonths: 6,
      reason: 'promised in October 2026',
    })
    expect(longer.status, JSON.stringify(longer.body)).toBe(200)
    expect(longer.body).toMatchObject({ lengthMonths: 6, endDate: '2027-07-14', firstPaidMonth: '2027-08-01' })

    // A stale version, invalid values, a missing reason.
    const stale = await write(request, operator, 'PUT', base, {
      updatedAt: started.body?.updatedAt,
      note: 'x',
      reason: 'r',
    })
    expect(stale).toMatchObject({ status: 409, body: { code: 'version_conflict' } })
    const version = String(longer.body?.updatedAt)
    expect(
      await write(request, operator, 'PUT', base, { updatedAt: version, lengthMonths: 37, reason: 'r' }),
    ).toMatchObject({
      status: 400,
      body: { code: 'length_too_long' },
    })
    expect(
      await write(request, operator, 'PUT', base, { updatedAt: version, firstPaidMonth: '2027-08-02', reason: 'r' }),
    ).toMatchObject({ status: 400, body: { code: 'invalid_first_paid_month' } })
    expect((await write(request, operator, 'PUT', base, { updatedAt: version, note: 'x' })).status).toBe(400)

    const extended = await write(request, operator, 'POST', `${base}/extend`, {
      updatedAt: version,
      months: 1,
      reason: 'season starts later',
    })
    expect(extended.status, JSON.stringify(extended.body)).toBe(200)
    expect(extended.body).toMatchObject({ status: 'pilot', lengthMonths: 7, endDate: '2027-08-14' })

    const paid = await write(request, operator, 'POST', `${base}/mark-paid`, {
      updatedAt: extended.body?.updatedAt,
      firstPaidMonth: '2027-09-01',
      agreedTierLabel: 'M',
    })
    expect(paid.status, JSON.stringify(paid.body)).toBe(200)
    expect(paid.body).toMatchObject({ status: 'paid', firstPaidMonth: '2027-09-01', agreedTierLabel: 'M' })
    expect(
      await write(request, operator, 'POST', `${base}/extend`, {
        updatedAt: paid.body?.updatedAt,
        months: 1,
        reason: 'r',
      }),
    ).toMatchObject({ status: 409, body: { code: 'pilot_invalid_transition' } })

    const ended = await write(request, operator, 'POST', `${base}/end`, {
      updatedAt: paid.body?.updatedAt,
      reason: 'the club left',
    })
    expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    expect(ended.body).toMatchObject({ status: 'ended' })
    expect(
      await write(request, operator, 'POST', `${base}/end`, { updatedAt: ended.body?.updatedAt, reason: 'again' }),
    ).toMatchObject({ status: 409, body: { code: 'pilot_invalid_transition' } })

    const history = await historyOf(request, operator, counted.id)
    expect(history.map((entry) => [entry.action, entry.reason])).toEqual([
      ['end', 'the club left'],
      ['mark_paid', null],
      ['extend', 'season starts later'],
      ['update', 'promised in October 2026'],
      ['update', 'agreement signed'],
      ['update', 'counted for the test'],
      ['create', null],
    ])
    for (const entry of history.slice(0, 6)) expect(entry.actor).toBeTruthy()
    expect(history[3].changes).toEqual(
      expect.arrayContaining([
        { field: 'lengthMonths', before: 3, after: 6 },
        { field: 'endDate', before: '2027-04-14', after: '2027-07-14' },
      ]),
    )

    // The browser: a running pilot changed through the Edit dialog.
    const uiClub = createCliClub('pr04ui')
    clubs.push(uiClub)
    const uiRow = await markCounted(request, operator, await pilotOf(request, operator, uiClub.slug))
    const uiStarted = await write(request, operator, 'PUT', `/api/pilot_register/pilots/${uiRow.id}`, {
      updatedAt: uiRow.updatedAt,
      startDate: '2027-01-15',
      reason: 'agreement signed',
    })
    expect(uiStarted.status).toBe(200)
    // The operator's account holds only the register's features: no read its pages make may be refused unless the
    // caller handles the refusal itself (`x-om-forbidden-redirect: 0`); any other 403 raises the platform's "Access
    // denied" toast (lesson `query-error-with-403-status-raises-platform-toast`).
    const refused: string[] = []
    page.on('response', (response) => {
      const handled = response.request().headers()['x-om-forbidden-redirect'] === '0'
      if (response.status() === 403 && !handled) {
        refused.push(`${response.request().method()} ${new URL(response.url()).pathname}`)
      }
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    // #999: the operator's sign-in lands on the register, not on the club dashboard.
    await signInThroughForm(page, OPERATOR_EMAIL, password)
    await expect(page).toHaveURL(/\/backend\/operator\/pilots$/)
    await expect(page.getByPlaceholder(uiText('pilot_register.search'))).toBeVisible()
    await expect(page.getByTestId('people-not-linked-notice')).toHaveCount(0)
    await expect(page.getByText(uiText('dashboard.unavailable'))).toHaveCount(0)
    await page.getByPlaceholder(uiText('pilot_register.search')).fill(uiClub.slug)
    const listRow = page.getByRole('row').filter({ hasText: uiClub.name })
    await expect(listRow).toBeVisible()
    await listRow.click()
    await expect(page.getByTestId('pilot-detail')).toBeVisible()
    await page.getByTestId('pilot-action-edit').click()
    const dialog = page.getByTestId('pilot-dialog-edit')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('#pilot-reason')).toBeFocused()
    await dialog.locator('#pilot-length').fill('6')
    await page.getByTestId('pilot-dialog-submit').click()
    // A reason is required: the dialog stays open and says so.
    await expect(page.getByTestId('pilot-dialog-error')).toContainText(uiText('pilot_register.dialog.reasonRequired'))
    await dialog.locator('#pilot-reason').fill('promised in October 2026')
    await dialog.locator('#pilot-reason').press('Enter')
    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('pilot-length')).toContainText('6')
    await expect(page.getByTestId('pilot-history-reason').first()).toContainText('promised in October 2026')
    expect((await pilotOf(request, operator, uiClub.slug)).endDate).toBe('2027-07-14')
    // #999: Mark as paid with an empty agreed tier says so on the field and sends nothing.
    const markPaidRequests: string[] = []
    page.on('request', (sent) => {
      if (sent.method() === 'POST' && sent.url().includes('/mark-paid')) markPaidRequests.push(sent.url())
    })
    await page.getByTestId('pilot-action-mark-paid').click()
    const markPaid = page.getByTestId('pilot-dialog-mark-paid')
    await expect(markPaid).toBeVisible()
    await expect(markPaid.locator('#pilot-agreed-tier')).toHaveAttribute('required', '')
    await markPaid.locator('#pilot-first-paid-month').fill('2027-03')
    await markPaid.locator('#pilot-agreed-tier').fill('')
    await page.getByTestId('pilot-dialog-submit').click()
    await expect(page.getByTestId('pilot-dialog-tier-error')).toContainText(
      uiText('pilot_register.dialog.tierRequired'),
    )
    await expect(markPaid.locator('#pilot-agreed-tier')).toHaveAttribute('aria-invalid', 'true')
    await expect(markPaid).toBeVisible()
    expect(markPaidRequests).toEqual([])
    await page.keyboard.press('Escape')
    await expect(markPaid).toBeHidden()
    // Esc closes a dialog without a change.
    await page.getByTestId('pilot-action-extend').click()
    await expect(page.getByTestId('pilot-dialog-extend')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('pilot-dialog-extend')).toBeHidden()

    expect(refused, 'requests refused for the operator').toEqual([])
    const detailUrl = page.url()
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
      for (const locale of ['pl', 'en'] as const) {
        await setLocale(page, locale)
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
          await page.goto('/backend/operator/pilots')
          await expect(page.getByRole('row').filter({ hasText: uiClub.name })).toBeVisible()
          await testInfo.attach(`pr04-list-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
          await page.goto(detailUrl)
          await expect(page.getByTestId('pilot-detail')).toBeVisible()
          await expect(page.getByTestId('pilot-history-entry').first()).toBeVisible()
          const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
          expect(scrollWidth, 'no horizontal scroll').toBeLessThanOrEqual(width + 1)
          await testInfo.attach(`pr04-detail-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
          await page.getByTestId('pilot-action-mark-paid').click()
          await expect(page.getByTestId('pilot-dialog-mark-paid')).toBeVisible()
          await testInfo.attach(`pr04-dialog-${String(width)}-${locale}-${colorScheme}`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png',
          })
          await page.keyboard.press('Escape')
        }
      }
    }
  } finally {
    for (const club of clubs) await removeCliClub(request, club)
  }
})

test('TEST-PR04 init-operator-scope e-mails the invitation in the given locale (#999)', async ({ request }) => {
  const email = `pilot-operator-pl-${uniqueSuffix()}@example.org`.toLowerCase()
  const init = initOperator(email, 'pl')
  expect(init.user?.created).toBe(true)
  try {
    await expect.poll(() => capturedEmails(email).length, { timeout: 20_000 }).toBeGreaterThan(0)
    const [invitation] = capturedEmails(email)
    expect(invitation.subject).toBe(uiTextIn('pl', 'foundation.account.operatorInvitation.subject'))
    expect(invitation.text).toContain(uiTextIn('pl', 'foundation.account.operatorInvitation.title'))
    expect(invitation.links.some((link) => link.includes('/reset/'))).toBe(true)
    // #1051: the new privileged account leaves its audit entry, found by the unencrypted columns (lesson
    // `action-log-columns-encrypted-at-rest`): the user in the operator scope, no user actor (the shell command is the
    // system actor), nothing replayable kept.
    const entries = await withClient(async (client) => {
      const { rows } = await client.query<{
        organization_id: string | null
        actor_user_id: string | null
        execution_state: string
        undo_token: string | null
        command_payload: unknown
      }>(
        `select organization_id, actor_user_id, execution_state, undo_token, command_payload from action_logs
          where tenant_id = $1 and resource_kind = 'auth.user' and resource_id = $2 and deleted_at is null`,
        [init.tenantId, init.user?.id],
      )
      return rows
    })
    expect(entries).toEqual([
      {
        organization_id: init.organizationId,
        actor_user_id: null,
        execution_state: 'done',
        undo_token: null,
        command_payload: null,
      },
    ])
  } finally {
    if (init.user) await removeOperatorUser(request, init.user.id)
  }
})
