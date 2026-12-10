// Fixtures of the operator usage statistics tests (operator usage statistics spec *Integration Coverage*, phase 1;
// #1400): the stored usage rows of a register row, the club's records of one club day seeded in its own scope, the
// usage list of the operator, the staging pilot action and register rows made only in the operator scope (the list
// reads nothing else, so a list test needs no club).
import { randomUUID } from 'node:crypto'
import { expect, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call } from './club'
import type { OperatorInit, PilotRow } from './pilot-register'

export type UsageCell = { day: string; metric: string; value: number }

/** The stored usage rows of a register row (optionally of one day), by metric. */
export async function usageRows(pilotId: string, day?: string): Promise<UsageCell[]> {
  return withClient(async (client) => {
    const result = await client.query<{ day: string; metric: string; value: number }>(
      `select to_char(day, 'YYYY-MM-DD') as day, metric, value from pilot_register_usage_days
        where pilot_id = $1 ${day ? 'and day = $2' : ''} order by day, metric`,
      day ? [pilotId, day] : [pilotId],
    )
    return result.rows
  })
}

/** One day's rows as `{ metric: value }`. */
export async function usageOfDay(pilotId: string, day: string): Promise<Record<string, number>> {
  return Object.fromEntries((await usageRows(pilotId, day)).map((row) => [row.metric, row.value]))
}

/** The instant `HH:MM` of a club day in Europe/Warsaw, as SQL computes it (the parameter is `$n`). */
export const WARSAW_AT = (param: string, time = '12:00') =>
  `((${param}::date + time '${time}') at time zone 'Europe/Warsaw')`

export type DayRecords = {
  /** Sessions starting on the day, by status; plus one deleted planned session that never counts. */
  sessions: { planned: number; done: number; cancelled: number }
  /** Declarations made on the day by source (`app`, `link`, `staff`). */
  declarations: { app: number; link: number; staff: number }
  clubEvents: number
  /** Original messages by acting role; a revision by a coach and a system message never count. */
  messages: Record<string, number>
  /** Charges created on the day (plus one cancelled that never counts). */
  charges: number
  /** Payments recorded on the day (plus one reversed payment and its reversal, which never count). */
  payments: number
}

/** Seeds one club day's records of `club` in its own scope (the tables the contributors count). */
export async function seedDayRecords(
  club: { tenantId: string; organizationId: string },
  day: string,
  records: DayRecords,
): Promise<void> {
  const scope = [club.tenantId, club.organizationId]
  await withClient(async (client) => {
    const occurrence = async (status: string, deleted = false): Promise<string> => {
      const result = await client.query<{ id: string }>(
        `insert into activities_occurrences (tenant_id, organization_id, activity_id, group_id, section_id,
            occurrence_date, start_at, end_at, venue_name, status, created_at, updated_at, deleted_at)
          values ($1, $2, $3, $4, $5, $6::date, ${WARSAW_AT('$6', '17:00')}, ${WARSAW_AT('$6', '18:00')}, 'Hala',
            $7, now(), now(), ${deleted ? 'now()' : 'null'}) returning id`,
        [...scope, randomUUID(), randomUUID(), randomUUID(), day, status],
      )
      return result.rows[0].id
    }
    const sessions: string[] = []
    for (const [status, count] of Object.entries(records.sessions)) {
      for (let index = 0; index < count; index += 1) sessions.push(await occurrence(status))
    }
    await occurrence('planned', true)
    const target = sessions[0] ?? (await occurrence('planned', true))
    for (const [source, count] of Object.entries(records.declarations)) {
      for (let index = 0; index < count; index += 1) {
        await client.query(
          `insert into activities_attendances (tenant_id, organization_id, occurrence_id, person_id, declared,
              declared_at, source, created_at, updated_at)
            values ($1, $2, $3, $4, 'yes', ${WARSAW_AT('$5', '09:00')}, $6, now(), now())`,
          [...scope, target, randomUUID(), day, source],
        )
      }
    }
    for (let index = 0; index <= records.clubEvents; index += 1) {
      // The last one is deleted and never counts.
      await client.query(
        `insert into activities_club_events (tenant_id, organization_id, name, place_id, public_slug, created_at,
            updated_at, deleted_at)
          values ($1, $2, 'Turniej', $3, $4, ${WARSAW_AT('$5', '10:00')}, now(), ${index === records.clubEvents ? 'now()' : 'null'})`,
        [...scope, randomUUID(), `usage-${randomUUID().slice(0, 8)}`, day],
      )
    }
    const thread = await client.query<{ id: string }>(
      `insert into communication_threads (tenant_id, organization_id, scope_type, subject, last_message_at, created_at,
          updated_at)
        values ($1, $2, 'club', 'Usage', now(), now(), now()) returning id`,
      scope,
    )
    const message = async (role: string, kind = 'message') =>
      client.query(
        `insert into communication_thread_messages (tenant_id, organization_id, thread_id, kind, acting_role,
            audience, created_at)
          values ($1, $2, $3, $4, $5, 'all', ${WARSAW_AT('$6', '11:00')})`,
        [...scope, thread.rows[0].id, kind, role, day],
      )
    for (const [role, count] of Object.entries(records.messages)) {
      for (let index = 0; index < count; index += 1) await message(role)
    }
    await message('coach', 'revision')
    await message('system')
    const charge = async (status = 'open'): Promise<string> => {
      const result = await client.query<{ id: string }>(
        `insert into payments_charges (tenant_id, organization_id, amount, description, due_date, source_type, status,
            created_at, updated_at)
          values ($1, $2, 5000, 'Składka', $3::date, 'manual', $4, ${WARSAW_AT('$3', '08:00')}, now()) returning id`,
        [...scope, day, status],
      )
      return result.rows[0].id
    }
    const charges: string[] = []
    for (let index = 0; index < records.charges; index += 1) charges.push(await charge())
    const cancelled = await charge('cancelled')
    const payment = async (chargeId: string, amount: number, reverses: string | null = null): Promise<string> => {
      const result = await client.query<{ id: string }>(
        `insert into payments_payments (tenant_id, organization_id, charge_id, amount, method, paid_on,
            reverses_payment_id, created_at, updated_at)
          values ($1, $2, $3, $4, 'cash', $5::date, $6, ${WARSAW_AT('$5', '13:00')}, now()) returning id`,
        [...scope, chargeId, amount, day, reverses],
      )
      return result.rows[0].id
    }
    // Payments go to a counted charge, or to the cancelled one when the day has none (no extra charge is made).
    const payFor = charges[0] ?? cancelled
    for (let index = 0; index < records.payments; index += 1) await payment(payFor, 1000)
    const reversed = await payment(payFor, 1000)
    await payment(payFor, -1000, reversed)
  })
}

