import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, type Page, type Response } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { capturedCodes, capturedCount, getAuthToken } from '../_fixtures/auth'
import { APP_ROOT, call, uniqueSuffix } from '../_fixtures/club'
import { capturedEmails, signInThroughForm } from '../_fixtures/members'
import { uniqueAddress } from '../_fixtures/messaging'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1894 (municipality view PC-6, epic #1840): a user of a tenant that holds no club and has no `people` person,
// with an auth role declared by a module, is invited, signs in with the staff second factor and opens the backend
// shell. The probe sets the tenant up as an optional module's shell command would (the shape of the operator tenant):
// no club settings row, a role from a fixture module's `setup.defaultRoleFeatures` seeded by the platform, the user
// written invited by `createAccount` and e-mailed by `sendAccountInvitation`. The person then sets the password through
// the e-mailed `/reset/` link, signs in on `/login`, types the e-mailed code and lands on `/backend`, whose shell
// loads with no unexpected refusal and no toast.
test.describe.configure({ timeout: 600_000 })

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'no-club-account-probe', 'probe.mjs')
const ROLE = 'qa_no_club_officer'
const FEATURES = ['foundation.second_factor.required', 'dashboards.view']

type ProbeResult = {
  tenantId: string
  organizationId: string
  userId: string
  roleFeatures: string[] | null
  invitation: { expiresAt: string; warning?: string }
}

function runProbe(input: Record<string, unknown>): ProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [PROBE, JSON.stringify(input)], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir, OM_LOG_DESTINATION: 'stderr' },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the no-club account probe exited ${String(run.status)}: ${run.stderr.slice(-4000)}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as ProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

/** Every same-origin HTTP 4xx or 5xx the page receives while `run` loads it, as `METHOD path?query status`. */
async function refusalsWhile(page: Page, run: () => Promise<void>): Promise<string[]> {
  const origin = new URL(BASE_URL).origin
  const refusals: string[] = []
  const onResponse = (response: Response) => {
    const url = new URL(response.url())
    if (url.origin !== origin || response.status() < 400) return
    refusals.push(`${response.request().method()} ${url.pathname}${url.search} ${String(response.status())}`)
  }
  page.on('response', onResponse)
  try {
    await run()
    await page.waitForLoadState('networkidle')
  } finally {
    page.off('response', onResponse)
  }
  return refusals
}

/** Every toast the page shows from now on, across navigations (a platform toast disappears after 3 seconds). */
async function recordToasts(page: Page): Promise<string[]> {
  const toasts: string[] = []
  await page.exposeFunction('__issue1894Toast', (text: string) => {
    toasts.push(text)
  })
  await page.addInitScript(() => {
    const report = (window as unknown as { __issue1894Toast: (text: string) => void }).__issue1894Toast
    const seen = new WeakSet<Element>()
    new MutationObserver(() => {
      for (const element of Array.from(document.querySelectorAll('.z-toast'))) {
        const text = (element as HTMLElement).innerText.trim()
        if (!text || seen.has(element)) continue
        seen.add(element)
        report(text)
      }
    }).observe(document, { childList: true, subtree: true, characterData: true })
  })
  return toasts
}

/**
 * The reads of `/login` and of the shell that such a user meets by design: the session probe of the sign-in page (401
 * for a visitor, sent so it shows nothing) and the shell's member profile read (`use-staff-person.ts`), 403 for an
 * account without `people.self`, sent with `OWN_FORBIDDEN_HEADERS` so it raises no toast (as for the operator, #993).
 */
const EXPECTED = [/^POST \/api\/auth\/feature-check 401$/, /^GET \/api\/people\/me 403$/]

