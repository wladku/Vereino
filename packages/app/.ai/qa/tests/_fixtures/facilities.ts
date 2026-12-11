// Facilities fixtures (#121, facilities spec phase 5 step 2): zone rules, the bulk booking availability, closures,
// rental rates and the opening hours of a place (`club_core_places.opening_hours`, DD-41).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, type APIRequestContext } from '@playwright/test'
import { scheduleFor, type ScheduleSetup } from './activities'
import { APP_ROOT, OPTIMISTIC_LOCK_HEADER, calendarDate, call, mercato, type Club } from './club'
import { create, getOne, update } from './club-structure'

type List<T> = { items?: T[]; total?: number }

export type CodedError = {
  error?: string
  code?: string
  dayErrors?: Array<{ placeId: string; weekday: number; code: string }>
  fieldErrors?: Record<string, string>
}

export type ZoneRuleItem = {
  id: string
  placeId: string
  weekdays: number[]
  timeFrom: string
  timeTo: string
  zone: string
  priority: number
  source: string
  validFrom: string
  validTo: string | null
  updatedAt: string
}

export type ClosureItem = {
  id: string
  placeId: string
  startsAt: string
  endsAt: string
  reason: string
  note: string | null
  updatedAt: string
}

export type RentalRateItem = {
  id: string
  placeId: string
  renterCategory: string
  pricePer90: number
  seasonFrom: string | null
  seasonTo: string | null
  includesLighting: boolean
  validFrom: string
  validTo: string | null
  updatedAt: string
}

export type BulkResult = CodedError & {
  created?: number
  removed?: number
  warnings?: { clubOccurrencesInWindows: number; pendingRequestsOutside: number }
}

/** The Orlik rules (§2): Mon–Fri 8:00–22:00, Sat–Sun 9:00–20:30, all year. */
export const ORLIK_HOURS = {
  seasons: [
    {
      from: '01-01',
      to: '12-31',
      windows: [
        ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, from: '08:00', to: '22:00' })),
        ...[6, 7].map((weekday) => ({ weekday, from: '09:00', to: '20:30' })),
      ],
    },
  ],
}

/** Sets a place's own opening hours through the place form's API (200 expected). */
export async function setOpeningHours(
  request: APIRequestContext,
  token: string,
  placeId: string,
  hours: unknown,
): Promise<void> {
  const place = await getOne(request, token, 'places', placeId)
  const result = await update(request, token, 'places', { id: placeId, openingHours: hours }, place?.updatedAt)
  expect(result.status, `PUT /api/club_core/places ${JSON.stringify(result.body)}`).toBe(200)
}

export async function postZoneRule(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<CodedError & { id?: string }>(request, 'POST', '/api/facilities/zone-rules', token, { data })
}

export async function listZoneRules(request: APIRequestContext, token: string, query = ''): Promise<ZoneRuleItem[]> {
  const result = await call<List<ZoneRuleItem>>(
    request,
    'GET',
    `/api/facilities/zone-rules?pageSize=200${query}`,
    token,
  )
  expect(result.status, `GET /api/facilities/zone-rules ${JSON.stringify(result.body)}`).toBe(200)
  return result.body?.items ?? []
}

export async function bulkAvailability(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<BulkResult>(request, 'POST', '/api/facilities/zone-rules/bulk', token, { data })
}

export async function postClosure(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<CodedError & { id?: string; flagged?: { sessions: number; rentals: number; bookings: number } }>(
    request,
    'POST',
    '/api/facilities/closures',
    token,
    { data },
  )
}

export async function putClosure(
  request: APIRequestContext,
  token: string,
  data: Record<string, unknown> & { id: string },
  lockToken: string | null | undefined,
) {
  return call<CodedError & { updatedAt?: string; flagged?: { sessions: number; rentals: number; bookings: number } }>(
    request,
    'PUT',
    '/api/facilities/closures',
    token,
    { data, headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {} },
  )
}

export async function listClosures(request: APIRequestContext, token: string, query = ''): Promise<ClosureItem[]> {
  const result = await call<List<ClosureItem>>(request, 'GET', `/api/facilities/closures?pageSize=200${query}`, token)
  expect(result.status, `GET /api/facilities/closures ${JSON.stringify(result.body)}`).toBe(200)
  return result.body?.items ?? []
}

export async function postRate(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<CodedError & { id?: string }>(request, 'POST', '/api/facilities/rental-rates', token, { data })
}

export async function listRates(request: APIRequestContext, token: string, query = ''): Promise<RentalRateItem[]> {
  const result = await call<List<RentalRateItem>>(
    request,
    'GET',
    `/api/facilities/rental-rates?pageSize=200${query}`,
    token,
  )
  expect(result.status, `GET /api/facilities/rental-rates ${JSON.stringify(result.body)}`).toBe(200)
  return result.body?.items ?? []
}

