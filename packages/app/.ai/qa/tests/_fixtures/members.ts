// Helpers of the member-side integration tests of issue #27 (club spec phase 1 steps 4, 4a and 5; TEST-003, TEST-006,
// TEST-047, TEST-055): the member profile (`/api/people/me`), the captured invitation e-mails, the password set through
// the invitation link, the R10 payments gate through its operator CLI, and the sign-in through the real form.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { capturedCount, finishSignInOnPage } from './auth'
import { OPTIMISTIC_LOCK_HEADER, call, mercato, uniqueSuffix, type Club } from './club'

export type SelfConsent = { granted: boolean; at: string | null }
export type WardConsent = {
  granted: boolean
  at: string | null
  byPersonId: string | null
  byName: string | null
  byRole: 'club_admin' | 'coordinator' | 'coach' | 'staff' | null
}

export type MemberProfile = {
  person: {
    id: string
    firstName: string
    lastName: string
    birthDate: string | null
    email: string | null
    phone: string | null
    preferredLocale: string | null
    consents: {
      shareContactWithCoaches: SelfConsent
      sharePresenceWithGuardians: SelfConsent
      publishNameConsent: SelfConsent
    }
    updatedAt: string | null
  }
  wards: {
    personId: string
    firstName: string
    lastName: string
    birthDate: string | null
    age: number | null
    hasAccount: boolean
    guardianship: {
      id: string
      relation: string
      isPrimaryPayer: boolean
      consents: { regulations: WardConsent; image: WardConsent; trips: WardConsent }
      updatedAt: string | null
    }
  }[]
  guardians: {
    guardianshipId: string
    firstName: string
    lastName: string
    relation: string
    consents: { regulations: WardConsent; image: WardConsent; trips: WardConsent }
  }[]
  roles: { role: string; sectionId: string | null }[]
  contexts: string[]
  locale: string
  club: { shortName: string | null; defaultLocale: string; timezone: string }
  paymentsVisible: boolean
  isParticipant: boolean
  code?: string
}

export async function getMe(request: APIRequestContext, token: string, headers?: Record<string, string>) {
  return call<MemberProfile>(request, 'GET', '/api/people/me', token, { headers })
}

/** `PUT /api/people/me` with the person's lock token (omitted when null). */
export async function putMe(
  request: APIRequestContext,
  token: string,
  data: Record<string, unknown>,
  lockToken: string | null | undefined,
) {
  return call<{ person?: MemberProfile['person']; locale?: string; actingRole?: string; code?: string }>(
    request,
    'PUT',
    '/api/people/me',
    token,
    { data, headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {} },
  )
}

/**
 * `PUT /api/club_core/settings` as the club administrator (partial update) with the current lock token; the first
 * save of a club has none (the read answers `updatedAt: null`).
 */
export async function updateClubSettings(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  const current = await call<{ updatedAt?: string | null }>(request, 'GET', '/api/club_core/settings', token)
  const lockToken = current.body?.updatedAt
  return call<{ code?: string }>(request, 'PUT', '/api/club_core/settings', token, {
    data,
    headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {},
  })
}

const capturePath =
  process.env.OM_TEST_EMAIL_CAPTURE_PATH?.trim() || path.join(os.tmpdir(), 'open-mercato-email-capture.jsonl')

export type CapturedEmail = { to: string; subject: string; links: string[]; text: string }

/** The e-mails the app captured for `address` (`OM_TEST_MODE`), oldest first. */
export function capturedEmails(address: string): CapturedEmail[] {
  if (!fs.existsSync(capturePath)) return []
  return fs
    .readFileSync(capturePath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith('{'))
    .map((line) => JSON.parse(line) as CapturedEmail)
    .filter((entry) => entry.to === address)
}

/** The personal invitation link (`…/club/i/{token}`, 7 days; #2049) of a club's invitation e-mail, or undefined. */
export function personalInvitationLink(mail: Pick<CapturedEmail, 'links'>): string | undefined {
  return mail.links.find((href) => /\/club\/i\/[A-Za-z0-9_-]{20,}$/.test(href))
}

/**
 * The platform's password-setup URL (`/reset/{raw}`) behind a club invitation e-mail: its personal invitation link is
 * started the way the guardian's page does (`POST /api/people/invitations/{token}/start`, #2049); an e-mail that
 * carries a `/reset/` link itself (a club administrator's or the operator's invitation, a password reset) gives that.
 */