test('ISSUE-1894 a user of a tenant without a club is invited, passes the second factor and opens the backend', async ({
  page,
  request,
}) => {
  const email = uniqueAddress('issue-1894')
  const name = `QA No-club account ${uniqueSuffix()}`
  const account = runProbe({ name, email, role: ROLE, features: FEATURES, locale: 'pl' })

  // The tenant holds no club and the user is no person; the module's role carries what it declared.
  expect(account.roleFeatures?.slice().sort()).toEqual([...FEATURES].sort())
  expect(account.invitation.warning).toBeUndefined()
  const facts = await withClient(async (client) => {
    const clubs = await client.query('select id from club_core_club_settings where tenant_id = $1', [account.tenantId])
    const persons = await client.query('select id from people_persons where tenant_id = $1', [account.tenantId])
    return { clubs: clubs.rowCount, persons: persons.rowCount }
  })
  expect(facts).toEqual({ clubs: 0, persons: 0 })

  // (1) One invitation, in the language given, with a password-setup link for this tenant.
  await expect.poll(() => capturedEmails(email).length, { timeout: 20_000 }).toBe(1)
  const [invitation] = capturedEmails(email)
  expect(invitation.subject).toBe(uiTextIn('pl', 'foundation.account.clubInvitation.subject').replace('{club}', name))
  const link = invitation.links.find((href) => href.includes('/reset/'))
  expect(link, JSON.stringify(invitation)).toBeTruthy()
  expect(new URL(String(link)).searchParams.get('tenant')).toBe(account.tenantId)

  // (2) The password is set on the platform's page the link opens.
  const password = `Vereino-${uniqueSuffix()}-Aa1!`
  const target = new URL(String(link))
  await page.goto(`${target.pathname}${target.search}`)
  const resetForm = page.locator('form[data-auth-ready="1"]')
  await resetForm.locator('input[name="password"]').fill(password)
  await resetForm.locator('input[name="confirmPassword"]').fill(password)
  await resetForm.locator('button[type="submit"]').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/reset'))

  // (3) The sign-in on `/login` is challenged (the role requires the second factor) and the e-mailed code finishes it;
  // the account lands on the backend. (Without a landing of its own the platform default `/backend` gets the "not
  // linked to a person" notice of `people.member-landing`; a module that owns such a tenant sets its own landing with
  // an `auth/login` interceptor that runs first, as `pilot_register.operator-landing` does for the operator.)
  const toasts = await recordToasts(page)
  const before = capturedCount(email)
  const landing = await refusalsWhile(page, () => signInThroughForm(page, email, password))
  expect(capturedCodes(email, before), 'the sign-in sent a second-factor code').toHaveLength(1)
  await expect(page).toHaveURL((url) => url.pathname === '/backend')
  expect(
    landing.filter((line) => !EXPECTED.some((pattern) => pattern.test(line))),
    'unexpected refusal while signing in and landing',
  ).toEqual([])

  // (4) The backend shell opens again in both languages, with no unexpected refusal and no toast.
  for (const locale of ['en', 'pl'] as const) {
    await page.context().addCookies([{ name: 'locale', value: locale, url: BASE_URL }])
    const refusals = await refusalsWhile(page, async () => {
      await page.goto('/backend')
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.locator('main')).toBeVisible()
    })
    expect(
      refusals.filter((line) => !EXPECTED.some((pattern) => pattern.test(line))),
      `unexpected refusal on /backend (${locale})`,
    ).toEqual([])
    await expect(page).toHaveURL((url) => url.pathname === '/backend')
  }
  await page.waitForTimeout(1_000)
  expect(toasts, 'no toast while signing in and on the backend').toEqual([])

  // (5) Through the API too: the full session holds the module's features and nothing of a club.
  const token = await getAuthToken(request, email, password)
  const check = await call<{ ok?: boolean }>(request, 'POST', '/api/auth/feature-check', token, {
    data: { features: ['dashboards.view'] },
  })
  expect(check.body?.ok).toBe(true)
  const settings = await call(request, 'GET', '/api/club_core/settings', token)
  expect([403, 404]).toContain(settings.status)
})
