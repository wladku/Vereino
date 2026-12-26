import { spawnSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { deleteOrganizationIfExists, deleteUserIfExists } from '@open-mercato/core/helpers/integration/authFixtures'
import { getAuthToken } from '../_fixtures/auth'
import { APP_ROOT, call, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { capturedTo } from '../_fixtures/messaging'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1376 (many clubs spec REQ-M03; #852 staging gate): `club_core create-club` runs in the shell, with no request,
// and built the administrator's set-password link on `APP_URL`, so the new administrator set the password on the
// instance's address, not their club's. With `VEREINO_CLUB_DOMAIN` set, the invitation now links to
// `<slug>.<club domain>/reset/<token>`, its sender is "<club> via Vereino", and the password-setup page stays on the
// club's address: after the password is set the browser lands on that club's sign-in page with its tenant. The command
// runs with the club domain of a second app process on the same build and database (as TEST-M03), which serves the page.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

type Created = {
  status: 'created'
  slug: string
  tenantId: string
  organizationId: string
  address: string | null
  adminUserId: string
  invitation: { expiresAt: string; warning?: string }
}

let app: ClubDomainApp

// The describe's `timeout` covers the tests, not the hooks (#701): starting the second app waits up to 180 s.
test.beforeAll(async () => {
  test.setTimeout(300_000)
  app = await startClubDomainApp()
})

test.afterAll(async () => {
  test.setTimeout(60_000)
  await app?.stop()
})

/** `yarn mercato club_core create-club …` with the club domain of the second app: the exit code and its JSON line. */
function createClubCli(args: string[]): { exitCode: number | null; output: Record<string, unknown> | null } {
  const run = spawnSync('yarn', ['mercato', 'club_core', 'create-club', ...args], {
    cwd: APP_ROOT,
    env: { ...process.env, APP_URL: app.appUrl, VEREINO_CLUB_DOMAIN: app.domain },
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 300_000,
  })
  const line = run.stdout
    .split(/\r?\n/)
    .reverse()
    .find((entry) => entry.trim().startsWith('{'))
  return { exitCode: run.status, output: line ? (JSON.parse(line) as Record<string, unknown>) : null }
}

test('ISSUE-1376 create-club invites the administrator on the club’s own address', async ({ page, request }) => {
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const slug = `i1376-${suffix}`
  const email = `i1376-${suffix}@example.org`
  const name = `KS 1376 ${suffix}`
  let created: Created | null = null
  try {
    const run = createClubCli([
      '--slug',
      slug,
      '--name',
      name,
      '--admin-email',
      email,
      '--admin-first-name',
      'Ada',
      '--admin-last-name',
      'Admin',
      '--timezone',
      'Europe/Warsaw',
      '--locale',
      'pl',
    ])
    expect(run.exitCode, JSON.stringify(run.output)).toBe(0)
    created = run.output as Created
    expect(created).toMatchObject({ status: 'created', slug, address: app.clubUrl(slug) })
    expect(created.invitation.warning).toBeUndefined()

    // The link opens on the club's address, never on APP_URL; the sender is the club.
    await expect.poll(() => capturedTo([email]).length, { timeout: 20_000 }).toBeGreaterThan(0)
    const mail = capturedTo([email]).at(-1)
    const link = mail?.links.find((href) => href.includes('/reset/'))
    expect(link, JSON.stringify(mail)).toBeTruthy()
    const url = new URL(String(link))
    expect(url.host).toBe(`${slug}.${app.domain}`)
    expect(url.origin).toBe(app.clubUrl(slug))
    expect(url.searchParams.get('tenant')).toBe(created.tenantId)
    const displayName = uiTextIn('pl', 'foundation.email.senderName').replace('{club}', name)
    expect(mail?.from?.startsWith(`"${displayName}" <`), String(mail?.from)).toBe(true)

    // The password-setup page stays on the club's address and ends on the club's sign-in page.
    await page.goto(String(link))
    await expect(page).toHaveURL(`${app.clubUrl(slug)}${url.pathname}${url.search}`)
    // The invited administrator sees the club around the form (#1947).
    await expect(page.getByTestId('invited-password-club')).toHaveText(name)
    const password = `Vereino-${suffix}-Aa1!`
    const form = page.locator('form[data-auth-ready="1"]')
    await form.locator('input[name="password"]').fill(password)
    await form.locator('input[name="confirmPassword"]').fill(password)
    await form.locator('button[type="submit"]').click()
    await page.waitForURL((current) => current.pathname === '/login')
    const landed = new URL(page.url())
    expect(landed.origin).toBe(app.clubUrl(slug))
    expect(landed.searchParams.get('tenant')).toBe(created.tenantId)
    // The password works: the administrator signs in.
    expect(await getAuthToken(request, email, password)).toBeTruthy()

    // `/reset`, the reset request form, still moves to APP_URL (owner's option (c) on #631), carrying the club's tenant
    // so the reset reaches this club's account (#1384).
    await page.goto(`${app.clubUrl(slug)}/reset`)
    await expect(page).toHaveURL(`${app.appUrl}/reset?tenant=${created.tenantId}`)
  } finally {
    if (created?.tenantId) {
      await deleteUserIfExists(request, superToken, created.adminUserId)
      await deleteOrganizationIfExists(request, superToken, created.organizationId)
      await call(request, 'DELETE', '/api/directory/tenants', superToken, { data: { id: created.tenantId } }).catch(
        () => undefined,
      )
    }
  }
})
