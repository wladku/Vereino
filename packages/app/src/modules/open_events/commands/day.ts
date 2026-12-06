// The day and after (open tournaments spec phase 4, M-OE4, M-OE6, REQ-OE13, REQ-OE15, BR-OE5, BR-OE10; #1114):
// - `open_events.entries.check_in` (organisers): marks an accepted entry arrived, with the players a team brought, or
//   clears it; allowed from the day before the event until the day after it ends (club time zone; 409
//   `check_in_closed`), version-checked (`updatedAt`);
// - `open_events.standings.save` (organisers): the places of a team category's accepted entries (ties allowed) and
//   whether they are published; the category is row-locked and the whole set replaced; version = the latest change of
//   its standings rows (null while it has none); 422 `standings_invalid` (BR-OE10).
// Both are undoable (the audit keeps ids, places and times only, never a name).
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { CrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { scopeContract, trustedScopeOf } from '@/modules/foundation'
import { openEventsErrors } from '../api/errors'
import { OpenEventCategory, OpenEventEntry, OpenEventStanding } from '../data/entities'
import { checkInSchema, standingsSaveSchema } from '../data/validators'
import { checkInOpen, checkInValues, checkInWindow } from '../lib/check-in'
import { standingsProblem, standingsVersion } from '../lib/standings'
import { organisedCategory, standingRowsOf } from '../services/day'
import { clubSettings, clubToday, type OpenEventsScope } from '../services/directory'
import {
  assertVersion,
  entryLog,
  entrySnapshot,
  inWriteTransaction,
  organisedEntry,
  type EntryCommandResult,
  type EntrySnapshot,
} from './shared'

// --- M-OE4: check-in ---

const checkInCommand: CommandHandler<Record<string, unknown>, EntryCommandResult> = {
  id: 'open_events.entries.check_in',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const input = checkInSchema.parse(rawInput)
    const now = new Date()
    // The club's zone and today, read before the transaction opens (#549).
    const trusted = trustedScopeOf(ctx)
    if (!trusted) return openEventsErrors.throw('entry_not_found')
    const settings = await clubSettings(ctx.container, trusted)
    const today = clubToday(settings, now)
    return inWriteTransaction(ctx, 'open_events.entries.check_in', async (em) => {
      const found = await organisedEntry(ctx, em, input.id)
      await assertVersion(found.entry, input.updatedAt)
      if (found.entry.state !== 'accepted') return openEventsErrors.throw('entry_state_conflict')
      const window = checkInWindow(
        found.openEvent.eventStartsAt ?? null,
        found.openEvent.eventEndsAt ?? null,
        settings.timeZone,
      )
      if (found.openEvent.cancelledAt || !checkInOpen(window, today)) {
        return openEventsErrors.throw('check_in_closed')
      }
      const before = entrySnapshot(found.entry)
      const values = checkInValues(found.entry.kind, input, found.entry.playersCount ?? null)
      found.entry.checkedInAt = values.checkedIn ? (found.entry.checkedInAt ?? now) : null
      found.entry.checkedInPlayers = values.players
      found.entry.checkedInByUserId = values.checkedIn ? (ctx.auth?.sub ?? null) : null
      found.entry.updatedAt = now
      await em.flush()
      return { entity: found.entry, actingRole: found.actingRole, before }
    })
  },
  buildLog: ({ result }) =>
    entryLog({
      result,
      labelKey: 'open_events.audit.entries.checkIn',
      fallback: 'Check in an entry',
      context: { arrived: Boolean(result.entity.checkedInAt) },
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await replayEntry(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as EntrySnapshot | null | undefined
    const { em, entry } = await replayEntry(ctx, logEntry.resourceId)
    if (entry.state !== 'accepted' || !before) return
    entry.checkedInAt = before.checkedInAt ? new Date(before.checkedInAt) : null
    entry.checkedInPlayers = before.checkedInPlayers
    entry.checkedInByUserId = before.checkedInByUserId ?? null
    entry.updatedAt = new Date()
    await em.flush()
  },
}

/** Re-authorizes an undo on today's grants inside the replay transaction and returns the entry. */
async function replayEntry(
  ctx: CommandRuntimeContext,
  id: string | null | undefined,
): Promise<{ em: EntityManager; entry: OpenEventEntry }> {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] entry replay needs the replay transaction and the entry id')
  return { em, entry: (await organisedEntry(ctx, em, id)).entry }
}

// --- M-OE6: standings ---

export const STANDINGS_RESOURCE_KIND = 'open_events.standings'

/** The standings of a category as the audit keeps them: entry ids, places and the publication time. */
export type StandingsSnapshot = {
  categoryId: string
  published: boolean
  places: { entryId: string; place: number; publishedAt: string | null }[]
}

export type StandingsResult = {
  category: OpenEventCategory
  actingRole: ActingRole
  before: StandingsSnapshot
  after: StandingsSnapshot
  updatedAt: string | null
}

function standingsSnapshot(categoryId: string, rows: readonly OpenEventStanding[]): StandingsSnapshot {
  return {
    categoryId,
    published: rows.some((row) => row.publishedAt),
    places: rows
      .map((row) => ({ entryId: row.entryId, place: row.place, publishedAt: row.publishedAt?.toISOString() ?? null }))
      .sort((a, b) => a.place - b.place || a.entryId.localeCompare(b.entryId)),
  }
}

/** BR-OE5: the row-locked category of an event the caller organises; anything else answers 404. */
async function lockedCategory(ctx: CommandRuntimeContext, em: EntityManager, categoryId: string) {
  const scope = trustedScopeOf(ctx)
  if (!scope) return openEventsErrors.throw('open_event_not_found')
  const grants = await scopeContract.resolve(ctx, { em })
  const found = await organisedCategory({ container: ctx.container, scope, grants }, em, categoryId)
  if (!found) return openEventsErrors.throw('open_event_not_found')
  await em.findOne(
    OpenEventCategory,
    { id: categoryId, ...scope },
    { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
  )
  return { ...found, scope }
}

/** Replaces the standings rows of a category with `places`, all published at `publishedAt` (or hidden). */
async function writeStandings(
  em: EntityManager,
  scope: OpenEventsScope,
  categoryId: string,
  places: readonly { entryId: string; place: number }[],
  publishedAt: Date | null,
  now: Date,
): Promise<OpenEventStanding[]> {
  await em.nativeDelete(OpenEventStanding, { ...scope, categoryId })
  const rows = places.map((place) =>
    em.create(OpenEventStanding, {
      ...scope,
      categoryId,
      entryId: place.entryId,
      place: place.place,
      publishedAt,
      createdAt: now,
      updatedAt: now,
    }),
  )
  em.persist(rows)
  await em.flush()
  return rows
}

const saveStandingsCommand: CommandHandler<Record<string, unknown>, StandingsResult> = {
  id: 'open_events.standings.save',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const input = standingsSaveSchema.parse(rawInput)
    const now = new Date()
    return inWriteTransaction(ctx, 'open_events.standings.save', async (em) => {
      const found = await lockedCategory(ctx, em, input.categoryId)
      const existing = await standingRowsOf(em, found.scope, input.categoryId)
      if (standingsVersion(existing) !== (input.updatedAt ? new Date(input.updatedAt).toISOString() : null)) {
        throw new CrudHttpError(409, { error: 'record_modified', code: 'optimistic_lock_conflict' })
      }
      const accepted = await em.find(
        OpenEventEntry,
        { ...found.scope, categoryId: input.categoryId, state: 'accepted', deletedAt: null },
        { fields: ['id'] },
      )
      const problem = standingsProblem(
        found.category.kind,
        input.places,
        accepted.map((row) => row.id),
        input.published,
      )
      if (problem) return openEventsErrors.throw(problem)
      const before = standingsSnapshot(input.categoryId, existing)
      const publishedBefore = existing.find((row) => row.publishedAt)?.publishedAt ?? null
      const rows = await writeStandings(
        em,
        found.scope,
        input.categoryId,
        input.places,
        input.published ? (publishedBefore ?? now) : null,
        now,
      )
      return {
        category: found.category,
        actingRole: found.actingRole,
        before,
        after: standingsSnapshot(input.categoryId, rows),
        updatedAt: standingsVersion(rows),
      }
    })
  },
  buildLog: async ({ result }) => {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('open_events.audit.standings.save', 'Save the standings of a category'),
      resourceKind: STANDINGS_RESOURCE_KIND,
      resourceId: result.category.id,
      tenantId: result.category.tenantId,
      organizationId: result.category.organizationId,
      snapshotBefore: result.before,
      snapshotAfter: result.after,
      payload: { undo: { before: result.before, after: result.after } },
      context: { actingRole: result.actingRole, published: result.after.published },
    }
  },
  async authorizeReplay({ ctx, logEntry }) {
    const em = ctx.transactionalEm
    if (!em || !logEntry.resourceId) throw new Error('[internal] standings replay needs the replay transaction')
    await lockedCategory(ctx, em, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as StandingsSnapshot | null | undefined
    const em = ctx.transactionalEm
    if (!em || !logEntry.resourceId || !before) return
    const found = await lockedCategory(ctx, em, logEntry.resourceId)
    // Only entries still accepted get their place back (a withdrawn team has none to restore).
    const accepted = new Set(
      (
        await em.find(
          OpenEventEntry,
          { ...found.scope, categoryId: logEntry.resourceId, state: 'accepted', deletedAt: null },
          { fields: ['id'] },
        )
      ).map((row) => row.id),
    )
    const publishedAt = before.places.find((place) => place.publishedAt)?.publishedAt ?? null
    await writeStandings(
      em,
      found.scope,
      logEntry.resourceId,
      before.places.filter((place) => accepted.has(place.entryId)),
      publishedAt ? new Date(publishedAt) : null,
      new Date(),
    )
  },
}

registerCommand(checkInCommand)
registerCommand(saveStandingsCommand)
