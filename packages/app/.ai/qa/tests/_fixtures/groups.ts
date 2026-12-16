// Helpers of the `groups` integration tests (club spec phase 2 step 2, TEST-030; issue #30): groups, memberships,
// seasons and external teams created through the API, and staff signed in with a coordinator or coach role — every
// record is created through the API like every other fixture.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, type APIRequestContext } from '@playwright/test'
import {
  APP_ROOT,
  OPTIMISTIC_LOCK_HEADER,
  assignRole,
  birthDateTurning,
  call,
  createStaff,
  mercato,
  signInAs,
  type Club,
} from './club'

export type GroupItem = {
  id: string
  sectionId: string | null
  sectionName?: string | null
  name: string | null
  kind: string | null
  ageCategoryEntryId?: string | null
  ageCategoryName?: string | null
  /** The level entry of the section's discipline (#1502). */
  levelEntryId?: string | null
  levelName?: string | null
  league: string | null
  seasonId: string | null
  seasonName?: string | null
  isActive: boolean
  isPublic?: boolean
  levelLabel?: string | null
  ageFrom?: number | null
  ageTo?: number | null
  /** The sign-up fields (sign-up form spec REQ-J01, #798). */
  placesLimit?: number | null
  acceptsApplications?: boolean
  updatedAt: string | null
  coaches?: { personId: string; firstName: string; lastName: string }[]
  participantCount?: number
  actingRole?: string
  code?: string
}

export type MembershipItem = {
  id: string
  groupId: string | null
  personId: string | null
  person?: { firstName: string; lastName: string; age?: number | null } | null
  role: string | null
  validFrom: string | null
  validTo: string | null
  updatedAt: string | null
}

type List<T> = { items?: T[]; total?: number }

export async function postGroup(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<{ id?: string; code?: string; fields?: string[] }>(request, 'POST', '/api/groups/groups', token, { data })
}

export async function createGroup(
  request: APIRequestContext,
  token: string,
  data: Record<string, unknown>,
): Promise<string> {
  const result = await postGroup(request, token, data)
  expect(result.status, `POST /api/groups/groups ${JSON.stringify(result.body)}`).toBe(201)
  return String(result.body?.id)
}

export async function listGroups(
  request: APIRequestContext,
  token: string,
  query = '',
): Promise<{ status: number; items: GroupItem[] }> {
  const result = await call<List<GroupItem>>(request, 'GET', `/api/groups/groups?pageSize=100${query}`, token)
  return { status: result.status, items: result.body?.items ?? [] }
}

export async function getGroup(request: APIRequestContext, token: string, id: string) {
  return call<GroupItem>(request, 'GET', `/api/groups/groups/${id}`, token)
}

/** `PUT /api/groups/groups` with the given lock token. */
export async function updateGroup(
  request: APIRequestContext,
  token: string,
  data: Record<string, unknown> & { id: string },
  lockToken: string | null | undefined,
) {
  return call<{ updatedAt?: string; code?: string; actingRole?: string }>(request, 'PUT', '/api/groups/groups', token, {
    data,
    headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {},
  })
}

export async function deleteGroup(
  request: APIRequestContext,
  token: string,
  id: string,
  lockToken: string | null | undefined,
) {
  return call<{ code?: string }>(request, 'DELETE', `/api/groups/groups?id=${id}`, token, {
    headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {},
  })
}

export async function postMembership(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<{ id?: string; code?: string }>(request, 'POST', '/api/groups/memberships', token, { data })
}

export async function addMembership(
  request: APIRequestContext,
  token: string,
  data: { groupId: string; personId: string; role: string; validFrom: string; validTo?: string | null },
): Promise<string> {
  const result = await postMembership(request, token, data)
  expect(result.status, `POST /api/groups/memberships ${JSON.stringify(result.body)}`).toBe(201)
  return String(result.body?.id)
}

export async function roster(
  request: APIRequestContext,
  token: string,
  groupId: string,
  query = '',
): Promise<{ status: number; items: MembershipItem[] }> {
  const result = await call<List<MembershipItem>>(
    request,
    'GET',
    `/api/groups/memberships?pageSize=100&groupId=${groupId}${query}`,
    token,
  )
  return { status: result.status, items: result.body?.items ?? [] }
}

export async function endMembership(
  request: APIRequestContext,
  token: string,
  id: string,
  lockToken: string | null | undefined,
  validTo?: string,
) {
  return call<MembershipItem & { code?: string; actingRole?: string }>(
    request,
    'POST',
    `/api/groups/memberships/${id}/end`,
    token,
    { data: validTo ? { validTo } : {}, headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {} },
  )
}

