// The SZSP copy view of PZPN-certified schools (SZSP copy view spec phase 1, #1020): the certification setting, the
// "Do SZSP" list, the planned marks and the daily planning reminders — shared by TEST-SZ01…TEST-SZ03; phase 2 (#1021)
// adds the club's SZSP event type dictionary (TEST-SZ04); phase 3 (#1022) adds the attendance in SZSP's terms, the
// copied mark, the override and the hourly lock reminders (TEST-SZ05, SZ06); phase 4 (#1023) the outline part of the
// hourly job (TEST-SZ07). #1306 adds "Update to the new default" of the dictionary (TEST-SZ10).
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { expect, type APIRequestContext } from '@playwright/test'
import { APP_ROOT, call, mercato, type Club } from './club'
import { updateClubSettings } from './members'

export type SzspItem = {
  occurrenceId: string
  date: string
  start: string
  end: string
  place: string | null
  kind: string
  type: string | null
  typeLabel: string | null
  subtype: string | null
  subtypeLabel: string | null
  typeSource: 'session' | 'series' | 'default' | null
  billable: boolean | null
  warnings: string[]
  topic: string
  cancelled: boolean
  lateForPlanning: boolean
  plannedFingerprint: string
  planned: { at: string; by: { personId: string; name: string | null } | null } | null
  plannedChanged: boolean
  attendance: SzspPlayer[]
  copiedFingerprint: string
  copied: { at: string; by: { personId: string; name: string | null } | null } | null
  copiedChanged: boolean
  lockAt: string
  locked: boolean
}

export type SzspPlayer = {
  personId: string
  lastName: string
  firstName: string
  status: 'present' | 'excused' | 'absent' | null
  overridden: boolean
  attendanceUpdatedAt: string | null
}

export type SzspPage = {
  items: SzspItem[]
  total: number
  level: string
  planningPeriod: { from: string; to: string }
  planningDeadline: string
  canOverride: boolean
}

type Coded = { code?: string; error?: string }

/** Sets the club's PZPN certification (the administrator's settings save); asserts 200. */
export async function certifyClub(
  request: APIRequestContext,
  club: Club,
  level: 'green' | 'bronze' | 'silver' | 'gold' | null,
  sectionIds?: string[],
): Promise<void> {
  const saved = await updateClubSettings(request, club.adminToken, {
    pzpnCertificationLevel: level,
    ...(sectionIds ? { pzpnSchoolSectionIds: sectionIds } : {}),
  })
  expect(saved.status, `PUT /api/club_core/settings ${JSON.stringify(saved.body)}`).toBe(200)
}

/** `GET /api/activities/szsp/sessions`. */
export function szspSessions(
  request: APIRequestContext,
  token: string,
  query: { groupId: string; from: string; to: string },
) {
  const params = new URLSearchParams(query)
  return call<SzspPage & Coded>(request, 'GET', `/api/activities/szsp/sessions?${params.toString()}`, token)
}

/** The list, asserting 200. */
export async function szspList(
  request: APIRequestContext,
  token: string,
  query: { groupId: string; from: string; to: string },
): Promise<SzspPage> {
  const result = await szspSessions(request, token, query)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  if (!result.body) throw new Error('[test] no SZSP list body')
  return result.body
}

/** `POST /api/activities/szsp/marks` with `planned` marks. */
export function markPlanned(
  request: APIRequestContext,
  token: string,
  value: boolean,
  sessions: { occurrenceId: string; fingerprint?: string }[],
) {
  return markSzsp(request, token, 'planned', value, sessions)
}

/** `POST /api/activities/szsp/marks` with `copied` marks (phase 3). */
export function markCopied(
  request: APIRequestContext,
  token: string,
  value: boolean,
  sessions: { occurrenceId: string; fingerprint?: string }[],
) {
  return markSzsp(request, token, 'copied', value, sessions)
}

function markSzsp(
  request: APIRequestContext,
  token: string,
  mark: 'planned' | 'copied',
  value: boolean,
  sessions: { occurrenceId: string; fingerprint?: string }[],
) {
  return call<
    Coded & {
      occurrenceId?: string
      at?: string | null
      by?: string | null
      results?: { occurrenceId: string; ok: boolean; error?: string }[]
    }
  >(request, 'POST', '/api/activities/szsp/marks', token, { data: { mark, value, sessions } })
}

