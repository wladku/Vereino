// The fixture import's reads (fixture import spec `.ai/specs/2026-12-19-vereino-fixture-import.md`, phase 1, #1853;
// REQ-FI01…FI04, REQ-FI06; DD-FI04…DD-FI10, DD-FI12): the team (a live `team` group in the caller's coordinator or
// club administrator scope; another club's id answers 404 `fixture_group_not_found` like an unknown one, D-034), the
// home place, the snapshot of the team's matches, the classification of the rows with their opening-hours and `findConflicts`
// checks, and the stamps behind the preview hash (DD-FI07). Shared by `POST /api/activities/fixtures/preview` (mode
// `preview`: a failing occupancy provider only warns) and the command `activities.fixtures.import` (mode `save`, under
// the schedule lock: it fails closed). No writes here.
import { createHash } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { normalizeTeamName, type ImportSheet } from '@vereino/core'
import { assertInScope, scopeContract, type TrustedScope } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { PLAN_KINDS, groupTarget } from '../commands/shared'
import { Activity, Attendance, Occurrence } from '../data/entities'
import {
  FIXTURE_MAX_ROWS,
  classifyFixtures,
  detectTeams,
  fixtureColumns,
  fixtureStampText,
  isWritable,
  matchesNotInFile,
  previewDigestText,
  readFixtureSheet,
  resolveOurTeam,
  type ClassifiedFixture,
  type ExistingMatch,
  type Fixture,
  type FixtureRawCells,
  type FixtureRowError,
} from '../lib/fixture-import'
import { eventOutsideOpeningHours, type OpeningWindowView } from '../lib/opening-hours'
import type { GroupDirectoryEntry } from '../../groups/services/group-directory'
import {
  assertBookablePlace,
  clubClock,
  findExternalTeams,
  findExternalTeamsByNames,
  findGroups,
  placeOpeningHours,
  placeOptions,
  type ActivitiesScope,
} from './directory'
import type { ConflictKind } from '../lib/activities-rules'
import { findConflicts, type ConflictingBlock, type ConflictingSession } from './schedule'

/** The form choices of a preview or a commit. */
export type FixtureForm = {
  ourTeam?: string | null
  homePlaceId?: string | null
  matchMinutes: number
}

/** A row's conflict: a booking, a session or the place's capacity (`findConflicts`), or the opening hours. */
export type FixtureConflict =
  | { kind: ConflictKind; sessions: ConflictingSession[]; blocks: ConflictingBlock[] }
  | { kind: 'closed'; opening: OpeningWindowView[] }

/** A row of the preview answer: classified, or unreadable (`error` with its raw cells), or unclassified (no team). */
export type FixturePreviewRow = Omit<ClassifiedFixture, 'classification' | 'fixture'> & {
  fixture: Fixture | null
  classification: ClassifiedFixture['classification'] | 'unclassified'
  /** The classification a `conflict` row would have had without its conflict. */
  wouldBe?: ClassifiedFixture['classification']
  conflict?: FixtureConflict
  raw?: FixtureRawCells
  error?: FixtureRowError
  /** SHA-256 of the row's canonical text (`fixtureStampText`); only on a writable row. */
  stamp?: string
}

/** A forked entity manager for one fixture request (the routes hold no ORM import, foundation spec REQ-F16). */
export function fixtureEm(ctx: CommandRuntimeContext): EntityManager {
  return ctx.container.resolve<EntityManager>('em').fork()
}

/**
 * The team of the request, in the caller's coordinator or club administrator scope (DD-FI10): 404
 * `fixture_group_not_found` for another club's or an unknown group, 403 `scope_denied` for a team of another section,
 * 422 for a class group.
 */
export async function authorizedTeam(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: TrustedScope,
  groupId: string,
): Promise<GroupDirectoryEntry> {
  const group = await fixtureTeam(ctx, em, scope, groupId)
  await assertInScope(await scopeContract.resolve(ctx), PLAN_KINDS, groupTarget(groupId, scope, group))
  await assertImportableTeam(group)
  return group
}

/** The team of an import: a live, active `team` group of the club in the caller's planning scope. */
export async function fixtureTeam(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  groupId: string,
): Promise<GroupDirectoryEntry> {
  const group = (await findGroups(ctx.container, scope, [groupId], em)).get(groupId) ?? null
  if (!group) return activitiesErrors.throw('fixture_group_not_found', { field: 'groupId' })
  return group
}

/** 422 for a class group (`activity_type_requires_team`) or an inactive team (`activity_group_inactive`). */
export async function assertImportableTeam(group: GroupDirectoryEntry): Promise<void> {
  if (group.kind !== 'team') await activitiesErrors.throw('activity_type_requires_team', { type: 'match' })
  if (!group.isActive) await activitiesErrors.throw('activity_group_inactive')
}

