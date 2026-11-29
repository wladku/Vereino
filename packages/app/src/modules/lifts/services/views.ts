// The read views of `lifts` (parent lifts spec REQ-LF06, REQ-LF08, REQ-LF09, REQ-LF12; #922): the session's lifts as
// one circle member sees them (M-P1) and the caller's own lifts and decisions across sessions (M-P3, M-P4). Before
// agreement a child shows as "Anna K."; a phone shows only to the two sides of an agreed lift (`phonesOf`), and the
// caller's first sight of it per lift is written to the action log by the route (`revealed`). A teenager sees their own
// agreed lift (driver, place, time) without a phone. An eligible person without the consent sees no lifts data.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { LiftNoticeAck, LiftOffer, LiftPassenger, LiftRequest } from '../data/entities'
import type { CallerView } from '../lib/circle'
import { LIFTS_NOTICE_VERSION } from '../lib/notice'
import { displayName, freeSeats, sessionOpen, shortName, type Direction } from '../lib/rules'
import { findPersons, personDirectory, sessionFacts, type LiftsScope, type OccurrenceFact } from './directory'
import { callerOn, loadSession, type SessionContext } from './session'

export type OfferView = {
  id: string
  direction: Direction
  driverName: string
  driverKind: string
  seats: number
  freeSeats: number
  pickupPlace: string
  pickupTime: string
  note: string | null
  mine: boolean
  updatedAt: string
}

export type RequestView = {
  id: string
  direction: Direction
  requesterName: string
  passengers: string[]
  pickupPlace: string
  message: string | null
  status: string
  audience: string
  /** The caller is the requester or a guardian of a passenger. */
  mine: boolean
  targetOfferId: string | null
  proposedOfferId: string | null
  updatedAt: string
}

export type DecisionView = {
  requestId: string
  kind: 'answer_request' | 'answer_proposal' | 'choose_driver' | 'confirm_change'
  direction: Direction
  occurrenceId: string
  updatedAt: string
}

export type LiftView = {
  requestId: string
  occurrenceId: string
  direction: Direction
  role: 'driver' | 'family' | 'passenger'
  driverName: string
  passengers: string[]
  pickupPlace: string
  pickupTime: string
  counterpartName: string | null
  counterpartPhone: string | null
  needsConfirmation: boolean
  myConfirmationNeeded: boolean
  status: string
  updatedAt: string
}

export type OccurrenceLiftsView = {
  session: { id: string; startAt: string; closed: boolean; cancelled: boolean; place: string | null }
  role: { staff: boolean; minor: boolean }
  consent: { granted: boolean }
  noticeAcknowledged: boolean
  noticeVersion: string
  directions: Record<Direction, { freeSeats: number }>
  offers: OfferView[]
  openRequests: RequestView[]
  decisions: DecisionView[]
  myLifts: LiftView[]
  /** The caller's wards on the roster (and the adult themselves), with the directions they already ride or ask in. */
  myWardsOnRoster: Array<{ personId: string; name: string; busy: Direction[] }>
  /** Request ids whose counterpart phone the caller sees now (the route logs the first sight). */
  revealed: string[]
}

type Rows = { offers: LiftOffer[]; requests: LiftRequest[]; passengers: Map<string, string[]> }

