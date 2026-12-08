// The club's SZSP event type and subtype dictionary (SZSP copy view spec phase 2, REQ-SZ05; owner decision on #1021,
// 2026-12-02): the rows of `activities_szsp_event_types` in the club's scope. A club that has not been seeded yet (the
// seed runs when the club turns certification on) reads the provisional default, so every reader sees the same
// dictionary the club will get; the first edit seeds it before it writes.
import type { EntityManager } from '@mikro-orm/postgresql'
import { createHash, randomUUID } from 'node:crypto'
import { SzspEventType } from '../data/entities'
import { activitiesErrors } from '../api/errors'
import {
  SZSP_DEFAULT_DICTIONARY,
  SZSP_DEFAULT_HISTORY,
  SZSP_DICTIONARY_VERSION,
  szspDefaultUpdateOffered,
  szspDefaultUpdatePlan,
  type SzspCodeUsage,
  type SzspDefaultUpdatePlan,
  type SzspDefaultVersion,
  isAllowedSzspSelection,
  nextSzspSelection,
  sortedSzspEntries,
  szspIndex,
  type SzspEntry,
  type SzspSelection,
} from '../lib/szsp-dictionary'
import type { AwilixContainer } from 'awilix'
import { clubPzpnSchool, type ActivitiesScope } from './directory'

export type SzspDictionaryRow = SzspEntry & { id: string; updatedAt: string }

/** The entry fields of a dictionary row as the routes answer it (without its id and version). */
function szspEntryOfRow(row: SzspDictionaryRow): SzspEntry {
  return {
    code: row.code,
    label: row.label,
    parentCode: row.parentCode,
    billable: row.billable,
    kind: row.kind,
    topic: row.topic,
    isActive: row.isActive,
    position: row.position,
  }
}

export function szspEntryOf(row: SzspEventType): SzspEntry {
  return {
    code: row.code,
    label: row.label,
    parentCode: row.parentCode ?? null,
    billable: row.billable,
    kind: row.kind,
    topic: row.topic ?? null,
    isActive: row.isActive,
    position: row.position,
  }
}

/** The club's live dictionary rows, sorted (types, each followed by its subtypes). */
export async function szspDictionaryRows(em: EntityManager, scope: ActivitiesScope): Promise<SzspDictionaryRow[]> {
  const rows = await em.find(SzspEventType, { ...scope, deletedAt: null })
  const byCode = new Map(rows.map((row) => [row.code, row]))
  return sortedSzspEntries(rows.map(szspEntryOf)).map((item) => {
    const row = byCode.get(item.code) as SzspEventType
    return { ...item, id: row.id, updatedAt: row.updatedAt.toISOString() }
  })
}

/** The club's dictionary: its own entries, or the provisional default while it has none. */
export async function szspDictionary(em: EntityManager, scope: ActivitiesScope): Promise<SzspEntry[]> {
  const rows = await em.find(SzspEventType, { ...scope, deletedAt: null })
  return rows.length > 0 ? sortedSzspEntries(rows.map(szspEntryOf)) : [...SZSP_DEFAULT_DICTIONARY]
}

/**
 * Seeds the provisional default into a club that has no entries yet; idempotent and safe under concurrency (an entry
 * already present is left as it is). Returns how many entries it added.
 */
export async function seedSzspDictionary(em: EntityManager, scope: ActivitiesScope): Promise<number> {
  const existing = await em.count(SzspEventType, { ...scope, deletedAt: null })
  if (existing > 0) return 0
  const now = new Date()
  let added = 0
  for (const item of SZSP_DEFAULT_DICTIONARY) {
    const inserted = await em.execute(
      `insert into "activities_szsp_event_types" ("id", "tenant_id", "organization_id", "created_at", "updated_at", "code", "label", "parent_code", "billable", "kind", "topic", "is_active", "position")
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict ("organization_id", "code") where deleted_at is null do nothing
       returning "id"`,
      [
        randomUUID(),
        scope.tenantId,
        scope.organizationId,
        now,
        now,
        item.code,
        item.label,
        item.parentCode,
        item.billable,
        item.kind,
        item.topic,
        item.isActive,
        item.position,
      ],
    )
    added += inserted.length
  }
  return added
}

/**
 * The pair a series or session write stores, checked against the club's dictionary (400 `szsp_type_unknown`); a
 * deactivated entry passes only where it is already stored.
 */
export async function checkedSzspSelection(
  em: EntityManager,
  scope: ActivitiesScope,
  current: SzspSelection,
  input: { szspEventType?: string | null; szspEventSubtype?: string | null },
): Promise<SzspSelection> {
  const next = nextSzspSelection(current, input)
  if (next.type === current.type && next.subtype === current.subtype) return next
  if (!isAllowedSzspSelection(szspIndex(await szspDictionary(em, scope)), next, current)) {
    return activitiesErrors.throw('szsp_type_unknown')
  }
  return next
}

