// One guardian account across clubs (guardian account spec phase 1, TEST-GA01…TEST-GA05, TEST-GA11; #1139): clubs at
// their own addresses on a second app process started with `VEREINO_CLUB_DOMAIN` and `VEREINO_ACCOUNT_LINKS=1`
// (`club-domain.ts`), a person with an account in one club and an invitation of another club for the same e-mail, and
// the link and switch steps through the API of each club's address.
import { expect, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { postLogin, textOf } from './auth'
import { birthDateTurning, call, createAccount, createClub, createPerson, uniqueSuffix, type Club } from './club'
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
  method: 'GET' | 'POST' | 'PUT',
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
