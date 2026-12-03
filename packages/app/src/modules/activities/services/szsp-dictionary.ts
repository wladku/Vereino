// The club's SZSP event type and subtype dictionary (SZSP copy view spec phase 2, REQ-SZ05; owner decision on #1021,
// 2026-12-02): the rows of `activities_szsp_event_types` in the club's scope. A club that has not been seeded yet (the
// seed runs when the club turns certification on) reads the provisional default, so every reader sees the same
// dictionary the club will get; the first edit seeds it before it writes.
import type { EntityManager } from '@mikro-orm/postgresql'
import { randomUUID } from 'node:crypto'
import { SzspEventType } from '../data/entities'
import { activitiesErrors } from '../api/errors'
import {
  SZSP_DEFAULT_DICTIONARY,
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

/** Seeds the club's dictionary while it holds a PZPN certification level (the settings subscriber, #1021). */
export async function seedSzspDictionaryIfCertified(container: AwilixContainer, scope: ActivitiesScope): Promise<void> {
  const em = container.resolve<EntityManager>('em').fork()
  if ((await clubPzpnSchool(container, scope, em)).level === null) return
  await seedSzspDictionary(em, scope)
}