/**
 * The dictionary as `GET /api/activities/szsp/event-types` answers it: the club's entries, or the provisional default
 * (without ids) while the club has none.
 */
export async function readSzspDictionaryPage(
  container: AwilixContainer,
  scope: ActivitiesScope,
): Promise<{ items: (SzspEntry & { id: string | null; updatedAt: string | null })[]; seeded: boolean }> {
  const em = container.resolve<EntityManager>('em').fork()
  const rows = await szspDictionaryRows(em, scope)
  if (rows.length > 0) return { items: rows, seeded: true }
  return {
    items: (await szspDictionary(em, scope)).map((item) => ({ ...item, id: null, updatedAt: null })),
    seeded: false,
  }
}

/**
 * How many live series and sessions of the club store each SZSP code, as type or subtype; cancelled and past sessions
 * count (#1306: a used entry is never removed). Reads through the tenant and organization indexes.
 */
export async function szspUsedCodes(
  em: EntityManager,
  scope: ActivitiesScope,
): Promise<Map<string, SzspCodeUsage>> {
  const rows: { code: string; series: number; sessions: number }[] = await em.execute(
    `select code, sum(series)::int as series, sum(sessions)::int as sessions from (
       select szsp_event_type as code, 1 as series, 0 as sessions from "activities_activities"
        where tenant_id = ? and organization_id = ? and deleted_at is null and szsp_event_type is not null
       union all
       select szsp_event_subtype, 1, 0 from "activities_activities"
        where tenant_id = ? and organization_id = ? and deleted_at is null and szsp_event_subtype is not null
       union all
       select szsp_event_type, 0, 1 from "activities_occurrences"
        where tenant_id = ? and organization_id = ? and deleted_at is null and szsp_event_type is not null
       union all
       select szsp_event_subtype, 0, 1 from "activities_occurrences"
        where tenant_id = ? and organization_id = ? and deleted_at is null and szsp_event_subtype is not null
     ) used group by code`,
    Array.from({ length: 4 }, () => [scope.tenantId, scope.organizationId]).flat(),
  )
  return new Map(rows.map((row) => [row.code, { series: row.series, sessions: row.sessions }]))
}

/** The version of the club's live rows the preview showed: a hash of their ids and `updatedAt`, in id order. */
export function szspDictionaryFingerprint(rows: readonly Pick<SzspDictionaryRow, 'id' | 'updatedAt'>[]): string {
  const material = [...rows]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((row) => `${row.id}@${row.updatedAt}`)
    .join('\n')
  return createHash('sha256').update(material).digest('hex')
}

export type SzspDefaultUpdate = {
  plan: SzspDefaultUpdatePlan
  rows: SzspDictionaryRow[]
  seeded: boolean
  offered: boolean
  version: string
  fingerprint: string
}

/**
 * The plan of "Update to the new default" for the club (#1306) on `em`: offered only to a seeded club whose list differs
 * from the current default beyond kept entries. The command calls it inside its transaction after locking the rows.
 */
export async function szspDefaultUpdate(em: EntityManager, scope: ActivitiesScope): Promise<SzspDefaultUpdate> {
  const rows = await szspDictionaryRows(em, scope)
  const usage = await szspUsedCodes(em, scope)
  const current: SzspDefaultVersion = { version: SZSP_DICTIONARY_VERSION, entries: SZSP_DEFAULT_DICTIONARY }
  const seeded = rows.length > 0
  const plan = szspDefaultUpdatePlan(rows.map(szspEntryOfRow), SZSP_DEFAULT_HISTORY, current, usage)
  return {
    plan,
    rows,
    seeded,
    offered: seeded && szspDefaultUpdateOffered(plan),
    version: current.version,
    fingerprint: szspDictionaryFingerprint(rows),
  }
}

/** `GET /api/activities/szsp/event-types/default-update`: the preview, read outside any transaction. */
export async function readSzspDefaultUpdate(
  container: AwilixContainer,
  scope: ActivitiesScope,
): Promise<SzspDefaultUpdate> {
  return szspDefaultUpdate(container.resolve<EntityManager>('em').fork(), scope)
}

/** Seeds the club's dictionary while it holds a PZPN certification level (the settings subscriber, #1021). */
export async function seedSzspDictionaryIfCertified(container: AwilixContainer, scope: ActivitiesScope): Promise<void> {
  const em = container.resolve<EntityManager>('em').fork()
  if ((await clubPzpnSchool(container, scope, em)).level === null) return
  await seedSzspDictionary(em, scope)
}