/** `PUT /api/activities/szsp/attendance-override` (phase 3). */
export function overrideSzspStatus(
  request: APIRequestContext,
  token: string,
  data: { occurrenceId: string; personId: string; status: 'present' | 'excused' | 'absent' | null; updatedAt: string },
) {
  return call<Coded & { status?: string | null; updatedAt?: string }>(
    request,
    'PUT',
    '/api/activities/szsp/attendance-override',
    token,
    { data },
  )
}

export type SzspDeadlineRun = {
  now: string
  dryRun: boolean
  counts: {
    lockSessions: number
    lockReminded: number
    outlineSessions: number
    outlineReminded: number
    failed: number
  }
}

/** One run of the hourly SZSP deadline reminders at `now` (`yarn mercato activities szsp-deadline-reminders`). */
export function runSzspDeadlineReminders(club: Club, now: string): SzspDeadlineRun {
  return mercato([
    'activities',
    'szsp-deadline-reminders',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    '--now',
    now,
  ]) as SzspDeadlineRun
}

export type SzspPlanningRun = {
  today: string
  dryRun: boolean
  counts: { teams: number; unplanned: number; reminded: number; failed: number }
}

/** One run of the daily SZSP planning reminders on `today` (`yarn mercato activities szsp-planning-reminders`). */
export function runSzspPlanningReminders(club: Club, today: string): SzspPlanningRun {
  return mercato([
    'activities',
    'szsp-planning-reminders',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    '--today',
    today,
  ]) as SzspPlanningRun
}

/** The Monday of the week `date` falls in. */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay()
  return new Date(Date.parse(`${date}T00:00:00Z`) - ((day + 6) % 7) * 86_400_000).toISOString().slice(0, 10)
}

export type SzspEventTypeRow = {
  id: string | null
  code: string
  label: string
  parentCode: string | null
  billable: boolean
  kind: 'training' | 'match'
  topic: string | null
  isActive: boolean
  position: number
  updatedAt: string | null
}

/**
 * `GET /api/activities/szsp/event-types`: the club's SZSP dictionary; with `groupId` also whether that group is a team
 * of the certified school (`schoolTeam`, #1108).
 */
export function szspEventTypes(request: APIRequestContext, token: string, groupId?: string) {
  const query = groupId ? `?groupId=${encodeURIComponent(groupId)}` : ''
  return call<
    Coded & { items?: SzspEventTypeRow[]; seeded?: boolean; level?: string | null; schoolTeam?: boolean | null }
  >(request, 'GET', `/api/activities/szsp/event-types${query}`, token)
}

/** `POST /api/activities/szsp/event-types`: adds an entry. */
export function addSzspEventType(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<Coded & { id?: string; updatedAt?: string }>(request, 'POST', '/api/activities/szsp/event-types', token, {
    data,
  })
}

/** `PUT /api/activities/szsp/event-types/{id}`: edits an entry against `updatedAt`. */
export function updateSzspEventType(
  request: APIRequestContext,
  token: string,
  id: string,
  data: Record<string, unknown>,
) {
  return call<Coded & { updatedAt?: string }>(request, 'PUT', `/api/activities/szsp/event-types/${id}`, token, {
    data,
  })
}

/** `DELETE /api/activities/szsp/event-types/{id}`: deletes an unused entry against `updatedAt` (REQ-SZ12, #1639). */
export function deleteSzspEventType(request: APIRequestContext, token: string, id: string, updatedAt?: string | null) {
  return call<Coded & { id?: string }>(
    request,
    'DELETE',
    `/api/activities/szsp/event-types/${id}`,
    token,
    updatedAt ? { data: { updatedAt } } : {},
  )
}

