// Fixtures of the operator usage statistics tests (operator usage statistics spec *Integration Coverage*, TEST-US01,
// TEST-US02; #1396): a club seeded through the API (the isolation seed's base: an administrator, a coordinator, the
// coach of Żaki, a treasurer, a facility attendant, an adult member and a guardian with accounts), given a register row
// by `pilot_register backfill`, and — on demand — records of "yesterday" (the club day the daily job counts): the
// records are created now through the API and their timestamps moved to yesterday in the club's tables, since the
// app's clock cannot be moved. The roles are made valid since 30 days ago so they hold on yesterday.
import { expect, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { mercato, createClub, createPerson, birthDateTurning, type Club } from './club'
import { createGuardianship } from './people'
import { seedActivities } from './isolation/seed-activities'
import { seedCommunication } from './isolation/seed-communication'
import { seedClub, type SeededClub } from './isolation/seed'
import { createFee, generate, getCharge, listCharges, periodFromNow, recordPayment, reversePayment } from './payments'
import { DAILY_JOB, initOperator } from './pilot-register'

/** The club's calendar date `days` before today in Europe/Warsaw (the clubs' zone). */
export function warsawDay(daysBefore = 0): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
  const date = new Date(`${today}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - daysBefore)
  return date.toISOString().slice(0, 10)
}

export type UsageClub = {
  club: Club
  seeded: SeededClub
  pilotId: string
  scope: { tenantId: string; organizationId: string }
}

/** A club with the isolation seed's base (and, with `records`, activities and communication) and its register row. */
export async function usageClub(request: APIRequestContext, label: 'A' | 'B', records: boolean): Promise<UsageClub> {
  // The operator scope the runner configures (`init-operator-scope`, idempotent).
  expect(initOperator().configured, 'the runner configures VEREINO_OPERATOR_*').toBe(true)
  const club = await createClub(request, `test-us-${label.toLowerCase()}`)
  const seeded = await seedClub(request, club, label, records ? [seedActivities, seedCommunication] : [])
  const scope = { tenantId: club.tenant.tenantId, organizationId: club.tenant.organizationId }
  // A register row, the way the shell gives one to a club created before the module (`backfill` lists the clubs of
  // the DD-M07 key). The job state is not due, so no sweep runs the club's job meanwhile.
  await withClient((client) =>
    client.query(
      `insert into foundation_club_jobs (tenant_id, organization_id, job_key, next_due_at, created_at, updated_at)
         values ($1, $2, $3, now() + interval '30 days', now(), now())
         on conflict (tenant_id, organization_id, job_key) do update set next_due_at = now() + interval '30 days'`,
      [scope.tenantId, scope.organizationId, DAILY_JOB],
    ),
  )
  mercato(['pilot_register', 'backfill'])
  const pilotId = await withClient(async (client) => {
    const result = await client.query<{ id: string }>(
      'select id from pilot_register_pilots where club_organization_id = $1',
      [scope.organizationId],
    )
    return result.rows[0]?.id
  })
  expect(pilotId, 'backfill gave the club a register row').toBeTruthy()
  await withClient(async (client) => {
    for (const table of ['people_role_assignments', 'groups_memberships', 'people_guardianships']) {
      await client.query(
        `update ${table} set valid_from = valid_from - 30 where tenant_id = $1 and organization_id = $2`,
        [scope.tenantId, scope.organizationId],
      )
    }
  })
  return { club, seeded, pilotId, scope }
}

/** Sets a user's last sign-in to `daysAgo` days before now. */
export async function lastSignIn(userId: string, daysAgo: number): Promise<void> {
  await withClient((client) =>
    client.query(`update users set last_login_at = now() - make_interval(days => $2) where id = $1`, [userId, daysAgo]),
  )
}

/**
 * The records of yesterday in club A: a second child whose guardians are the guardian and the coach (a guardian of two
 * counts once, a coach who is also a guardian counts in both roles); four sessions of the training series moved to
 * yesterday (two planned, one done, one cancelled); the member's declaration, the club event and the three messages
 * of the communication seed (the administrator's, the member's reply and the guardian's) moved to yesterday; the
 * fee's two charges and two transfers, one of them reversed, moved to yesterday.
 */
export async function recordsOfYesterday(request: APIRequestContext, usage: UsageClub): Promise<string> {
  const { seeded, scope } = usage
  const { refs } = seeded
  const admin = seeded.tokens.admin
  const yesterday = warsawDay(1)
  const child2 = await createPerson(request, admin, {
    firstName: 'Ola',
    lastName: 'Druga',
    birthDate: birthDateTurning(9),
  })
  for (const guardian of [refs.guardianPerson, refs.coachPerson]) {
    await createGuardianship(request, admin, {
      guardianPersonId: guardian,
      wardPersonId: child2,
      relation: 'parent',
      isPrimaryPayer: guardian === refs.guardianPerson,
      validFrom: warsawDay(40),
    })
  }

  const fee = await createFee(request, admin, {
    name: 'Żaki',
    groupId: refs.group,
    period: 'monthly',
    amount: 15000,
    dueDay: 28,
    validFrom: warsawDay(120),
  })
  const generated = await generate(request, admin, periodFromNow(0))
  expect(generated.status, JSON.stringify(generated.body)).toBe(200)
  const charges = (await listCharges(request, admin, '')).filter((charge) => charge.sourceId === fee)
  expect(charges).toHaveLength(2)
  const [first, second] = charges
  const paid = await recordPayment(request, admin, first.id, (await getCharge(request, admin, first.id)).updatedAt, {
    amount: 5000,
    method: 'transfer',
    paidOn: refs.today,
    reference: 'Przelew',
  })
  expect(paid.status, JSON.stringify(paid.body)).toBe(201)
  const toReverse = await recordPayment(
    request,
    admin,
    second.id,
    (await getCharge(request, admin, second.id)).updatedAt,
    { amount: 3000, method: 'transfer', paidOn: refs.today, reference: 'Pomyłka' },
  )
  expect(toReverse.status, JSON.stringify(toReverse.body)).toBe(201)
  const reversed = await reversePayment(
    request,
    admin,
    String(toReverse.body?.paymentId),
    (await getCharge(request, admin, second.id)).updatedAt,
    { reason: 'Zwrot' },
  )
  expect([200, 201], JSON.stringify(reversed.body)).toContain(reversed.status)

  await withClient(async (client) => {
    const at = `(($1::date + time '12:00') at time zone 'Europe/Warsaw')`
    const sessions = await client.query<{ id: string }>(
      `select id from activities_occurrences where activity_id = $1 and deleted_at is null order by start_at limit 4`,
      [refs.activity],
    )
    expect(sessions.rows).toHaveLength(4)
    const statuses = ['planned', 'planned', 'done', 'cancelled']
    for (const [index, row] of sessions.rows.entries()) {
      await client.query(
        `update activities_occurrences
            set start_at = (($1::date + time '17:00') at time zone 'Europe/Warsaw'),
                end_at = (($1::date + time '18:30') at time zone 'Europe/Warsaw'),
                status = $2
          where id = $3`,
        [yesterday, statuses[index], row.id],
      )
    }
    await client.query(`update activities_attendances set declared_at = ${at} where id = $2`, [
      yesterday,
      refs.attendance,
    ])
    for (const table of ['activities_club_events', 'payments_charges', 'payments_payments']) {
      await client.query(`update ${table} set created_at = ${at} where tenant_id = $2 and organization_id = $3`, [
        yesterday,
        scope.tenantId,
        scope.organizationId,
      ])
    }
    await client.query(
      `update communication_thread_messages set created_at = ${at}
        where tenant_id = $2 and organization_id = $3 and kind = 'message'`,
      [yesterday, scope.tenantId, scope.organizationId],
    )
  })
  return yesterday
}

/** The stored rows of a register row on `day` (metric → value). */
export async function storedUsage(pilotId: string, day: string): Promise<Record<string, number>> {
  return withClient(async (client) => {
    const result = await client.query<{ metric: string; value: number }>(
      `select metric, value from pilot_register_usage_days where pilot_id = $1 and day = $2 order by metric`,
      [pilotId, day],
    )
    return Object.fromEntries(result.rows.map((row) => [row.metric, row.value]))
  })
}