// --- Rentals (#122, facilities spec phase 5 step 3) ---

export type RentalItem = {
  id: string
  placeId: string
  renterType: string
  renterId: string | null
  renterDisplayName: string | null
  renterCategory: string
  contactName: string | null
  contactPhone: string | null
  requestedVia: string
  startsAt: string
  endsAt: string
  units: number
  amount: number
  chargeId: string | null
  status: string
  cancellationDeadline: string | null
  paymentDeadline: string | null
  regulationsAcceptedAt: string | null
  needsReschedule: boolean
  updatedAt: string
  // Since #279 (facilities parity spec phase 5).
  contactEmail?: string | null
  purpose?: string | null
  notes?: string | null
  regulationsAcceptedVia?: string | null
  emailVerifiedAt?: string | null
  decisionReason?: string | null
  payee?: { institutionId: string; name: string } | null
  chargeState?: string
  /** The season series of the rental (#1243). */
  seriesId?: string | null
  // Since #1244 (season rentals spec phase 2): null unless the caller is the club administrator.
  billingName?: string | null
  billingAddress?: string | null
  billingTaxId?: string | null
  needsInvoice?: boolean
}

export type RentalConflict = { kind: string; id: string; start: string; end: string }

export type RentalCreated = CodedError & {
  id?: string
  status?: string
  amount?: number
  endsAt?: string
  cancellationDeadline?: string | null
  paymentDeadline?: string | null
  chargeId?: string | null
  conflicts?: RentalConflict[]
}

export type RentalQuote = CodedError & {
  endsAt?: string
  amount?: number | null
  appliedCategory?: string | null
  cancellationDeadline?: string
  paymentDeadline?: string
  issues?: Array<{ code: string; conflicts?: RentalConflict[] }>
}

export type RentalAction = CodedError & {
  ok?: boolean
  status?: string
  updatedAt?: string
  startsAt?: string
  endsAt?: string
  conflicts?: RentalConflict[]
}

export async function postRental(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<RentalCreated>(request, 'POST', '/api/facilities/rentals', token, { data })
}

export async function quoteRental(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<RentalQuote>(request, 'POST', '/api/facilities/rentals/quote', token, { data })
}

export async function listRentals(request: APIRequestContext, token: string, query = ''): Promise<RentalItem[]> {
  const result = await call<List<RentalItem>>(request, 'GET', `/api/facilities/rentals?pageSize=200${query}`, token)
  expect(result.status, `GET /api/facilities/rentals ${JSON.stringify(result.body)}`).toBe(200)
  return result.body?.items ?? []
}

export async function getRental(request: APIRequestContext, token: string, id: string): Promise<RentalItem> {
  const rental = (await listRentals(request, token)).find((item) => item.id === id)
  if (!rental) throw new Error(`[internal] rental ${id} not listed`)
  return rental
}

/** `GET /api/facilities/rentals?id=` — one rental, or undefined outside the caller's scope (#279). */
export async function readRental(request: APIRequestContext, token: string, id: string) {
  const result = await call<List<RentalItem>>(request, 'GET', `/api/facilities/rentals?id=${id}`, token)
  expect(result.status, `GET /api/facilities/rentals?id= ${JSON.stringify(result.body)}`).toBe(200)
  return result.body?.items?.at(0)
}

/** `PUT /api/facilities/rentals` (`facilities.rentals.update`) with the given lock token, else the current one. */
export async function putRental(
  request: APIRequestContext,
  token: string,
  id: string,
  data: Record<string, unknown>,
  lockToken?: string,
) {
  const version = lockToken ?? (await getRental(request, token, id)).updatedAt
  return call<CodedError & { ok?: boolean; id?: string; updatedAt?: string }>(
    request,
    'PUT',
    '/api/facilities/rentals',
    token,
    { data: { id, ...data }, headers: { [OPTIMISTIC_LOCK_HEADER]: version } },
  )
}

/** `POST /api/facilities/rentals/{id}/{action}` with the rental's current lock token. */
export async function rentalAction(
  request: APIRequestContext,
  token: string,
  id: string,
  action: 'confirm' | 'cancel' | 'move' | 'no-show',
  data: Record<string, unknown> = {},
) {
  const current = await getRental(request, token, id)
  return call<RentalAction>(request, 'POST', `/api/facilities/rentals/${id}/${action}`, token, {
    data,
    headers: { [OPTIMISTIC_LOCK_HEADER]: current.updatedAt },
  })
}