/** The first published SZSP default (`2026-12-02-provisional`, #1029), as clubs certified before #1245 were seeded. */
export const SZSP_FIRST_DEFAULT: readonly Omit<SzspEventTypeRow, 'id' | 'updatedAt'>[] = [
  {
    code: 'trening',
    label: 'Trening',
    parentCode: null,
    billable: true,
    kind: 'training',
    topic: null,
    isActive: true,
    position: 10,
  },
  {
    code: 'trening_regularny',
    label: 'Trening regularny',
    parentCode: 'trening',
    billable: true,
    kind: 'training',
    topic: null,
    isActive: true,
    position: 20,
  },
  {
    code: 'trening_mecz',
    label: 'Trening w formie meczu',
    parentCode: 'trening',
    billable: true,
    kind: 'training',
    topic: 'gra wewnętrzna',
    isActive: true,
    position: 30,
  },
  {
    code: 'mecz',
    label: 'Mecz',
    parentCode: null,
    billable: false,
    kind: 'match',
    topic: null,
    isActive: true,
    position: 40,
  },
  {
    code: 'mecz_ligowy',
    label: 'Mecz ligowy',
    parentCode: 'mecz',
    billable: false,
    kind: 'match',
    topic: null,
    isActive: true,
    position: 50,
  },
  {
    code: 'mecz_mistrzowski',
    label: 'Mecz mistrzowski',
    parentCode: 'mecz',
    billable: false,
    kind: 'match',
    topic: null,
    isActive: true,
    position: 60,
  },
  {
    code: 'turniej',
    label: 'Turniej',
    parentCode: null,
    billable: false,
    kind: 'match',
    topic: null,
    isActive: true,
    position: 70,
  },
  {
    code: 'oboz',
    label: 'Obóz',
    parentCode: null,
    billable: false,
    kind: 'training',
    topic: null,
    isActive: true,
    position: 80,
  },
  {
    code: 'inne',
    label: 'Inne',
    parentCode: null,
    billable: false,
    kind: 'training',
    topic: null,
    isActive: true,
    position: 90,
  },
]

const DICTIONARY_PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'szsp-dictionary-probe', 'probe.mjs')

/** Replaces the club's SZSP dictionary rows with `entries` (`szsp-dictionary-probe/probe.mjs`, TEST-SZ10). */
export function resetSzspDictionary(club: Club, entries: readonly Omit<SzspEventTypeRow, 'id' | 'updatedAt'>[]): void {
  const run = spawnSync(
    process.execPath,
    [
      DICTIONARY_PROBE,
      JSON.stringify({ tenantId: club.tenant.tenantId, organizationId: club.tenant.organizationId, entries }),
    ],
    { cwd: APP_ROOT, env: process.env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300_000 },
  )
  const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
  if (run.status !== 0 || !last.startsWith('{')) {
    throw new Error(
      `[internal] the SZSP dictionary probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
    )
  }
}

export type SzspPlanEntry = Omit<SzspEventTypeRow, 'id' | 'updatedAt' | 'position'>

export type SzspDefaultUpdatePreview = {
  offered: boolean
  seeded: boolean
  version: string
  fingerprint: string
  added: SzspPlanEntry[]
  changed: { code: string; from: SzspPlanEntry; to: SzspPlanEntry }[]
  removed: SzspPlanEntry[]
  kept: (SzspPlanEntry & {
    inCurrentDefault: boolean
    changedByClub: boolean
    usage: { series: number; sessions: number } | null
    hasSubtypes: boolean
  })[]
}

/** `GET /api/activities/szsp/event-types/default-update`: the preview of "Update to the new default" (#1306). */
export function szspDefaultUpdatePreview(request: APIRequestContext, token: string) {
  return call<Coded & Partial<SzspDefaultUpdatePreview>>(
    request,
    'GET',
    '/api/activities/szsp/event-types/default-update',
    token,
  )
}

/** `POST /api/activities/szsp/event-types/default-update`: applies the preview read as `version` and `fingerprint`. */
export function applySzspDefaultUpdate(
  request: APIRequestContext,
  token: string,
  data: { version: string; fingerprint: string },
) {
  return call<Coded & { ok?: boolean; added?: number; changed?: number; removed?: number; kept?: number }>(
    request,
    'POST',
    '/api/activities/szsp/event-types/default-update',
    token,
    { data },
  )
}