/** The team's live one-off `match` activities with their one live session, the rows are classified against. */
type MatchRecord = { activity: Activity; occurrence: Occurrence; match: ExistingMatch }

export type FixtureContext = {
  timeZone: string
  now: Date
  records: MatchRecord[]
  existing: ExistingMatch[]
  /** The club's bookable places by normalized name. */
  places: Map<string, string>
}

/** Reads the snapshot of the team's matches (never a club event's part) and the club's bookable places. */
export async function loadFixtureContext(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  groupId: string,
  now: Date,
): Promise<FixtureContext> {
  const { timeZone } = await clubClock(ctx.container, scope, now, em)
  const activities = await em.find(
    Activity,
    { ...scope, groupId, type: 'match', recurrenceRule: null, clubEventId: null, deletedAt: null },
    { orderBy: { id: 'asc' } },
  )
  const sessions =
    activities.length > 0
      ? await em.find(Occurrence, { ...scope, activityId: { $in: activities.map((row) => row.id) }, deletedAt: null })
      : []
  const byActivity = new Map<string, Occurrence[]>()
  for (const session of sessions)
    byActivity.set(session.activityId, [...(byActivity.get(session.activityId) ?? []), session])
  const opponents = await findExternalTeams(
    ctx.container,
    scope,
    activities.flatMap((row) => (row.opponentExternalTeamId ? [row.opponentExternalTeamId] : [])),
    em,
  )
  const occurrenceIds = sessions.map((row) => row.id)
  const marked =
    occurrenceIds.length > 0
      ? await em.find(
          Attendance,
          {
            ...scope,
            deletedAt: null,
            occurrenceId: { $in: occurrenceIds },
            $or: [{ actual: { $ne: null } }, { declared: { $ne: 'unknown' } }],
          },
          { fields: ['id', 'occurrenceId'] },
        )
      : []
  const attended = new Set(marked.map((row) => row.occurrenceId))
  const records: MatchRecord[] = []
  for (const activity of activities) {
    const own = byActivity.get(activity.id) ?? []
    // A one-off activity has one session; anything else is not a fixture to match.
    if (own.length !== 1) continue
    const [occurrence] = own
    records.push({
      activity,
      occurrence,
      match: {
        activityId: activity.id,
        occurrenceId: occurrence.id,
        key: activity.externalFixtureId ?? null,
        startAt: occurrence.startAt,
        endAt: occurrence.endAt,
        placeId: occurrence.placeId,
        venueName: occurrence.venueName ?? null,
        isAway: activity.isAway,
        opponentName: activity.opponentExternalTeamId
          ? (opponents.get(activity.opponentExternalTeamId)?.name ?? null)
          : null,
        status: occurrence.status,
        blocked: attended.has(occurrence.id) || occurrence.scoreHome != null || occurrence.scoreAway != null,
        updatedAt: occurrence.updatedAt.toISOString(),
      },
    })
  }
  const places = new Map<string, string>()
  for (const place of await placeOptions(ctx.container, scope, em)) {
    const name = normalizeTeamName(place.name)
    if (place.isLeaf && !place.isExternal && name && !places.has(name)) places.set(name, place.id)
  }
  return { timeZone, now, records, existing: records.map((record) => record.match), places }
}

/**
 * The home place of the import: the form's (404 for an unknown or foreign place, 422 `place_not_bookable` for one
 * with children), else the place of the team's most recent home match, else none.
 */
export async function resolveHomePlace(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  homePlaceId: string | null | undefined,
  existing: readonly ExistingMatch[],
): Promise<string | null> {
  if (homePlaceId) {
    await assertBookablePlace(ctx.container, scope, homePlaceId, em)
    return homePlaceId
  }
  const latest = existing
    .filter((match) => !match.isAway && match.placeId)
    .sort((a, b) => b.startAt.getTime() - a.startAt.getTime())[0]
  return latest?.placeId ?? null
}

/** The rows of the sheet: 422 `fixture_format_invalid` without the required columns, `fixture_too_large` above 200. */
export async function sheetFixtures(sheet: ImportSheet) {
  const { columns, missing } = fixtureColumns(sheet.header)
  if (missing.length > 0) {
    await activitiesErrors.throw('fixture_format_invalid', { problem: 'columns_missing', columns: missing })
  }
  if (sheet.rows.length > FIXTURE_MAX_ROWS) {
    await activitiesErrors.throw('fixture_too_large', { maxRows: FIXTURE_MAX_ROWS })
  }
  return readFixtureSheet(sheet, columns)
}

