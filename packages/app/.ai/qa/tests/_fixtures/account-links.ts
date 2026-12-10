// One guardian account across clubs (guardian account spec phase 1, TEST-GA01…TEST-GA05, TEST-GA11; #1139): clubs at
// their own addresses on a second app process started with `VEREINO_CLUB_DOMAIN` and `VEREINO_ACCOUNT_LINKS=1`
// (`club-domain.ts`), a person with an account in one club and an invitation of another club for the same e-mail, and
// the link and switch steps through the API of each club's address.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, createActivity } from './activities'
import { sessionsOf } from './attendance'
import { capturedCodes, postLogin, textOf, waitForCode } from './auth'
import {
  APP_ROOT,
  birthDateTurning,
  calendarDate,
  call,
  createAccount,
  createClub,
  createPerson,
  uniqueSuffix,
  type Club,
} from './club'
import { create as createStructure } from './club-structure'
import { postThread } from './communication'
import { addMembership, createGroup } from './groups'
import { createFee, generate, periodFromNow } from './payments'
import { createGuardianship } from './people'
import type { ClubDomainApp } from './club-domain'
import { linkFor, tokenOf } from './invitation-links'
import { publish } from './publication'

export type ClubAtAddress = { club: Club; slug: string; origin: string; tenantId: string; organizationId: string }

/** A club with a public slug, at its own address on `app`. */
export async function clubAtAddress(
  request: APIRequestContext,
  app: ClubDomainApp,
  label: string,
): Promise<ClubAtAddress> {
  const club = await createClub(request, label)
  const slug = `qa-${label}-${uniqueSuffix()}`
  await publish(request, club.adminToken, slug, [])
  return {
    club,
    slug,
    origin: app.clubUrl(slug),
    tenantId: club.tenant.tenantId,
    organizationId: club.tenant.organizationId,
  }
}

export type ClubAccount = { personId: string; userId: string; email: string; password: string; firstName: string }

/** A person of `club` with an active account for `email` and a password the test knows. */
export async function memberWithPassword(
  request: APIRequestContext,
  at: ClubAtAddress,
  email: string,
  firstName: string,
): Promise<ClubAccount> {
  const personId = await createPerson(request, at.club.adminToken, {
    firstName,
    lastName: 'Rodzic',
    birthDate: birthDateTurning(38),
  })
  const created = await createAccount(request, at.club.adminToken, personId, email)
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const userId = String(created.body?.userId)
  at.club.extraUserIds.push(userId)
  const password = `Vereino-${uniqueSuffix()}-Aa1!`
  const set = await call(request, 'PUT', '/api/auth/users', at.club.superToken, { data: { id: userId, password } })
  expect(set.status, JSON.stringify(set.body)).toBe(200)
  return { personId, userId, email, password, firstName }
}

export type Invitation = { personId: string; userId: string; token: string; url: string }

/** A person of `club` with an invited account (no password) for `email` and the raw token of a personal link. */
export async function invitationFor(
  request: APIRequestContext,
  at: ClubAtAddress,
  email: string,
  firstName: string,
): Promise<Invitation> {
  const personId = await createPerson(request, at.club.adminToken, {
    firstName,
    lastName: 'Rodzic',
    birthDate: birthDateTurning(38),
  })
  const created = await createAccount(request, at.club.adminToken, personId, email)
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const userId = String(created.body?.userId)
  at.club.extraUserIds.push(userId)
  const token = tokenOf(await linkFor(request, at.club.adminToken, personId))
  return { personId, userId, token, url: `${at.origin}/club/i/${encodeURIComponent(token)}` }
}

/** A JSON call to an absolute URL on a club's address, with an optional bearer token. */
// The caller names the body type it expects (as `call` in `club.ts` does).
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export async function at<T = Record<string, unknown>>(
  request: APIRequestContext,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  options: { token?: string; data?: unknown } = {},
) {
  const response = await request.fetch(url, {
    method,
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.data !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    data: options.data,
    maxRedirects: 0,
  })
  const text = await response.text()
  let body: (T & { code?: string }) | null = null
  try {
    body = text ? (JSON.parse(text) as T & { code?: string }) : null
  } catch {
    body = null
  }
  return { status: response.status(), body, headers: response.headers(), response }
}