/**
 * Confirms a `requested` rental the way the club administrator does (facilities parity spec DD-R09, #285): a rental
 * with an unpaid charge by recording the whole remaining amount on its charge (`POST
 * /api/payments/charges/{id}/payments`), which confirms the rental through the `payments.payment.recorded`
 * subscriber; a rental without one (or with a paid charge) by `POST …/confirm`. Returns the confirmed rental.
 */
export async function confirmRental(request: APIRequestContext, adminToken: string, id: string): Promise<RentalItem> {
  const rental = await getRental(request, adminToken, id)
  if (rental.chargeId && (rental.chargeState === 'open' || rental.chargeState === 'partially_paid')) {
    const charge = await call<{ remaining: number; updatedAt: string }>(
      request,
      'GET',
      `/api/payments/charges/${rental.chargeId}`,
      adminToken,
    )
    expect(charge.status, JSON.stringify(charge.body)).toBe(200)
    const paid = await call<CodedError>(
      request,
      'POST',
      `/api/payments/charges/${rental.chargeId}/payments`,
      adminToken,
      {
        data: { amount: charge.body?.remaining, method: 'transfer', paidOn: calendarDate() },
        headers: { [OPTIMISTIC_LOCK_HEADER]: String(charge.body?.updatedAt) },
      },
    )
    expect(paid.status, JSON.stringify(paid.body)).toBe(201)
    await expect
      .poll(async () => (await getRental(request, adminToken, id)).status, { timeout: 60_000 })
      .toBe('confirmed')
  } else {
    const confirmed = await rentalAction(request, adminToken, id, 'confirm')
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
  }
  return getRental(request, adminToken, id)
}

export async function postEntryBan(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<CodedError & { id?: string }>(request, 'POST', '/api/facilities/entry-bans', token, { data })
}

export type RentalSetup = ScheduleSetup & { neighbours: string; banned: string }

/**
 * A pitch ready for rentals (J-005): the Orlik opening hours; club training Mon–Fri 16:00–19:30 (priority 2); booking
 * availability Mon–Fri 08:00–16:00 and 19:30–22:00, Sat–Sun 09:00–20:30 from today; rates per 90 minutes —
 * municipal club 150 zł, external 250 zł and an all-year winter-lighting rate of 180 zł, so a municipal club is always
 * quoted the lighting rate; two renter institutions.
 */
export async function rentalPitch(request: APIRequestContext, club: Club): Promise<RentalSetup> {
  const admin = club.adminToken
  const setup = await scheduleFor(request, club)
  const today = calendarDate()
  await setOpeningHours(request, admin, setup.pitch, ORLIK_HOURS)
  const training = await postZoneRule(request, admin, {
    placeId: setup.pitch,
    weekdays: [1, 2, 3, 4, 5],
    timeFrom: '16:00',
    timeTo: '19:30',
    zone: 'club_training',
    priority: 2,
    validFrom: today,
  })
  expect(training.status, JSON.stringify(training.body)).toBe(201)
  const weekdays = [1, 2, 3, 4, 5].flatMap((weekday) => [
    { weekday, from: '08:00', to: '16:00' },
    { weekday, from: '19:30', to: '22:00' },
  ])
  const weekend = [6, 7].map((weekday) => ({ weekday, from: '09:00', to: '20:30' }))
  const bulk = await bulkAvailability(request, admin, {
    placeIds: [setup.pitch],
    mode: 'replace',
    validFrom: today,
    windows: [...weekdays, ...weekend],
  })
  expect(bulk.status, JSON.stringify(bulk.body)).toBe(200)
  for (const rate of [
    { renterCategory: 'municipal_club', pricePer90: 15_000 },
    { renterCategory: 'external_commercial', pricePer90: 25_000 },
    {
      renterCategory: 'municipal_club_winter_lighting',
      pricePer90: 18_000,
      seasonFrom: '01-01',
      seasonTo: '12-31',
      includesLighting: true,
    },
  ]) {
    const created = await postRate(request, admin, { placeId: setup.pitch, validFrom: today, ...rate })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
  }
  const neighbours = await create(request, admin, 'institutions', { name: 'KS Sąsiedzi', type: 'club' })
  const banned = await create(request, admin, 'institutions', { name: 'FC Zakazani', type: 'club' })
  return { ...setup, neighbours, banned }
}

/** The body of a staff rental by phone for an institution renter. */
export function phoneRental(placeId: string, renterId: string, startsAt: string, units = 1): Record<string, unknown> {
  return {
    placeId,
    renterType: 'institution',
    renterId,
    renterCategory: 'external_commercial',
    startsAt,
    units,
    contactName: 'Jan Kontakt',
    contactPhone: '600 000 001',
    requestedVia: 'phone',
    regulationsAccepted: true,
  }
}

export type LifecycleResult = {
  now: string
  done: number
  expired: number
  changedIds: string[]
  expiredIds: string[]
}

