// The inspection pack of a group and a month (season plan and inspection pack spec, phase 1: *Inspection pack of a
// group and month*, *Printable pack*, *Pack scope*; #2026): every session of the group in the calendar month (club time
// zone) with its outline or none, the cancelled ones apart, and the three counts. Read-only, live data: nothing is
// cached or stored. Sessions come from `activities.occurrenceFacts`, groups from `groups.directory`; the outlines are
// this module's own rows, read by session id (the session copies) and by activity id (the series outlines). The pack
// lists every outline of the group's sessions, drafts included, to whoever reaches the group (design choice 6). It
// shows no created or edited times (gate answer Q6): neither the rows nor the print sheets carry them.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { Scope } from '@vereino/core'
import { trainingErrors } from '../api/errors'
import { Outline } from '../data/entities'
import { monthOf, monthRange, sessionCoverage, type CalendarMonth, type CoverageCounts } from '../lib/coverage'
import { inspectionGroupFilter, reachesGroup } from '../lib/inspection'
import {
  clubName,
  clubToday,
  findPersons,
  groupSessionsBetween,
  listGroups,
  type OccurrenceFact,
  type TrainingScope,
} from './directory'
import { readReviewStatus, type OutlineReviewStatus } from '../lib/review'
import { outlineViews, type OutlineSessionView, type OutlineView } from './outline-view'

export type InspectionGroup = { id: string; name: string }

export type InspectionSession = {
  id: string
  activityId: string
  activityName: string | null
  type: string
  status: string
  occurrenceDate: string
  startAt: string
  endAt: string
  placeLabel: string | null
  coachName: string | null
}

export type InspectionRow = {
  session: InspectionSession
  /** The outline with its review status (the pack card's badge, phase 3; #2028). */
  outline: { id: string; topic: string; source: 'session' | 'series'; reviewStatus: OutlineReviewStatus } | null
}

/** One outline as the print page renders it, for one session: no times, no library or lock state. */
export type InspectionSheet = Omit<
  OutlineView,
  'createdAt' | 'updatedAt' | 'publication' | 'origin' | 'locked' | 'session' | 'review'
> & { session: OutlineSessionView; source: 'session' | 'series' }

export type InspectionPack = {
  /** The groups the caller reaches, by name (the group picker). */
  groups: InspectionGroup[]
  /** The pack's group, or null when the caller reaches no group. */
  group: InspectionGroup | null
  month: CalendarMonth
  clubName: string | null
  counts: CoverageCounts
  rows: InspectionRow[]
  cancelled: InspectionSession[]
  /** With `sheets: true` (the print page): the outline of every covered session, in session order. */
  sheets?: InspectionSheet[]
}

const fullName = (person: { firstName: string; lastName: string } | undefined): string | null =>
  person ? `${person.firstName} ${person.lastName}`.trim() : null

function sessionOf(fact: OccurrenceFact, coachName: string | null): InspectionSession {
  return {
    id: fact.id,
    activityId: fact.activityId,
    activityName: fact.activityName,
    type: fact.type,
    status: fact.status,
    occurrenceDate: fact.occurrenceDate,
    startAt: fact.startAt,
    endAt: fact.endAt,
    placeLabel: fact.placeLabel,
    coachName,
  }
}

/**
 * The pack for the caller (`grants`) in their club (`scope`): `groupId` (else the first group they reach) and `month`
 * (else the club's current month). Throws 404 `group_not_in_scope` for a group they do not reach, an unknown one or one
 * of another club.
 */