/** The single-use code in a `targetAddress` (`…/club/link/<code>`). */
export function codeOf(address: string): string {
  return decodeURIComponent(new URL(address).pathname.split('/club/link/')[1] ?? '')
}

/** A sign-in token of `email` in one club's tenant (the same e-mail may have accounts in several clubs). */
export async function tokenIn(
  request: APIRequestContext,
  email: string,
  password: string,
  tenantId: string,
): Promise<{ status: number; token: string; challenge: boolean }> {
  const answer = await postLogin(request, email, password, { tenant: tenantId })
  const challenge = typeof answer.body?.secondFactor === 'object' && answer.body.secondFactor !== null
  return { status: answer.status, token: textOf(answer.body, 'token'), challenge }
}

/**
 * The whole link through the API (J-GA01): the invited club records the request, the person confirms at their club
 * with `originToken`, and the invited club redeems the `link` code. Returns the redeem answer.
 */
export async function linkThroughApi(
  request: APIRequestContext,
  origin: ClubAtAddress,
  invited: ClubAtAddress,
  invitation: Invitation,
  originToken: string,
) {
  const started = await at<{ targetAddress: string }>(
    request,
    'POST',
    `${invited.origin}/api/account_links/link-requests`,
    {
      data: { invitationToken: invitation.token, originSlug: origin.slug },
    },
  )
  expect(started.status, JSON.stringify(started.body)).toBe(201)
  expect(String(started.body?.targetAddress)).toContain(`${origin.origin}/club/link/`)
  const confirmed = await at<{ targetAddress: string }>(
    request,
    'POST',
    `${origin.origin}/api/account_links/link-confirmations`,
    { token: originToken, data: { code: codeOf(String(started.body?.targetAddress)) } },
  )
  expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(201)
  expect(String(confirmed.body?.targetAddress)).toContain(`${invited.origin}/club/link/`)
  return at<{ redirect?: string; secondFactor?: unknown }>(
    request,
    'POST',
    `${invited.origin}/api/account_links/handoffs/redeem`,
    { data: { code: codeOf(String(confirmed.body?.targetAddress)) } },
  )
}

/**
 * Completes the one-time code of a step into a linked club's account (DD-GA06, #1222): verifies the newest code
 * e-mailed to `email` after `since` on that club's own address `origin` (the challenge lives in the process that
 * answered the step), trying each newer code once. Returns the full token and the landing path.
 */
export async function completeClubCode(
  request: APIRequestContext,
  origin: string,
  email: string,
  provisionalToken: string,
  since: number,
): Promise<{ token: string; redirect: string }> {
  const tried = new Set<string>()
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    for (const code of capturedCodes(email, since)) {
      if (tried.has(code)) continue
      tried.add(code)
      const answer = await at<{ token?: string; redirect?: string }>(
        request,
        'POST',
        `${origin}/api/foundation/second-factor/verify`,
        { token: provisionalToken, data: { code } },
      )
      if (answer.status === 200 && typeof answer.body?.token === 'string') {
        return { token: answer.body.token, redirect: answer.body.redirect ?? '' }
      }
      expect(answer.status, JSON.stringify(answer.body)).toBe(400)
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`[internal] no usable club code for ${email} in the e-mail capture`)
}

/**
 * In the browser after "Continue as …" on club address `origin`: waits for the code page there, types the code
 * e-mailed to `email` after `since` and waits until the page left `/login`.
 */
export async function enterClubCodeOnPage(page: Page, origin: string, email: string, since: number): Promise<void> {
  await page.waitForURL((url) => url.origin === origin && url.pathname === '/login/second-factor', {
    timeout: 30_000,
  })
  const field = page.getByTestId('second-factor-code')
  await field.fill(await waitForCode(email, since))
  await field.press('Enter')
  await page.waitForURL((url) => url.origin === origin && !url.pathname.startsWith('/login'), { timeout: 30_000 })
}

export type MembershipRow = { id: string; tenant_id: string; user_id: string; account_id: string; linked_via: string }

/** The membership rows of the given users (the test reads the table directly). */
export async function membershipsOf(userIds: readonly string[]): Promise<MembershipRow[]> {
  return withClient(async (client) => {
    const result = await client.query<MembershipRow>(
      `select id, tenant_id, user_id, account_id, linked_via from account_links_memberships
        where user_id = any($1::uuid[]) order by (linked_via <> 'origin'), created_at, user_id`,
      [userIds],
    )
    return result.rows
  })
}

