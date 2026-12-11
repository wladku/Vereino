// `pilotRegister` reads (pilot register spec *Users, Permissions, and Scope* → exception 1, DD-PR01; Q-PR02 approved by
// default on #984, 2026-12-01; #993): the only code that reads rows of the operator scope. The scope is the
// environment's (`VEREINO_OPERATOR_*`), checked against the directory once per process, never a scope from a request.
// A caller in one club's scope (the subscribers, the CLI) touches only the row whose `club_organization_id` is that
// club; the operator routes read every row. The club's own identifiers (name, slug, time zone, locale) are read in the
// club's scope through `club_core`'s settings service; no other club table is read.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import { Organization } from '@open-mercato/core/modules/directory/data/entities'
import { findOneWithDecryption, findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'
import { PilotRecord } from '../data/entities'
import { clubStatusView, type ClubStatusView } from '../lib/club-status'
import { isLapseRuleEnabled } from '../lib/lapse'
import { isProductionInstance, readOperatorScope, type OperatorScope } from '../lib/operator-scope'
import { DEFAULT_LENGTH_MONTHS } from '../lib/pilot-dates'
import { operatorContactAddress } from '../lib/reminders'
import {
  clubToday,
  filterPilots,
  pilotView,
  snapshotChanges,
  type HistoryChange,
  type PilotList,
  type PilotListFilter,
  type PilotRowData,
  type PilotView,
} from '../lib/pilot-view'
import { latestSnapshots, pilotSnapshots, type SnapshotView } from './snapshots'

const CLUB_CORE_SETTINGS = 'clubCoreSettings'
const ACTION_LOG_SERVICE = 'actionLogService'

/** The audit resource kind of a register row (`GET …/history` reads the action log by it). */
export const PILOT_RESOURCE_KIND = 'pilot_register.pilot'

export type ClubScope = { tenantId: string; organizationId: string }

export type ClubIdentity = { name: string; slug: string | null; timeZone: string; locale: string }

export type PilotDetail = PilotView & {
  note: string | null
  snapshots: SnapshotView[]
  /** Whether the staging pilot action is offered (#1396): a not counted row, marking only off production. */
  stagingPilotActionAllowed: boolean
}

export type PilotHistoryEntry = {
  id: string
  createdAt: string
  /** The command's short name (`create`, `start`, `update`, `mark_paid`, `extend`, `end`, `club_deleted`). */
  action: string
  /** The operator's display name or e-mail; null for an automatic change (subscriber, job, shell). */
  actor: string | null
  reason: string | null
  changes: HistoryChange[]
}

export type PilotHistory = {
  items: PilotHistoryEntry[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

function emOf(container: AwilixContainer): EntityManager {
  return container.resolve<EntityManager>('em').fork()
}

let verified: { key: string; ok: boolean } | null = null

/**
 * The operator scope when the environment names it and the directory holds that organization in that tenant; null
 * otherwise (fail closed: `configuration_missing`). The check is cached per process for the same ids.
 */
export async function operatorScopeOf(
  container: AwilixContainer,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<OperatorScope | null> {
  const scope = readOperatorScope(env)
  if (!scope) return null
  const key = `${scope.tenantId}/${scope.organizationId}`
  if (verified?.key !== key || !verified.ok) {
    const organization = await emOf(container).findOne(Organization, {
      id: scope.organizationId,
      tenant: scope.tenantId,
      deletedAt: null,
    })
    verified = { key, ok: organization !== null }
  }
  return verified.ok ? scope : null
}

/** The club's name, public slug, time zone and default locale, read in the club's own scope. */
export async function clubIdentity(
  container: AwilixContainer,
  club: ClubScope,
  em?: EntityManager,
): Promise<ClubIdentity> {
  const settings = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS)
  const snapshot = await settings.get(club, em)
  const name = (await settings.organizationName(club, em)) ?? snapshot.publicSettings.publicSlug ?? club.organizationId
  return {
    name,
    slug: snapshot.publicSettings.publicSlug,
    timeZone: snapshot.values.timezone,
    locale: snapshot.values.defaultLocale,
  }
}

/** A new row's fields (status `awaiting_activation`, the default length). */
export function newPilotRow(scope: OperatorScope, club: ClubScope, identity: ClubIdentity, counted: boolean) {
  return {
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    clubTenantId: club.tenantId,
    clubOrganizationId: club.organizationId,
    clubName: identity.name,
    clubSlug: identity.slug,
    clubTimeZone: identity.timeZone,
    clubLocale: identity.locale,
    counted,
    status: 'awaiting_activation' as const,
    lengthMonths: DEFAULT_LENGTH_MONTHS,
  }
}

export function rowData(row: PilotRecord): PilotRowData {
  return {
    id: row.id,
    clubOrganizationId: row.clubOrganizationId,
    clubName: row.clubName,
    clubSlug: row.clubSlug ?? null,
    clubTimeZone: row.clubTimeZone,
    clubLocale: row.clubLocale,
    counted: row.counted,
    status: row.status,
    startDate: row.startDate ?? null,
    lengthMonths: row.lengthMonths,
    endDate: row.endDate ?? null,
    firstPaidMonth: row.firstPaidMonth ?? null,
    firstPaidMonthOverridden: row.firstPaidMonthOverridden,
    agreedTierLabel: row.agreedTierLabel ?? null,
    decidedAt: row.decidedAt ?? null,
    clubDeletedAt: row.clubDeletedAt ?? null,
    lapseStage: row.lapseStage ?? null,
    lapseStartedOn: row.lapseStartedOn ?? null,
    stagingPilot: row.stagingPilot,
    stagingPilotSince: row.stagingPilotSince ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

/** The row of one club (by its organization id) in the operator scope, decrypted; `lock` inside a transaction. */
export function findClubPilot(
  em: EntityManager,
  scope: OperatorScope,
  clubOrganizationId: string,
  options: { lock?: boolean } = {},
): Promise<PilotRecord | null> {
  return findOneWithDecryption(
    em,
    PilotRecord,
    { ...scope, clubOrganizationId, deletedAt: null },
    options.lock ? { lockMode: LockMode.PESSIMISTIC_WRITE } : {},
    scope,
  )
}

/** A row by its own id in the operator scope, decrypted; `lock` inside a transaction. */
export function findPilot(
  em: EntityManager,
  scope: OperatorScope,
  id: string,
  options: { lock?: boolean } = {},
): Promise<PilotRecord | null> {
  return findOneWithDecryption(
    em,
    PilotRecord,
    { ...scope, id, deletedAt: null },
    options.lock ? { lockMode: LockMode.PESSIMISTIC_WRITE } : {},
    scope,
  )
}

/** `GET /api/pilot_register/pilots`: every row of the register, filtered and paged in memory (one row per club). */
export async function listPilots(
  container: AwilixContainer,
  scope: OperatorScope,
  filter: PilotListFilter,
  now: Date = new Date(),
): Promise<PilotList> {
  const rows = await findWithDecryption(emOf(container), PilotRecord, { ...scope, deletedAt: null }, {}, scope)
  const latest = await latestSnapshots(container, scope)
  return filterPilots(
    rows.map((row) => pilotView(rowData(row), now, latest.get(row.id) ?? null)),
    filter,
  )
}

/** `GET /api/pilot_register/pilots/{id}`: one row with its note and its monthly snapshots (newest first), or null. */
export async function readPilot(
  container: AwilixContainer,
  scope: OperatorScope,
  id: string,
  now: Date = new Date(),
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<PilotDetail | null> {
  const row = await findPilot(emOf(container), scope, id)
  if (!row) return null
  const snapshots = await pilotSnapshots(container, scope, row.id)
  const latest = snapshots[0] ? { count: snapshots[0].activePlayers, tier: snapshots[0].tierLabel } : null
  return {
    ...pilotView(rowData(row), now, latest),
    note: row.note ?? null,
    snapshots,
    stagingPilotActionAllowed: !row.counted && (row.stagingPilot || !isProductionInstance(env)),
  }
}

type LogEntry = {
  id: string
  createdAt: Date
  actorUserId?: string | null
  snapshotBefore?: unknown
  snapshotAfter?: unknown
  contextJson?: unknown
}

type ActionLogReader = {
  list(
    query: Record<string, unknown>,
  ): Promise<{ items: LogEntry[]; total: number; page: number; pageSize: number; totalPages: number }>
}

function contextText(context: unknown, key: 'reason' | 'action'): string | null {
  if (!context || typeof context !== 'object') return null
  const value = (context as Record<string, unknown>)[key]
  return typeof value === 'string' && value !== '' ? value : null
}

/** Display names of the operator-tenant users who acted (no user of a club is ever read). */
async function actorNames(em: EntityManager, scope: OperatorScope, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const users = await findWithDecryption(
    em,
    User,
    { id: { $in: ids }, tenantId: scope.tenantId, deletedAt: null },
    {},
    scope,
  )
  return new Map(users.map((user) => [user.id, user.name?.trim() || user.email]))
}

/** `GET …/pilots/{id}/history`: the row's action-log entries in the operator scope, newest first; null for no row. */
export async function pilotHistory(
  container: AwilixContainer,
  scope: OperatorScope,
  id: string,
  paging: { page: number; pageSize: number },
): Promise<PilotHistory | null> {
  const em = emOf(container)
  if (!(await findPilot(em, scope, id))) return null
  if (!container.hasRegistration(ACTION_LOG_SERVICE)) {
    return { items: [], total: 0, page: paging.page, pageSize: paging.pageSize, totalPages: 1 }
  }
  const logs = container.resolve<ActionLogReader>(ACTION_LOG_SERVICE)
  const result = await logs.list({
    ...scope,
    resourceKind: PILOT_RESOURCE_KIND,
    resourceId: id,
    sortField: 'createdAt',
    sortDir: 'desc',
    page: paging.page,
    pageSize: paging.pageSize,
  })
  const actorIds = [
    ...new Set(result.items.map((entry) => entry.actorUserId).filter((value): value is string => !!value)),
  ]
  const names = await actorNames(em, scope, actorIds)
  return {
    items: result.items.map((entry) => ({
      id: entry.id,
      createdAt: new Date(entry.createdAt).toISOString(),
      action: contextText(entry.contextJson, 'action') ?? 'unknown',
      actor: entry.actorUserId ? (names.get(entry.actorUserId) ?? null) : null,
      reason: contextText(entry.contextJson, 'reason'),
      changes: snapshotChanges(entry.snapshotBefore, entry.snapshotAfter),
    })),
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    totalPages: result.totalPages,
  }
}

/**
 * `GET /api/pilot_register/club-status` (#995): the caller's own club's pilot, narrowed to the row whose club tenant and
 * organization are the session's; null for no operator scope, no row, a row not counted or a deleted club's row.
 */
export async function readClubStatus(
  container: AwilixContainer,
  club: ClubScope,
  now: Date = new Date(),
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<ClubStatusView | null> {
  const scope = await operatorScopeOf(container, env)
  if (!scope) return null
  const row = await findClubPilot(emOf(container), scope, club.organizationId)
  if (!row || row.clubTenantId !== club.tenantId || !row.counted || row.clubDeletedAt) return null
  return clubStatusView(
    {
      status: row.status,
      endDate: row.endDate ?? null,
      firstPaidMonth: row.firstPaidMonth ?? null,
      firstPaidMonthOverridden: row.firstPaidMonthOverridden,
      lapseStage: row.lapseStage ?? null,
      lapseStartedOn: row.lapseStartedOn ?? null,
    },
    clubToday(now, row.clubTimeZone),
    operatorContactAddress(env),
    isLapseRuleEnabled(env),
  )
}
