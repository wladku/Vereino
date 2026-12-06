// The reads of the day and after (open tournaments spec phase 4, M-OE4, M-OE5, M-OE6, P-OE1, REQ-OE12…REQ-OE15, BR-OE5,
// BR-OE9, BR-OE10; #1114): the start list of a club event the caller organises (the check-in page reads the same list),
// the standings of one of its team categories, and the public part of the sign-up block — the accepted teams of each
// team category by team and club name, the count of each individual category and the published standings. Member reads
// run in the trusted scope and apply BR-OE5 (anything else answers like an unknown record); the public part returns no
// person's name and no contact (`public-results.ts`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ActingRole } from '@vereino/core'
import { OpenEvent, OpenEventCategory, OpenEventStanding } from '../data/entities'
import { checkInOpen, checkInWindow, type CheckInWindow } from '../lib/check-in'
import { feeRecordable, type FeeState } from '../lib/fees'
import { standingsVersion } from '../lib/standings'
import type { CategoryKind } from '../lib/setup'
import { clubSettings, clubToday, type OpenEventsScope } from './directory'
import { organisedEvents } from './entry-views'
import { acceptedEntries } from './public-results'
import type { ReadContext } from './views'

const emOf = (container: AwilixContainer): EntityManager => container.resolve<EntityManager>('em').fork()

const fullName = (first: string | null | undefined, last: string | null | undefined): string =>
  [first, last].filter(Boolean).join(' ')

// --- M-OE5, M-OE4: the start list and the check-in ---

export type StartListEntry = {
  id: string
  number: number
  kind: CategoryKind
  teamName: string | null
  clubName: string | null
  playersCount: number | null
  childName: string | null
  birthYear: number | null
  childClubName: string | null
  /** The team's contact person or the child's guardian: the organiser's export only, never public. */
  contactName: string
  contactPhone: string
  feeAmount: number | null
  feeState: FeeState
  /** "Paid in cash" is offered (a due fee on a charge). */
  canRecordFee: boolean
  checkedInAt: string | null
  checkedInPlayers: number | null
  updatedAt: string
}

export type StartListCategory = {
  id: string
  name: string
  kind: CategoryKind
  birthYearFrom: number
  birthYearTo: number
  currency: string
  entries: StartListEntry[]
}

export type StartList = {
  clubEventId: string
  eventName: string
  startsAt: string | null
  endsAt: string | null
  timeZone: string
  actingRole: ActingRole
  /** The club days check-in runs on (the event's first day − 1 to its last day + 1) and whether today is one. */
  checkIn: { open: boolean; from: string | null; to: string | null }
  categories: StartListCategory[]
}

function checkInOf(window: CheckInWindow | null, today: string): StartList['checkIn'] {
  return { open: checkInOpen(window, today), from: window?.from ?? null, to: window?.to ?? null }
}

/** The start list of a club event the caller organises, decrypted; null otherwise (404 `open_event_not_found`). */
export async function startList(
  ctx: ReadContext,
  clubEventId: string,
  now: Date = new Date(),
): Promise<StartList | null> {
  const em = emOf(ctx.container)
  const organised = [...(await organisedEvents(ctx, em, clubEventId)).values()].at(0)
  if (!organised) return null
  const { fact, openEvent, actingRole } = organised
  const [categories, settings] = await Promise.all([
    em.find(
      OpenEventCategory,
      { ...ctx.scope, openEventId: openEvent.id, deletedAt: null },
      { orderBy: { sortOrder: 'asc', createdAt: 'asc', id: 'asc' } },
    ),
    clubSettings(ctx.container, ctx.scope),
  ])
  const entries = await acceptedEntries(
    em,
    ctx.scope,
    categories.map((category) => category.id),
    true,
  )
  const window = checkInWindow(openEvent.eventStartsAt ?? null, openEvent.eventEndsAt ?? null, settings.timeZone)
  return {
    clubEventId: fact.id,
    eventName: fact.name,
    startsAt: fact.startsAt,
    endsAt: fact.endsAt,
    timeZone: settings.timeZone,
    actingRole,
    checkIn: checkInOf(window, clubToday(settings, now)),
    categories: categories.map((category) => ({
      id: category.id,
      name: category.name,
      kind: category.kind,
      birthYearFrom: category.birthYearFrom,
      birthYearTo: category.birthYearTo,
      currency: category.currency,
      entries: entries
        .filter((row) => row.categoryId === category.id)
        .map((row, index): StartListEntry => ({
          id: row.id,
          number: index + 1,
          kind: row.kind,
          teamName: row.teamName ?? null,
          clubName: row.clubName ?? null,
          playersCount: row.playersCount ?? null,
          childName: row.kind === 'individual' ? fullName(row.childFirstName, row.childLastName) || null : null,
          birthYear: row.birthYear ?? null,
          childClubName: row.childClubName ?? null,
          contactName: fullName(row.contactFirstName, row.contactLastName),
          contactPhone: row.contactPhone,
          feeAmount: row.feeAmount ?? null,
          feeState: row.feeState,
          canRecordFee: feeRecordable({ feeState: row.feeState, chargeId: row.chargeId ?? null }),
          checkedInAt: row.checkedInAt?.toISOString() ?? null,
          checkedInPlayers: row.checkedInPlayers ?? null,
          updatedAt: row.updatedAt.toISOString(),
        })),
    })),
  }
}