async function rowsOf(em: EntityManager, scope: LiftsScope, occurrenceIds: readonly string[]): Promise<Rows> {
  if (occurrenceIds.length === 0) return { offers: [], requests: [], passengers: new Map() }
  const offers = await em.find(
    LiftOffer,
    { ...scope, occurrenceId: { $in: [...occurrenceIds] }, deletedAt: null },
    { orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  const requests = await em.find(
    LiftRequest,
    { ...scope, occurrenceId: { $in: [...occurrenceIds] }, deletedAt: null },
    { orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  const passengerRows =
    requests.length > 0
      ? await em.find(
          LiftPassenger,
          { ...scope, requestId: { $in: requests.map((row) => row.id) }, deletedAt: null },
          { orderBy: { createdAt: 'asc', id: 'asc' } },
        )
      : []
  const passengers = new Map<string, string[]>()
  for (const row of passengerRows) {
    passengers.set(row.requestId, [...(passengers.get(row.requestId) ?? []), row.passengerPersonId])
  }
  return { offers, requests, passengers }
}

/** Decrypts the free text of the rows (pickup place, note, message) with the club's key. */
async function decrypted(em: EntityManager, scope: LiftsScope, rows: Rows): Promise<Rows> {
  const offers =
    rows.offers.length > 0
      ? await findWithDecryption(em, LiftOffer, { ...scope, id: { $in: rows.offers.map((row) => row.id) } }, {}, scope)
      : []
  const requests =
    rows.requests.length > 0
      ? await findWithDecryption(
          em,
          LiftRequest,
          { ...scope, id: { $in: rows.requests.map((row) => row.id) } },
          {},
          scope,
        )
      : []
  const byOffer = new Map(offers.map((row) => [row.id, row]))
  const byRequest = new Map(requests.map((row) => [row.id, row]))
  return {
    offers: rows.offers.map((row) => byOffer.get(row.id) ?? row),
    requests: rows.requests.map((row) => byRequest.get(row.id) ?? row),
    passengers: rows.passengers,
  }
}

type Names = {
  full: (id: string) => string
  short: (id: string) => string
  /**
   * The short names of a request's passengers, sorted: the rows of one request share `createdAt`, so their stored
   * order is the random id order and would change between reads.
   */
  passengers: (ids: readonly string[]) => string[]
}

async function namesOf(
  container: AwilixContainer,
  scope: LiftsScope,
  ids: Iterable<string>,
  em: EntityManager,
): Promise<Names> {
  const persons = await findPersons(container, scope, [...new Set(ids)], em)
  const short = (id: string): string => {
    const person = persons.get(id)
    return person ? shortName(person.firstName, person.lastName) : '—'
  }
  return {
    full: (id) => {
      const person = persons.get(id)
      return person ? displayName(person.firstName, person.lastName) : '—'
    },
    short,
    passengers: (ids) => ids.map(short).sort((a, b) => a.localeCompare(b)),
  }
}

const ACTIVE = new Set(['open', 'proposed', 'agreed'])

type Perspective = {
  personId: string
  /** The persons the caller decides for on a request: themselves and their wards. */
  family: Set<string>
}

/** The caller's side of a request: requester, or a guardian (or the adult) of a passenger. */
function onFamilySide(request: LiftRequest, passengers: readonly string[], me: Perspective): boolean {
  return request.requesterPersonId === me.personId || passengers.some((id) => me.family.has(id))
}

function liftViews(
  rows: Rows,
  me: Perspective,
  names: Names,
  phones: Map<string, string>,
  passengerOnly: boolean,
): LiftView[] {
  const offers = new Map(rows.offers.map((row) => [row.id, row]))
  const views: LiftView[] = []
  for (const request of rows.requests) {
    if (request.status !== 'agreed' || !request.offerId) continue
    const offer = offers.get(request.offerId)
    if (!offer) continue
    const passengers = rows.passengers.get(request.id) ?? []
    const driver = offer.driverPersonId === me.personId
    const family = !passengerOnly && onFamilySide(request, passengers, me)
    const passenger = passengers.includes(me.personId)
    if (!driver && !family && !passenger) continue
    const role: LiftView['role'] = driver ? 'driver' : family ? 'family' : 'passenger'
    const counterpart = role === 'driver' ? request.requesterPersonId : role === 'family' ? offer.driverPersonId : null
    const myConfirmationNeeded =
      request.needsConfirmation &&
      ((role === 'driver' && !request.driverConfirmedAt) || (role === 'family' && !request.guardianConfirmedAt))
    views.push({
      requestId: request.id,
      occurrenceId: request.occurrenceId,
      direction: request.direction,
      role,
      driverName: names.full(offer.driverPersonId),
      passengers: names.passengers(passengers),
      pickupPlace: offer.pickupPlace,
      pickupTime: offer.pickupTime,
      counterpartName: counterpart ? names.full(counterpart) : null,
      counterpartPhone: counterpart && role !== 'passenger' ? (phones.get(counterpart) ?? null) : null,
      needsConfirmation: request.needsConfirmation,
      myConfirmationNeeded,
      status: request.status,
      updatedAt: request.updatedAt.toISOString(),
    })
  }
  return views
}

function decisionViews(rows: Rows, me: Perspective): DecisionView[] {
  const myOffers = new Set(rows.offers.filter((row) => row.driverPersonId === me.personId).map((row) => row.id))
  const decisions: DecisionView[] = []
  for (const request of rows.requests) {
    const passengers = rows.passengers.get(request.id) ?? []
    const mine = onFamilySide(request, passengers, me)
    const base = { requestId: request.id, direction: request.direction, occurrenceId: request.occurrenceId }
    const updatedAt = request.updatedAt.toISOString()
    if (
      request.status === 'open' &&
      request.audience === 'offer' &&
      request.targetOfferId &&
      myOffers.has(request.targetOfferId)
    ) {
      decisions.push({ ...base, kind: 'answer_request', updatedAt })
    } else if (request.status === 'proposed' && mine) {
      decisions.push({ ...base, kind: 'answer_proposal', updatedAt })
    } else if (request.status === 'open' && request.audience === 'returned' && mine) {
      decisions.push({ ...base, kind: 'choose_driver', updatedAt })
    } else if (request.status === 'agreed' && request.needsConfirmation) {
      const driver = request.offerId ? myOffers.has(request.offerId) : false
      if ((driver && !request.driverConfirmedAt) || (mine && !request.guardianConfirmedAt)) {
        decisions.push({ ...base, kind: 'confirm_change', updatedAt })
      }
    }
  }
  return decisions
}

async function noticeAcknowledged(em: EntityManager, scope: LiftsScope, personId: string): Promise<boolean> {
  const ack = await em.findOne(
    LiftNoticeAck,
    { ...scope, personId, noticeVersion: LIFTS_NOTICE_VERSION, deletedAt: null },
    { fields: ['id'] },
  )
  return Boolean(ack)
}

function emptyView(context: SessionContext, view: CallerView, now: Date, acknowledged: boolean): OccurrenceLiftsView {
  return {
    session: {
      id: context.session.id,
      startAt: context.session.startAt,
      closed: !sessionOpen(context.session, now),
      cancelled: context.session.status === 'cancelled',
      place: context.session.placeLabel,
    },
    role: { staff: view.staff, minor: view.minorParticipant && !view.eligible },
    consent: { granted: view.member },
    noticeAcknowledged: acknowledged,
    noticeVersion: LIFTS_NOTICE_VERSION,
    directions: { to: { freeSeats: 0 }, from: { freeSeats: 0 } },
    offers: [],
    openRequests: [],
    decisions: [],
    myLifts: [],
    myWardsOnRoster: [],
    revealed: [],
  }
}

/** M-P1: the session's lifts as the caller sees them. */
export async function occurrenceLiftsView(
  container: AwilixContainer,
  em: EntityManager,
  scope: LiftsScope,
  context: SessionContext,
  view: CallerView,
  now: Date = new Date(),
): Promise<OccurrenceLiftsView> {
  const acknowledged = await noticeAcknowledged(em, scope, view.personId)
  const result = emptyView(context, view, now, acknowledged)
  const teen = view.minorParticipant && !view.eligible
  if (!view.member && !teen) return result
  const rows = await decrypted(em, scope, await rowsOf(em, scope, [context.session.id]))
  const me: Perspective = {
    personId: view.personId,
    family: new Set([...view.wards, ...(view.adultParticipant ? [view.personId] : [])]),
  }
  const people = [
    ...rows.offers.map((row) => row.driverPersonId),
    ...rows.requests.map((row) => row.requesterPersonId),
    ...[...rows.passengers.values()].flat(),
    ...me.family,
  ]
  const names = await namesOf(container, scope, people, em)
  if (teen) {
    result.myLifts = liftViews(rows, me, names, new Map(), true)
    return result
  }
  const counterparts = liftViews(rows, me, names, new Map(), false).flatMap((lift) => {
    const request = rows.requests.find((row) => row.id === lift.requestId) as LiftRequest
    const offer = rows.offers.find((row) => row.id === request.offerId) as LiftOffer
    return [lift.role === 'driver' ? request.requesterPersonId : offer.driverPersonId]
  })
  const phones = await personDirectory(container).phonesOf(scope, counterparts, em)
  result.myLifts = liftViews(rows, me, names, phones, false)
  result.revealed = result.myLifts.filter((lift) => lift.counterpartPhone).map((lift) => lift.requestId)
  const open = rows.offers.filter((row) => row.status === 'open')
  result.offers = open.map((row) => ({
    id: row.id,
    direction: row.direction,
    driverName: names.full(row.driverPersonId),
    driverKind: row.driverKind,
    seats: row.seats,
    freeSeats: freeSeats(row.seats, row.seatsTaken),
    pickupPlace: row.pickupPlace,
    pickupTime: row.pickupTime,
    note: row.note ?? null,
    mine: row.driverPersonId === view.personId,
    updatedAt: row.updatedAt.toISOString(),
  }))
  for (const direction of ['to', 'from'] as const) {
    result.directions[direction].freeSeats = open
      .filter((row) => row.direction === direction)
      .reduce((sum, row) => sum + freeSeats(row.seats, row.seatsTaken), 0)
  }
  const myOffers = new Set(open.filter((row) => row.driverPersonId === view.personId).map((row) => row.id))
  result.openRequests = rows.requests
    .filter((row) => row.status === 'open' || row.status === 'proposed')
    .filter((row) => {
      const mine = onFamilySide(row, rows.passengers.get(row.id) ?? [], me)
      if (mine) return true
      if (row.status === 'open' && row.audience === 'circle') return true
      if (row.status === 'open' && row.audience === 'offer')
        return row.targetOfferId ? myOffers.has(row.targetOfferId) : false
      return row.status === 'proposed' && row.proposedOfferId ? myOffers.has(row.proposedOfferId) : false
    })
    .map((row) => ({
      id: row.id,
      direction: row.direction,
      requesterName: names.full(row.requesterPersonId),
      passengers: names.passengers(rows.passengers.get(row.id) ?? []),
      pickupPlace: row.pickupPlace,
      message: row.message ?? null,
      status: row.status,
      audience: row.audience,
      mine: onFamilySide(row, rows.passengers.get(row.id) ?? [], me),
      targetOfferId: row.targetOfferId ?? null,
      proposedOfferId: row.proposedOfferId ?? null,
      updatedAt: row.updatedAt.toISOString(),
    }))
  result.decisions = decisionViews(rows, me)
  // Children already in an active request or lift in a direction are not offered again by the request sheet.
  const busy = new Set(
    rows.requests
      .filter((row) => ACTIVE.has(row.status))
      .flatMap((row) => (rows.passengers.get(row.id) ?? []).map((id) => `${row.direction}:${id}`)),
  )
  result.myWardsOnRoster = [...me.family].map((personId) => ({
    personId,
    name: names.full(personId),
    busy: (['to', 'from'] as const).filter((direction) => busy.has(`${direction}:${personId}`)),
  }))
  return result
}

export type MyLiftItem = LiftView & {
  session: { id: string; activityName: string | null; startAt: string; place: string | null }
}

export type MyLiftsView = {
  items: MyLiftItem[]
  decisionsWaiting: number
  decisions: DecisionView[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  revealed: string[]
}

/**
 * M-P3, M-P4: the caller's agreed lifts of sessions that have not ended, soonest first, and the decisions waiting for
 * them. A teenager sees the lifts they ride in, without phones. `summary` keeps only the next lift.
 */
export async function myLiftsView(
  container: AwilixContainer,
  em: EntityManager,
  scope: LiftsScope,
  personId: string,
  wards: readonly string[],
  timeZone: string,
  options: { summary: boolean; page: number; pageSize: number },
  now: Date = new Date(),
): Promise<MyLiftsView> {
  const family = new Set([personId, ...wards])
  const familyRequestIds = (
    await em.find(
      LiftPassenger,
      { ...scope, passengerPersonId: { $in: [...family] }, active: true, deletedAt: null },
      { fields: ['requestId'] },
    )
  ).map((row) => row.requestId)
  const own = await em.find(
    LiftRequest,
    {
      ...scope,
      deletedAt: null,
      status: { $in: ['open', 'proposed', 'agreed'] },
      sessionEndAt: { $gt: now },
      $or: [
        { requesterPersonId: personId },
        ...(familyRequestIds.length > 0 ? [{ id: { $in: familyRequestIds } }] : []),
      ],
    },
    { fields: ['occurrenceId'] },
  )
  const offers = await em.find(
    LiftOffer,
    { ...scope, deletedAt: null, driverPersonId: personId, status: 'open', sessionEndAt: { $gt: now } },
    { fields: ['occurrenceId'] },
  )
  const occurrenceIds = [...new Set([...own.map((row) => row.occurrenceId), ...offers.map((row) => row.occurrenceId)])]
  const empty: MyLiftsView = {
    items: [],
    decisionsWaiting: 0,
    decisions: [],
    total: 0,
    page: options.page,
    pageSize: options.pageSize,
    totalPages: 0,
    revealed: [],
  }
  if (occurrenceIds.length === 0) return empty
  const sessions = await sessionFacts(container, scope, occurrenceIds, em)
  const rows = await decrypted(em, scope, await rowsOf(em, scope, [...sessions.keys()]))
  const items: MyLiftItem[] = []
  const decisions: DecisionView[] = []
  const revealed: string[] = []
  const names = await namesOf(
    container,
    scope,
    [
      ...rows.offers.map((row) => row.driverPersonId),
      ...rows.requests.map((row) => row.requesterPersonId),
      ...[...rows.passengers.values()].flat(),
    ],
    em,
  )
  for (const session of [...sessions.values()].sort((a, b) => a.startAt.localeCompare(b.startAt))) {
    const sessionRows: Rows = {
      offers: rows.offers.filter((row) => row.occurrenceId === session.id),
      requests: rows.requests.filter((row) => row.occurrenceId === session.id),
      passengers: rows.passengers,
    }
    const context = await loadSession(container, scope, session.id, timeZone, em, now)
    if (!context) continue
    const view = context.circle
    const teen = view.minorParticipants.has(personId) && !view.eligible.has(personId)
    if (!teen && !view.members.has(personId)) continue
    const me: Perspective = {
      personId,
      family: new Set([
        ...(view.wardsOf.get(personId) ?? []),
        ...(view.adultParticipants.has(personId) ? [personId] : []),
      ]),
    }
    let lifts = liftViews(sessionRows, me, names, new Map(), teen)
    if (!teen) {
      const counterparts = lifts.flatMap((lift) => {
        const request = sessionRows.requests.find((row) => row.id === lift.requestId) as LiftRequest
        const offer = sessionRows.offers.find((row) => row.id === request.offerId) as LiftOffer
        return [lift.role === 'driver' ? request.requesterPersonId : offer.driverPersonId]
      })
      const phones = await personDirectory(container).phonesOf(scope, counterparts, em)
      lifts = liftViews(sessionRows, me, names, phones, false)
      revealed.push(...lifts.filter((lift) => lift.counterpartPhone).map((lift) => lift.requestId))
      decisions.push(...decisionViews(sessionRows, me))
    }
    for (const lift of lifts) items.push({ ...lift, session: sessionSummary(session) })
  }
  const total = items.length
  const shown = options.summary
    ? items.slice(0, 1)
    : items.slice((options.page - 1) * options.pageSize, options.page * options.pageSize)
  return {
    items: shown,
    decisionsWaiting: decisions.length,
    decisions,
    total,
    page: options.page,
    pageSize: options.pageSize,
    totalPages: Math.ceil(total / options.pageSize),
    revealed: revealed.filter((id) => shown.some((item) => item.requestId === id)),
  }
}

function sessionSummary(session: OccurrenceFact) {
  return { id: session.id, activityName: session.activityName, startAt: session.startAt, place: session.placeLabel }
}

/** The route's read of M-P1: the session, the caller on it (404 when not eligible) and the view. */
export async function readOccurrenceLifts(
  container: AwilixContainer,
  scope: LiftsScope,
  occurrenceId: string,
  timeZone: string,
  personId: string | null,
): Promise<OccurrenceLiftsView> {
  const em = container.resolve<EntityManager>('em').fork()
  const context = await loadSession(container, scope, occurrenceId, timeZone, em)
  const view = await callerOn(context, personId)
  return occurrenceLiftsView(container, em, scope, context as SessionContext, view)
}

/** The route's read of M-P3 / M-P4. */
export function readMyLifts(
  container: AwilixContainer,
  scope: LiftsScope,
  personId: string,
  wards: readonly string[],
  timeZone: string,
  options: { summary: boolean; page: number; pageSize: number },
): Promise<MyLiftsView> {
  const em = container.resolve<EntityManager>('em').fork()
  return myLiftsView(container, em, scope, personId, wards, timeZone, options)
}

export type LiftsImpact = { openOffers: number; openRequests: number; agreedFutureLifts: number; families: number }

/** B-P1: what switching lifts off would close (counts only). */
export async function liftsImpact(
  container: AwilixContainer,
  scope: LiftsScope,
  now: Date = new Date(),
): Promise<LiftsImpact> {
  const em = container.resolve<EntityManager>('em').fork()
  const future = { ...scope, deletedAt: null, sessionEndAt: { $gt: now } }
  const openOffers = await em.count(LiftOffer, { ...future, status: 'open' })
  const openRequests = await em.count(LiftRequest, { ...future, status: { $in: ['open', 'proposed'] } })
  const agreed = await em.find(
    LiftRequest,
    { ...future, status: 'agreed' },
    { fields: ['requesterPersonId', 'offerId'] },
  )
  const offerIds = [...new Set(agreed.flatMap((row) => (row.offerId ? [row.offerId] : [])))]
  const drivers =
    offerIds.length > 0
      ? await em.find(LiftOffer, { ...scope, id: { $in: offerIds } }, { fields: ['driverPersonId'] })
      : []
  const families = new Set([...agreed.map((row) => row.requesterPersonId), ...drivers.map((row) => row.driverPersonId)])
  return { openOffers, openRequests, agreedFutureLifts: agreed.length, families: families.size }
}