/** Removes the records `seedDayRecords` and a test's memberships left in a club's scope. */
export async function removeDayRecords(club: { tenantId: string; organizationId: string }): Promise<void> {
  const scope = [club.tenantId, club.organizationId]
  await withClient(async (client) => {
    for (const table of [
      'payments_payments',
      'payments_charges',
      'communication_thread_messages',
      'communication_threads',
      'activities_attendances',
      'activities_occurrences',
      'activities_club_events',
      'groups_memberships',
      'groups_groups',
    ]) {
      await client.query(`delete from ${table} where tenant_id = $1 and organization_id = $2`, scope)
    }
  })
}

export type UsageClub = {
  pilotId: string
  clubName: string
  clubSlug: string | null
  status: string
  counted: boolean
  stagingPilot: boolean
  group: string | null
  latestDay: string | null
  lastStaffSignInDay: string | null
  active7d: number | null
  active7dTrend: { direction: 'up' | 'down' | 'flat'; percent: number | null } | null
  sessionsHeld7d: number | null
  sessionsAttendance7d: number | null
}

export type UsageListBody = {
  items: UsageClub[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  dataUpTo: string | null
}

/** `GET /api/pilot_register/usage/clubs` with `query`; expects 200. */
export async function usageList(request: APIRequestContext, token: string, query = ''): Promise<UsageListBody> {
  const result = await call<UsageListBody>(request, 'GET', `/api/pilot_register/usage/clubs${query}`, token)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body as UsageListBody
}

/** `POST …/pilots/{id}/staging-pilot`: the answer (status and body). */
export function stagingPilot(
  request: APIRequestContext,
  token: string,
  row: Pick<PilotRow, 'id' | 'updatedAt'>,
  mark: boolean,
  reason: string | null,
) {
  return call<PilotRow & { code?: string }>(
    request,
    'POST',
    `/api/pilot_register/pilots/${row.id}/staging-pilot`,
    token,
    {
      data: { stagingPilot: mark, updatedAt: row.updatedAt, ...(reason === null ? {} : { reason }) },
    },
  )
}

export type OperatorRow = { id: string; clubName: string; slug: string }

/**
 * A register row made only in the operator scope (no club behind it): the list and the staging pilot action read
 * nothing of a club, so a list test needs only rows. `counted`, `status`, the mark and the name are given.
 */
export async function insertOperatorRow(
  init: Pick<OperatorInit, 'tenantId' | 'organizationId'>,
  input: { name: string; slug: string; counted: boolean; status: string; stagingPilot?: boolean },
): Promise<OperatorRow> {
  return withClient(async (client) => {
    const result = await client.query<{ id: string }>(
      `insert into pilot_register_pilots (tenant_id, organization_id, club_tenant_id, club_organization_id, club_name,
          club_slug, club_time_zone, club_locale, counted, status, start_date, end_date, staging_pilot,
          staging_pilot_since, created_at, updated_at)
        values ($1, $2, $3, $4, $5, $6, 'Europe/Warsaw', 'pl', $7, $8,
          case when $8 = 'awaiting_activation' then null else current_date - 30 end,
          case when $8 = 'awaiting_activation' then null else current_date + 60 end,
          $9, case when $9 then current_date else null end, now(), now())
        returning id`,
      [
        init.tenantId,
        init.organizationId,
        randomUUID(),
        randomUUID(),
        input.name,
        input.slug,
        input.counted,
        input.status,
        input.stagingPilot ?? false,
      ],
    )
    return { id: result.rows[0].id, clubName: input.name, slug: input.slug }
  })
}

/** Stores usage rows of a register row directly (as the daily step would have). */
export async function insertUsageRows(
  init: Pick<OperatorInit, 'tenantId' | 'organizationId'>,
  pilotId: string,
  rows: readonly UsageCell[],
): Promise<void> {
  await withClient(async (client) => {
    for (const row of rows) {
      await client.query(
        `insert into pilot_register_usage_days (tenant_id, organization_id, pilot_id, day, metric, value, created_at)
          values ($1, $2, $3, $4::date, $5, $6, now()) on conflict do nothing`,
        [init.tenantId, init.organizationId, pilotId, row.day, row.metric, row.value],
      )
    }
  })
}

/** Removes register rows made by `insertOperatorRow` with their usage rows. */
export async function removeOperatorRows(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return
  await withClient(async (client) => {
    await client.query('delete from pilot_register_usage_days where pilot_id = any($1::uuid[])', [ids])
    await client.query('delete from pilot_register_pilots where id = any($1::uuid[])', [ids])
  })
}