// --- M-OE6: the standings of a team category ---

export type StandingsTeam = { entryId: string; teamName: string; clubName: string | null; place: number | null }

export type CategoryStandings = {
  clubEventId: string
  eventName: string
  category: { id: string; name: string; kind: CategoryKind }
  published: boolean
  publishedAt: string | null
  /** The version to send back (null while the category has no standings). */
  updatedAt: string | null
  /** The accepted teams in the order of acceptance, each with its place (null: not placed). */
  teams: StandingsTeam[]
}

export type OrganisedCategory = {
  category: OpenEventCategory
  openEvent: OpenEvent
  clubEventId: string
  eventName: string
  actingRole: ActingRole
}

/** A live category of an open event the caller organises (BR-OE5), or null. */
export async function organisedCategory(
  ctx: ReadContext,
  em: EntityManager,
  categoryId: string,
): Promise<OrganisedCategory | null> {
  const category = await em.findOne(OpenEventCategory, { id: categoryId, ...ctx.scope, deletedAt: null })
  if (!category) return null
  const openEvent = await em.findOne(OpenEvent, { id: category.openEventId, ...ctx.scope, deletedAt: null })
  if (!openEvent) return null
  const organised = (await organisedEvents(ctx, em, openEvent.clubEventId)).get(openEvent.id)
  if (!organised) return null
  return {
    category,
    openEvent,
    clubEventId: organised.fact.id,
    eventName: organised.fact.name,
    actingRole: organised.actingRole,
  }
}

/** The live standings rows of a category. */
export function standingRowsOf(em: EntityManager, scope: OpenEventsScope, categoryId: string) {
  return em.find(OpenEventStanding, { ...scope, categoryId, deletedAt: null })
}

/** The standings of a category of an event the caller organises; null otherwise (404 `open_event_not_found`). */
export async function categoryStandings(ctx: ReadContext, categoryId: string): Promise<CategoryStandings | null> {
  const em = emOf(ctx.container)
  const found = await organisedCategory(ctx, em, categoryId)
  if (!found) return null
  const [rows, teams] = await Promise.all([
    standingRowsOf(em, ctx.scope, categoryId),
    acceptedEntries(em, ctx.scope, [categoryId], false),
  ])
  const placeOf = new Map(rows.map((row) => [row.entryId, row.place]))
  const publishedAt = rows.find((row) => row.publishedAt)?.publishedAt ?? null
  return {
    clubEventId: found.clubEventId,
    eventName: found.eventName,
    category: { id: found.category.id, name: found.category.name, kind: found.category.kind },
    published: publishedAt !== null,
    publishedAt: publishedAt?.toISOString() ?? null,
    updatedAt: standingsVersion(rows),
    teams:
      found.category.kind === 'team'
        ? teams.map((row) => ({
            entryId: row.id,
            teamName: row.teamName ?? '—',
            clubName: row.clubName ?? null,
            place: placeOf.get(row.id) ?? null,
          }))
        : [],
  }
}