/** Our team's spelling in the rows: the given name (422 `fixture_team_unknown` when no row has it), else the detected. */
export async function ourTeamOf(fixtures: readonly Fixture[], given: string | null | undefined) {
  const { teamNames, detected } = detectTeams(fixtures)
  if (!given) return { teamNames, ourTeam: detected }
  const ourTeam = resolveOurTeam(teamNames, given)
  if (!ourTeam) await activitiesErrors.throw('fixture_team_unknown', { field: 'ourTeam' })
  return { teamNames, ourTeam }
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

/** A writable row's stamp (DD-FI07). */
export function fixtureStamp(row: ClassifiedFixture): string {
  return sha256(fixtureStampText(row))
}

/** The `previewHash` of the kept rows (`previewDigestText` over their stamps). */
export function previewHashOf(rows: readonly { rowNo: number; stamp?: string | null }[], keep: readonly number[]) {
  return sha256(previewDigestText(rows, keep))
}

/** Whether the row moves or creates a session that must be checked (an adopted match without changes stays put). */
function needsCheck(row: ClassifiedFixture): boolean {
  return isWritable(row.classification) && !(row.classification === 'adopted' && (row.changes ?? []).length === 0)
}

/**
 * The opening-hours and `findConflicts` checks of the given writable rows, all at once (DD-FI08): per row number its
 * conflict. A home row at a club place is checked against the place tree, the facility bookings and the place's
 * capacity; an away row occupies no club place and has no coach, so nothing is checked. Mode `save` fails closed when
 * the occupancy provider fails; `preview` reports `providerFailed`.
 */
export async function fixtureConflicts(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  rows: readonly ClassifiedFixture[],
  timeZone: string,
  mode: 'save' | 'preview',
): Promise<{ conflicts: Map<number, FixtureConflict>; providerFailed: boolean }> {
  const conflicts = new Map<number, FixtureConflict>()
  const atPlaces = rows.filter((row) => needsCheck(row) && row.target?.placeId)
  const byPlace = new Map<string, ClassifiedFixture[]>()
  for (const row of atPlaces) {
    const placeId = row.target?.placeId as string
    byPlace.set(placeId, [...(byPlace.get(placeId) ?? []), row])
  }
  const hours = await placeOpeningHours(ctx.container, scope, [...byPlace.keys()], em)
  let providerFailed = false
  for (const [placeId, placeRows] of byPlace) {
    for (const row of placeRows) {
      const target = row.target as NonNullable<ClassifiedFixture['target']>
      const opening = eventOutsideOpeningHours(
        hours.get(placeId) ?? null,
        new Date(target.startAt),
        new Date(target.endAt),
        timeZone,
      )
      if (opening) conflicts.set(row.rowNo, { kind: 'closed', opening })
    }
    const report = await findConflicts(
      ctx.container,
      em,
      scope,
      {
        candidates: placeRows.map((row) => ({
          key: String(row.rowNo),
          startAt: new Date((row.target as NonNullable<ClassifiedFixture['target']>).startAt),
          endAt: new Date((row.target as NonNullable<ClassifiedFixture['target']>).endAt),
        })),
        placeId,
        coachPersonId: null,
        ignoreIds: placeRows.flatMap((row) => (row.existing ? [row.existing.occurrenceId] : [])),
      },
      mode,
    )
    providerFailed ||= report.providerFailed
    for (const entry of report.conflicts) {
      const rowNo = Number(entry.key)
      if (!conflicts.has(rowNo)) {
        conflicts.set(rowNo, { kind: entry.kind, sessions: entry.sessions, blocks: entry.blocks })
      }
    }
  }
  return { conflicts, providerFailed }
}

export type FixturePreview = {
  teamNames: string[]
  ourTeam: string | null
  homePlaceId: string | null
  matchMinutes: number
  rows: FixturePreviewRow[]
  notInFile: Array<{ occurrenceId: string; activityId: string; startAt: string; name: string }>
  providerFailed: boolean
  previewHash: string
  counts: Record<string, number>
}

/**
 * The preview of a sheet for a team (no writes): the classified rows with their conflicts and stamps, our team's
 * candidates, the matches not in the file, and the hash of every writable row (the page keeps them all by default).
 */
export async function previewFixtures(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  group: GroupDirectoryEntry,
  sheet: ImportSheet,
  form: FixtureForm,
  now: Date = new Date(),
): Promise<FixturePreview> {
  // A foreign or unknown home place answers 404 before the file is looked at (D-034).
  if (form.homePlaceId) await assertBookablePlace(ctx.container, scope, form.homePlaceId, em)
  const read = await sheetFixtures(sheet)
  const fixtures = read.flatMap((row) => (row.fixture ? [row.fixture] : []))
  const context = await loadFixtureContext(ctx, em, scope, group.id, now)
  const homePlaceId = await resolveHomePlace(ctx, em, scope, form.homePlaceId, context.existing)
  const { teamNames, ourTeam } = await ourTeamOf(fixtures, form.ourTeam)
  const unreadable: FixturePreviewRow[] = read.flatMap((row) =>
    row.fixture
      ? []
      : [{ rowNo: row.rowNo, fixture: null, classification: 'error' as const, error: row.error, raw: row.raw }],
  )
  let classified: FixturePreviewRow[] = []
  let providerFailed = false
  let notInFile: FixturePreview['notInFile'] = []
  if (ourTeam) {
    const rows = classifyFixtures(fixtures, {
      ourTeam,
      homePlaceId,
      places: context.places,
      matchMinutes: form.matchMinutes,
      timeZone: context.timeZone,
      now,
      existing: context.existing,
    })
    const checked = await fixtureConflicts(ctx, em, scope, rows, context.timeZone, 'preview')
    providerFailed = checked.providerFailed
    classified = rows.map((row): FixturePreviewRow => {
      const conflict = checked.conflicts.get(row.rowNo)
      if (conflict) return { ...row, classification: 'conflict', wouldBe: row.classification, conflict }
      return isWritable(row.classification) ? { ...row, stamp: fixtureStamp(row) } : row
    })
    const names = new Map(context.records.map((record) => [record.occurrence.id, record.activity.name]))
    notInFile = matchesNotInFile(rows, context.existing, now).map((match) => ({
      occurrenceId: match.occurrenceId,
      activityId: match.activityId,
      startAt: match.startAt.toISOString(),
      name: names.get(match.occurrenceId) as string,
    }))
  } else {
    classified = fixtures.map((fixture) => ({ rowNo: fixture.rowNo, fixture, classification: 'unclassified' }))
  }
  const rows = [...classified, ...unreadable].sort((a, b) => a.rowNo - b.rowNo)
  const counts: Record<string, number> = {}
  for (const row of rows) counts[row.classification] = (counts[row.classification] ?? 0) + 1
  const writable = rows.filter((row) => row.stamp).map((row) => row.rowNo)
  return {
    teamNames,
    ourTeam,
    homePlaceId,
    matchMinutes: form.matchMinutes,
    rows,
    notInFile,
    providerFailed,
    previewHash: previewHashOf(rows, writable),
    counts,
  }
}

/** The commit's input after validation (`fixtureCommitSchema`). */
export type FixtureCommitInput = {
  groupId: string
  ourTeam?: string
  homePlaceId?: string | null
  matchMinutes: number
  fixtures: Array<Omit<Fixture, 'venue' | 'round'> & { venue?: string | null; round?: string | null }>
  keep: number[]
  previewHash: string
}

/**
 * The commit's classification again (DD-FI07): our team (422 `fixture_team_unknown` when missing or named by no row),
 * the home place, the rows, the kept ones, and whether the kept rows still hash to the preview's `previewHash` — every
 * kept row writable and unchanged since the preview. The route runs it before the lock to create missing opponents;
 * the command runs it again under the lock.
 */
export async function classifyCommit(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  input: FixtureCommitInput,
  now: Date,
) {
  if (!input.ourTeam) await activitiesErrors.throw('fixture_team_unknown', { field: 'ourTeam' })
  const context = await loadFixtureContext(ctx, em, scope, input.groupId, now)
  const homePlaceId = await resolveHomePlace(ctx, em, scope, input.homePlaceId, context.existing)
  const fixtures: Fixture[] = input.fixtures.map((row) => ({
    ...row,
    venue: row.venue ?? null,
    round: row.round ?? null,
  }))
  const { ourTeam } = await ourTeamOf(fixtures, input.ourTeam)
  const rows = classifyFixtures(fixtures, {
    ourTeam: ourTeam as string,
    homePlaceId,
    places: context.places,
    matchMinutes: input.matchMinutes,
    timeZone: context.timeZone,
    now,
    existing: context.existing,
  })
  const keep = new Set(input.keep)
  const kept = rows.filter((row) => keep.has(row.rowNo))
  const writable = kept.length === keep.size && kept.every((row) => isWritable(row.classification))
  const stamped = writable ? kept.map((row) => ({ rowNo: row.rowNo, stamp: fixtureStamp(row) })) : []
  const fresh = writable && previewHashOf(stamped, [...keep]) === input.previewHash
  return { context, homePlaceId, rows, kept, fresh }
}

/** The opponents of the kept `new` rows with no live external team of that name yet, one name per normalized form. */
export async function missingOpponents(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ActivitiesScope,
  kept: readonly ClassifiedFixture[],
): Promise<string[]> {
  const names = kept.flatMap((row) => (row.classification === 'new' && row.target ? [row.target.opponent] : []))
  const found = await findExternalTeamsByNames(ctx.container, scope, names, em)
  const missing = new Map<string, string>()
  for (const name of names) {
    const key = normalizeTeamName(name)
    if (!found.has(key) && !missing.has(key)) missing.set(key, name)
  }
  return [...missing.values()]
}