export async function passwordSetupUrlOf(request: APIRequestContext, mail: CapturedEmail): Promise<string> {
  const direct = mail.links.find((href) => href.includes('/reset/'))
  if (direct) return direct
  const personal = personalInvitationLink(mail)
  expect(personal, `invitation link in ${JSON.stringify(mail)}`).toBeTruthy()
  const token = decodeURIComponent(new URL(String(personal)).pathname.split('/club/i/')[1] ?? '')
  // The start route allows 10 calls a minute per client IP; a test that activates many accounts waits its turn.
  for (let attempt = 0; ; attempt += 1) {
    const started = await request.post(`/api/people/invitations/${encodeURIComponent(token)}/start`, { data: {} })
    const body = (await started.json().catch(() => null)) as { url?: string; retryAfterSeconds?: number } | null
    if (started.status() === 429 && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, (Number(body?.retryAfterSeconds) || 10) * 1000 + 500))
      continue
    }
    expect(started.status(), JSON.stringify(body)).toBe(200)
    expect(String(body?.url)).toContain('/reset/')
    return String(body?.url)
  }
}

/**
 * Waits for the invitation e-mail of `address`, opens its personal invitation link (`passwordSetupUrlOf`), sets a
 * password through the platform's `POST /api/auth/reset/confirm` and returns the password — the password-setup path a
 * guardian takes.
 */
export async function acceptInvitation(request: APIRequestContext, address: string): Promise<string> {
  await expect.poll(() => capturedEmails(address).length, { timeout: 20_000 }).toBeGreaterThan(0)
  const invitation = capturedEmails(address).at(-1) as CapturedEmail
  const link = await passwordSetupUrlOf(request, invitation)
  const token = decodeURIComponent(String(link).split('/reset/')[1].split(/[?#]/)[0])
  const password = `Vereino-${uniqueSuffix()}-Aa1!`
  const confirm = await request.post('/api/auth/reset/confirm', { form: { token, password } })
  expect(confirm.status(), await confirm.text()).toBe(200)
  return password
}

/** Runs the R10 gate of the phase 4 payments routes (`yarn mercato people check-own-payments`). */
export function checkOwnPayments(club: Club, userId: string): { allowed: boolean; status?: number; code?: string } {
  const result = mercato([
    'people',
    'check-own-payments',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    '--user',
    userId,
  ]) as { allowed: boolean; status?: number; code?: string } | null
  if (!result) throw new Error('[internal] people check-own-payments printed no result')
  return result
}

/**
 * Gives a user a per-user ACL in the club's tenant (it replaces the user's role features). The tenant is passed
 * explicitly: without it, `PUT /api/auth/users/acl` as the superadmin writes the ACL into the superadmin's own tenant,
 * where it never applies.
 */
export async function setUserFeatures(
  request: APIRequestContext,
  club: Club,
  userId: string,
  features: string[],
): Promise<void> {
  const result = await call<{ ok?: boolean }>(request, 'PUT', '/api/auth/users/acl', club.superToken, {
    data: { userId, tenantId: club.tenant.tenantId, organizations: null, features },
  })
  expect(result.status, JSON.stringify(result.body)).toBe(200)
}

/** Whether the token's user holds every feature (`POST /api/auth/feature-check`). */
export async function hasFeatures(request: APIRequestContext, token: string, features: string[]): Promise<boolean> {
  const result = await call<{ ok?: boolean }>(request, 'POST', '/api/auth/feature-check', token, {
    data: { features },
  })
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body?.ok === true
}

/**
 * Signs in through the real `/login` form and waits until the app has left the sign-in page. It types only into the
 * hydrated form (`data-auth-ready="1"`): before that the submit button is disabled and `Enter` submits nothing, so the
 * page stayed on `/login` under CI load (#352).
 */
export async function signInThroughForm(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login')
  const form = page.locator('form[data-auth-ready="1"]')
  await expect(form).toBeVisible()
  await form.locator('input[name="email"]').fill(email)
  await form.locator('input[name="password"]').fill(password)
  const since = capturedCount(email)
  await form.locator('input[name="password"]').press('Enter')
  // A staff account continues on `/login/second-factor` with the e-mailed code (#736).
  await finishSignInOnPage(page, email, since)
}