/** Runs `yarn mercato facilities rental-lifecycle` for the club as of `nowIso` (DD-46). */
export function runRentalLifecycle(club: Club, nowIso: string): LifecycleResult {
  const result = mercato([
    'facilities',
    'rental-lifecycle',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    '--now',
    nowIso,
  ]) as LifecycleResult | null
  if (!result) throw new Error('[internal] facilities rental-lifecycle printed no result')
  return result
}

// --- Internal bookings and the staff calendar (#123, E08-S03) ---

export type BookingConflict = {
  kind: string
  id: string
  placeId?: string
  start: string
  end: string
  label?: string | null
}

export type BookingCreated = CodedError & {
  id?: string
  status?: string
  updatedAt?: string
  actingRole?: string
  supersededRequestIds?: string[]
  conflicts?: BookingConflict[]
}

export type CalendarEntryItem = {
  id: string
  kind: 'session' | 'rental' | 'request' | 'booking' | 'closure'
  placeId: string
  start: string
  end: string
  label: string | null
  needsReschedule: boolean
  groupId: string | null
  sectionId: string | null
  bookedByName: string | null
  own: boolean
  canCancel: boolean
  updatedAt: string | null
}

export type StaffCalendar = CodedError & {
  timeZone?: string
  places?: Array<{ id: string; name: string; parentName: string | null; isLeaf: boolean }>
  days?: Array<{ date: string; opening: Array<{ from: string; to: string }> | null; zones: Array<{ zone: string }> }>
  entries?: CalendarEntryItem[]
}

export async function postInternalBooking(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<BookingCreated>(request, 'POST', '/api/facilities/internal-bookings', token, { data })
}

export async function cancelInternalBooking(
  request: APIRequestContext,
  token: string,
  id: string,
  lockToken: string | null | undefined,
) {
  return call<CodedError & { status?: string; updatedAt?: string }>(
    request,
    'DELETE',
    `/api/facilities/internal-bookings/${id}`,
    token,
    { data: {}, headers: lockToken ? { [OPTIMISTIC_LOCK_HEADER]: lockToken } : {} },
  )
}

export async function staffCalendar(request: APIRequestContext, token: string, query: string) {
  return call<StaffCalendar>(request, 'GET', `/api/facilities/calendar?${query}`, token)
}

const REQUEST_PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'facilities-request-probe', 'probe.mjs')

/**
 * Runs the facilities request probe (`facilities-request-probe/probe.mjs`) in the club's scope: it stands in for the
 * online request flow of E08-S05 by storing a `pending_approval` request with a valid hold, or reads a request back.
 */
export function runRequestProbe(club: Club, input: Record<string, unknown>): Record<string, unknown> {
  const run = spawnSync(
    process.execPath,
    [
      REQUEST_PROBE,
      JSON.stringify({ tenantId: club.tenant.tenantId, organizationId: club.tenant.organizationId, ...input }),
    ],
    { cwd: APP_ROOT, env: process.env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300_000 },
  )
  const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
  if (run.status !== 0 || !last.startsWith('{')) {
    throw new Error(
      `[internal] the request probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
    )
  }
  return JSON.parse(last) as Record<string, unknown>
}

const CHARGE_PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'facilities-charge-probe', 'probe.mjs')

export type ChargeProbeResult = {
  hidden?: boolean
  id?: string
  chargeId?: string | null
  created?: string
  confirmed?: string
  confirmedIds?: string[]
}

/**
 * Runs the facilities charge probe (`facilities-charge-probe/probe.mjs`, TEST-R08) in the club's scope as its
 * administrator, with a private queue directory: `without` enters and confirms a rental with `payments.chargeService`
 * hidden; `replay` runs `facilities.rentals.confirm_paid` for a charge once more.
 */
export function runChargeProbe(club: Club, input: Record<string, unknown>): ChargeProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(
      process.execPath,
      [
        CHARGE_PROBE,
        JSON.stringify({
          tenantId: club.tenant.tenantId,
          organizationId: club.tenant.organizationId,
          userId: club.adminUserId,
          ...input,
        }),
      ],
      {
        cwd: APP_ROOT,
        env: { ...process.env, QUEUE_BASE_DIR: queueDir },
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        timeout: 300_000,
      },
    )
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the facilities charge probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as ChargeProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

/**
 * A club date as the facilities screens show it in a slot (#1310): short weekday, day and month for `locale`, e.g.
 * "czw., 17 gru" / "Thu, Dec 17" (`formatRentalSlot` in `facilities/lib/display-format.ts`).
 */
export function shortDayText(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  )
}

/** A calendar date as the facilities screens show it (#1310): "czw., 17 gru 2026" / "Thu, Dec 17, 2026". */
export function calendarDateText(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
}