/** The stored password hash of a user. */
export async function passwordHashOf(userId: string): Promise<string | null> {
  return withClient(async (client) => {
    const result = await client.query<{ password_hash: string | null }>(
      'select password_hash from users where id = $1',
      [userId],
    )
    return result.rows[0]?.password_hash ?? null
  })
}

// --- "All clubs" (phase 3, TEST-GA07, TEST-GA08; #1141) ---

export type ClubFamily = {
  groupId: string
  wardPersonId: string
  wardFirstName: string
  /** The match of the family's group in three days: a `confirm` session nobody has answered. */
  sessionId: string
  activityName: string
}

/**
 * A ward of `guardianPersonId` in a new group of `at` with a match in three days (nobody has answered it), an open
 * charge of the month paid by the guardian and a group announcement — the guardian's things to do in that club.
 * `regulations` false leaves the ward without the club regulations consent. `announce` false skips the announcement
 * (a second family of the same group reads the first one's).
 */
export async function clubFamily(
  request: APIRequestContext,
  at: ClubAtAddress,
  guardianPersonId: string,
  options: { wardFirstName: string; groupName: string; regulations: boolean; groupId?: string; announce?: boolean },
): Promise<ClubFamily> {
  const admin = at.club.adminToken
  const since = addDays(calendarDate(), -30)
  const activityName = `Mecz ${options.groupName}`
  let groupId = options.groupId
  let sessionId = ''
  if (!groupId) {
    const sectionId = await createStructure(request, admin, 'sections', { name: `Sekcja ${options.groupName}` })
    const placeId = await createStructure(request, admin, 'places', {
      name: `Boisko ${options.groupName}`,
      kind: 'pitch',
    })
    groupId = await createGroup(request, admin, { sectionId, name: options.groupName, kind: 'team' })
    const match = await createActivity(request, admin, {
      groupId,
      name: activityName,
      type: 'match',
      placeId,
      startsOn: addDays(calendarDate(), 3),
      startTime: '17:00',
      endTime: '18:30',
    })
    sessionId = (await sessionsOf(request, at.club, match.id))[0]?.id ?? ''
    expect(sessionId).not.toBe('')
    await createFee(request, admin, {
      name: `Składka ${options.groupName}`,
      groupId,
      period: 'monthly',
      amount: 12000,
      dueDay: 28,
      validFrom: since,
    })
  }
  const wardPersonId = await createPerson(request, admin, {
    firstName: options.wardFirstName,
    lastName: 'Rodzic',
    birthDate: birthDateTurning(10),
  })
  await createGuardianship(request, admin, {
    guardianPersonId,
    wardPersonId,
    isPrimaryPayer: true,
    consents: options.regulations ? { regulations: true } : {},
    validFrom: since,
  })
  await addMembership(request, admin, { groupId, personId: wardPersonId, role: 'participant', validFrom: since })
  const generated = await generate(request, admin, periodFromNow(0))
  expect(generated.status, JSON.stringify(generated.body)).toBe(200)
  if (options.announce !== false) {
    const posted = await postThread(request, admin, {
      audience: { kind: 'group', ids: [groupId] },
      subject: `Ogłoszenie ${options.groupName}`,
      body: 'Zbiórka 16:30.',
    })
    expect(posted.status, JSON.stringify(posted.body)).toBe(201)
  }
  return { groupId, wardPersonId, wardFirstName: options.wardFirstName, sessionId, activityName }
}

export type AllClubsProbeResult = {
  calls: number
  actions: { status: number; body: unknown }
  calendar: { status: number; body: unknown }
}

const ALL_CLUBS_PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'all-clubs-probe', 'probe.mjs')

/**
 * Calls `all/actions` and `all/calendar` as `token` in a probe process whose `module` contributor throws for the club
 * `failTenantId` (BR-GA9). The probe runs with the club domain and switch of `app` and its own queue directory.
 */
export function runAllClubsProbe(
  app: ClubDomainApp,
  input: { token: string; host: string; module: string; failTenantId: string; calendarQuery?: string },
): AllClubsProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [ALL_CLUBS_PROBE, JSON.stringify(input)], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir, VEREINO_CLUB_DOMAIN: app.domain, VEREINO_ACCOUNT_LINKS: '1' },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the all-clubs probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as AllClubsProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}