/** Runs `yarn mercato groups seed-age-categories` for the club: its PZPN age category dictionary (#92). */
export function seedAgeCategories(club: Club): { created: boolean } {
  const result = mercato([
    'groups',
    'seed-age-categories',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
  ]) as { created: boolean } | null
  if (!result) throw new Error('[internal] groups seed-age-categories printed no result')
  return result
}

export type AgeCategoryOption = { id: string; value: string; label: string }

/** `GET /api/groups/options/age-categories` as the token's user. */
export async function ageCategoryOptions(
  request: APIRequestContext,
  token: string,
): Promise<{ status: number; items: AgeCategoryOption[] }> {
  const result = await call<List<AgeCategoryOption>>(request, 'GET', '/api/groups/options/age-categories', token)
  return { status: result.status, items: result.body?.items ?? [] }
}

export async function createSeason(
  request: APIRequestContext,
  token: string,
  data: { name: string; startsOn: string; endsOn: string },
): Promise<string> {
  const result = await call<{ id?: string }>(request, 'POST', '/api/groups/seasons', token, { data })
  expect(result.status, `POST /api/groups/seasons ${JSON.stringify(result.body)}`).toBe(201)
  return String(result.body?.id)
}

/** A person with an account, a role assignment (`coordinator` of `sectionId`, `coach`, a facility attendant of
 * `placeId` or `club_admin`) and a fresh token. */
export async function signedInStaff(
  request: APIRequestContext,
  club: Club,
  input: {
    firstName: string
    lastName: string
    role: 'coordinator' | 'coach' | 'facility_operator' | 'club_admin' | 'treasurer'
    sectionId?: string
    /** The facility attendant's place (#126). */
    placeId?: string
  },
): Promise<{ personId: string; userId: string; email: string; token: string }> {
  const staff = await createStaff(request, club, {
    firstName: input.firstName,
    lastName: input.lastName,
    birthDate: birthDateTurning(35),
  })
  await assignRole(request, club.adminToken, {
    personId: staff.personId,
    role: input.role,
    ...(input.sectionId ? { sectionId: input.sectionId } : {}),
    ...(input.placeId ? { placeId: input.placeId } : {}),
    validFrom: '2020-01-01',
  })
  // The role sync runs after the assignment commits; a fresh token after the password reflects the new roles.
  await expect
    .poll(
      async () => {
        const result = await call<{ items?: { id: string; roles?: string[] }[] }>(
          request,
          'GET',
          `/api/auth/users?id=${staff.userId}`,
          club.superToken,
        )
        return result.body?.items?.find((item) => item.id === staff.userId)?.roles ?? []
      },
      { timeout: 20_000 },
    )
    .toContain(`vereino_${input.role}`)
  const token = await signInAs(request, club, staff.userId, staff.email)
  return { personId: staff.personId, userId: staff.userId, email: staff.email, token }
}

const GROUP_USAGE_PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'groups-usage-probe', 'probe.mjs')

export type GroupUsageProbeResult = {
  hidden: boolean
  ok: boolean
  kind: string | null
  status: number | null
  code: string | null
}

/**
 * Changes a group's kind through `groups.groups.update` in a probe process whose container does not register
 * `activities.groupUsage` (TEST-A02, #266), as `userId` of the club. The probe gets its own private queue directory.
 */
export function updateKindWithoutGroupUsage(
  scope: { tenantId: string; organizationId: string },
  input: { userId: string; groupId: string; kind: string; lockToken: string | null | undefined },
): GroupUsageProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [GROUP_USAGE_PROBE, JSON.stringify({ ...scope, ...input })], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the groups usage probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as GroupUsageProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

const GROUPS_DIRECTORY_PROBE = path.join(
  APP_ROOT,
  '.ai',
  'qa',
  'tests',
  '_fixtures',
  'groups-directory-probe',
  'probe.mjs',
)

/** One group as `groups.directory.listGroups` returns it (#1632, #1648). */
export type GroupDirectoryProbeItem = {
  id: string
  sectionId: string
  name: string
  kind: string
  isActive: boolean
  ageCategoryEntryId: string | null
  levelLabel: string | null
}

/**
 * The groups of `sectionId` read through the DI service `groups.directory` in `scope` (#1648), in a probe process with
 * its own private queue directory.
 */
export function sectionGroupsThroughDirectory(
  scope: { tenantId: string; organizationId: string },
  sectionId: string,
): GroupDirectoryProbeItem[] {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [GROUPS_DIRECTORY_PROBE, JSON.stringify({ ...scope, sectionId })], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the groups directory probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return (JSON.parse(last) as { items: GroupDirectoryProbeItem[] }).items
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}