export async function readInspectionPack(
  container: AwilixContainer,
  scope: TrainingScope,
  grants: Scope,
  query: { groupId?: string; month?: CalendarMonth; sheets?: boolean },
  now: Date = new Date(),
): Promise<InspectionPack> {
  const em = container.resolve<EntityManager>('em').fork()
  const filter = inspectionGroupFilter(grants)
  const reachable = filter === undefined ? [] : await listGroups(container, scope, filter, em)
  const groups = reachable.filter((group) => reachesGroup(grants, group, scope))
  const month = query.month ?? monthOf(await clubToday(container, scope, now))
  const empty = { sessions: 0, covered: 0, missing: 0, cancelled: 0 }
  const picked = query.groupId ? groups.find((group) => group.id === query.groupId) : groups[0]
  if (query.groupId && !picked) await trainingErrors.throw('group_not_in_scope')
  const list = groups.map((group) => ({ id: group.id, name: group.name }))
  if (!picked) {
    return { groups: list, group: null, month, clubName: null, counts: empty, rows: [], cancelled: [] }
  }

  const facts = await groupSessionsBetween(container, scope, picked.id, monthRange(month), em)
  const sessionIds = facts.map((fact) => fact.id)
  const activityIds = [...new Set(facts.map((fact) => fact.activityId))]
  const [copies, series, persons, club] = await Promise.all([
    sessionIds.length > 0
      ? em.find(Outline, { ...scope, occurrenceId: { $in: sessionIds }, deletedAt: null }, { orderBy: { id: 'asc' } })
      : Promise.resolve([] as Outline[]),
    activityIds.length > 0
      ? em.find(
          Outline,
          { ...scope, activityId: { $in: activityIds }, occurrenceId: null, deletedAt: null },
          { orderBy: { id: 'asc' } },
        )
      : Promise.resolve([] as Outline[]),
    findPersons(
      container,
      scope,
      [...new Set(facts.flatMap((fact) => (fact.coachPersonId ? [fact.coachPersonId] : [])))],
      em,
    ),
    clubName(container, scope, em),
  ])
  const bySession = new Map(copies.flatMap((row) => (row.occurrenceId ? [[row.occurrenceId, row] as const] : [])))
  const bySeries = new Map(series.flatMap((row) => (row.activityId ? [[row.activityId, row] as const] : [])))
  const coverage = sessionCoverage(
    facts.map((fact) => sessionOf(fact, fact.coachPersonId ? fullName(persons.get(fact.coachPersonId)) : null)),
    bySession,
    bySeries,
  )
  const statusOf = new Map([...copies, ...series].map((row) => [row.id, readReviewStatus(row.reviewStatus)]))
  const rows: InspectionRow[] = coverage.rows.map((row) => ({
    session: row.session,
    outline: row.outline
      ? {
          id: row.outline.id,
          topic: row.outline.topic,
          source: row.outline.source,
          reviewStatus: statusOf.get(row.outline.id) ?? 'draft',
        }
      : null,
  }))
  const pack: InspectionPack = {
    groups: list,
    group: { id: picked.id, name: picked.name },
    month,
    clubName: club,
    counts: coverage.counts,
    rows,
    cancelled: coverage.cancelled,
  }
  if (query.sheets) pack.sheets = await sheetsOf(container, scope, rows, [...copies, ...series], em, now)
  return pack
}

/** The print sheets: each covered row's outline view, its session the row's own (a series outline has none). */
async function sheetsOf(
  container: AwilixContainer,
  scope: TrainingScope,
  rows: readonly InspectionRow[],
  outlines: readonly Outline[],
  em: EntityManager,
  now: Date,
): Promise<InspectionSheet[]> {
  const used = new Set(rows.flatMap((row) => (row.outline ? [row.outline.id] : [])))
  const views = await outlineViews(
    container,
    scope,
    outlines.filter((row) => used.has(row.id)),
    now,
    em,
  )
  const byId = new Map(views.map((view) => [view.id, view]))
  return rows.flatMap((row) => {
    const view = row.outline ? byId.get(row.outline.id) : undefined
    if (!view || !row.outline) return []
    const sheet: InspectionSheet = {
      id: view.id,
      authorPersonId: view.authorPersonId,
      authorName: view.authorName,
      sectionId: view.sectionId,
      groupId: view.groupId,
      groupName: view.groupName,
      activityId: view.activityId,
      occurrenceId: view.occurrenceId,
      sourceOutlineId: view.sourceOutlineId,
      language: view.language,
      topic: view.topic,
      goal: view.goal,
      specificGoals: view.specificGoals,
      ageCategory: view.ageCategory,
      durationMinutes: view.durationMinutes,
      playersCount: view.playersCount,
      equipment: view.equipment,
      parts: view.parts,
      files: view.files,
      minutes: view.minutes,
      fileName: view.fileName,
      source: row.outline.source,
      session: row.session,
    }
    return [sheet]
  })
}
