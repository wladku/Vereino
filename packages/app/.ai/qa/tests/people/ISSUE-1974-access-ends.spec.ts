import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, safeDay } from '../_fixtures/activities'
import {
  calendarItems,
  declare,
  familyFor,
  readCalendar,
  readCalendarItem,
  weeklySeries,
} from '../_fixtures/attendance'
import { birthDateTurning, calendarDate, call, createClub, mercato, type Club } from '../_fixtures/club'
import { createFee, generate, listCharges, myCharges, periodFromNow } from '../_fixtures/payments'

// People life-cycle spec (AC-L07, AC-L03; coverage review #1960, #1974): access ends at the two moments the spec names.
// (1) After the coming-of-age job ends the guardianship on the 18th birthday, the former guardian's calendar holds
// none of the adult's sessions (the ward's own calendar view answers 403), the declaration route refuses the adult and
// `my-charges` lists no new charge of the adult; before the job the same reads and the declaration worked. (2) A
// departure of a coordinator ends the coordinator role assignment on the last day; on the last day the coordinator
// still sees the section's session, after it (the test moves the ends the departure wrote to yesterday, as
// TEST-VD08 does) the coordinator scope is gone while the account is still open: the section view omits the session
// and reading it as its coordinator answers 403.
test.describe.configure({ timeout: 420_000 })

async function setBirthDate(club: Club, personId: string, birthDate: string): Promise<void> {
  await withClient((client) =>
    client.query(`update people_persons set birth_date = $3 where tenant_id = $1 and id = $2`, [
      club.tenant.tenantId,
      personId,
      birthDate,
    ]),
  )
}

async function roleAssignmentEnds(
  club: Club,
  personId: string,
): Promise<Array<{ role: string; validTo: string | null }>> {
  return withClient(async (client) => {
    const rows = await client.query<{ role: string; valid_to: string | null }>(
      `select role, to_char(valid_to, 'YYYY-MM-DD') as valid_to from people_role_assignments
        where tenant_id = $1 and person_id = $2 and deleted_at is null order by role`,
      [club.tenant.tenantId, personId],
    )
    return rows.rows.map((row) => ({ role: row.role, validTo: row.valid_to }))
  })
}

/** The persons the guardian calendar of `token` shows across the range. */
async function guardianCalendarPersons(request: APIRequestContext, token: string, range: string): Promise<string[]> {
  const items = await calendarItems(request, token, `${range}&as=guardian`)
  return [...new Set(items.flatMap((item) => item.persons.map((person) => person.personId)))]
}

test.describe('ISSUE-1974: access ends with the guardianship on the 18th birthday and with a departure', () => {
  test('the former guardian reads no calendar, declaration or new charge of the adult (AC-L07)', async ({
    request,
  }) => {
    const club = await createClub(request, 'issue-1974-coming-of-age')
    try {
      const admin = club.adminToken
      const family = await familyFor(request, club)
      const anna = family.guardian
      const kuba = family.elder
      const today = calendarDate()
      const range = `from=${today}&to=${addDays(today, 28)}`
      // Kuba is a minor until the job below: his guardian reads and declares for him.
      await setBirthDate(club, kuba.personId, birthDateTurning(18, 10))

      const training = await weeklySeries(request, club, family.academyCoordinator.token, {
        groupId: family.zaki,
        placeId: family.pitch,
        name: 'Trening 1974',
        type: 'training',
        weekday: 'TH',
        start: '17:00',
        end: '18:00',
      })
      // Two or more days ahead: today's session may already be closed for declarations (#390).
      const firstSafe = safeDay()
      const sessions = training.sessions.filter((session) => (session.occurrenceDate ?? '') >= firstSafe)
      expect(sessions.length, JSON.stringify(training.sessions)).toBeGreaterThanOrEqual(2)
      const earlyId = sessions[0].id
      const lateId = sessions[1].id

      const fee = await createFee(request, admin, {
        name: 'Opłata 1974',
        groupId: family.zaki,
        period: 'monthly',
        amount: 9000,
        dueDay: 28,
        validFrom: addDays(today, -60),
      })
      expect((await generate(request, admin, periodFromNow(0))).status).toBe(200)
      const kubaCharges = async () =>
        (await listCharges(request, admin, `&personId=${kuba.personId}`)).filter((charge) => charge.sourceId === fee)
      const currentCharge = (await kubaCharges()).at(0)
      expect(currentCharge?.payerPersonId).toBe(anna.personId)
      const annaChargeIds = async () => {
        const result = await myCharges(request, anna.token)
        expect(result.status, JSON.stringify(result.body)).toBe(200)
        return (result.body?.items ?? []).map((item) => item.id)
      }

      // Before: the guardian sees Kuba in her calendar, reads his session and declares for him.
      expect(await guardianCalendarPersons(request, anna.token, range)).toContain(kuba.personId)
      const itemBefore = await readCalendarItem(request, anna.token, earlyId, `as=guardian&personId=${kuba.personId}`)
      expect(itemBefore.status, JSON.stringify(itemBefore.body)).toBe(200)
      const declaredBefore = await declare(request, anna.token, {
        occurrenceId: earlyId,
        personId: kuba.personId,
        // A training session takes only an absence (`declaration_kind_absence_only` for `yes`).
        declared: 'no',
      })
      expect([200, 201], JSON.stringify(declaredBefore.body)).toContain(declaredBefore.status)
      expect(await annaChargeIds()).toContain(currentCharge?.id)

      // The 18th birthday: the job ends the guardianship the day before.
      await setBirthDate(club, kuba.personId, birthDateTurning(18, 0))
      const run = mercato([
        'people',
        'life-cycle',
        '--tenant',
        club.tenant.tenantId,
        '--org',
        club.tenant.organizationId,
        '--today',
        today,
      ]) as { counts: { cameOfAge: number; failed: number } }
      expect(run.counts).toMatchObject({ cameOfAge: 1, failed: 0 })

      // The calendar: Kuba is in no entry of the guardian calendar (Hania's sessions stay), his own view answers 403.
      const after = await guardianCalendarPersons(request, anna.token, range)
      expect(after).toContain(family.younger.personId)
      expect(after).not.toContain(kuba.personId)
      const wardView = await readCalendar(request, anna.token, `${range}&as=guardian&personId=${kuba.personId}`)
      expect(wardView.status, JSON.stringify(wardView.body)).toBe(403)
      const itemAfter = await readCalendarItem(request, anna.token, lateId, `as=guardian&personId=${kuba.personId}`)
      expect(itemAfter.status, JSON.stringify(itemAfter.body)).toBe(403)

      // The declarations: the former guardian can no longer declare for the adult; nothing is written.
      const declaredAfter = await declare(request, anna.token, {
        occurrenceId: lateId,
        personId: kuba.personId,
        declared: 'no',
      })
      expect(declaredAfter.status, JSON.stringify(declaredAfter.body)).toBe(403)
      const lateRows = await withClient(
        async (client) =>
          (
            await client.query<{ count: string }>(
              `select count(*)::text as count from activities_attendances
              where tenant_id = $1 and person_id = $2 and occurrence_id = $3 and deleted_at is null`,
              [club.tenant.tenantId, kuba.personId, lateId],
            )
          ).rows[0]?.count,
      )
      expect(lateRows).toBe('0')

      // The charges: the next period's charge names the adult and is not in the former guardian's list.
      expect((await generate(request, admin, periodFromNow(1))).status).toBe(200)
      const nextCharge = (await kubaCharges()).find((charge) => charge.id !== currentCharge?.id)
      expect(nextCharge?.payerPersonId).toBe(kuba.personId)
      expect(await annaChargeIds()).not.toContain(nextCharge?.id)
    } finally {
      await club.cleanup()
    }
  })

  test("a departure ends the coordinator's role assignment on the last day and its scope after it (AC-L03)", async ({
    request,
  }) => {
    const club = await createClub(request, 'issue-1974-departure')
    try {
      const admin = club.adminToken
      const family = await familyFor(request, club)
      const coordinator = family.academyCoordinator
      const today = calendarDate()
      const sectionView = `from=${today}&to=${addDays(today, 7)}&as=coordinator&sectionId=${family.academy}`
      // The assignment started earlier, so ending it yesterday below keeps `valid_from <= valid_to`.
      await withClient((client) =>
        client.query(`update people_role_assignments set valid_from = $3 where tenant_id = $1 and person_id = $2`, [
          club.tenant.tenantId,
          coordinator.personId,
          addDays(today, -30),
        ]),
      )
      // A weekly session of the section: the eight days of the view always hold one.
      const training = await weeklySeries(request, club, coordinator.token, {
        groupId: family.zaki,
        placeId: family.pitch,
        name: 'Trening 1974',
        type: 'training',
        weekday: 'TH',
        start: '17:00',
        end: '18:00',
      })
      const sessionIds = (token: string) =>
        calendarItems(request, token, sectionView).then((items) => items.map((item) => item.occurrence.id))
      const session = (await sessionIds(admin)).find((id) => training.sessions.some((row) => row.id === id))
      expect(session, JSON.stringify(training.sessions)).toBeTruthy()
      expect(await sessionIds(coordinator.token)).toContain(session)
      const itemBefore = await readCalendarItem(request, coordinator.token, String(session), 'as=coordinator')
      expect(itemBefore.status, JSON.stringify(itemBefore.body)).toBe(200)

      // The preview names the coordinator assignment with the last day; the confirm writes it.
      const plan = await call<{
        blocked: boolean
        previewToken: string
        persons: { ends: { kind: string; action: string; until: string | null; label?: { role?: string } }[] }[]
      }>(request, 'POST', '/api/people/departures/preview', admin, {
        data: { personIds: [coordinator.personId], lastDay: today },
      })
      expect(plan.status, JSON.stringify(plan.body)).toBe(200)
      expect(plan.body?.blocked).toBe(false)
      const roleEnds = (plan.body?.persons ?? [])
        .flatMap((person) => person.ends)
        .filter((item) => item.kind === 'role_assignment')
      expect(roleEnds, JSON.stringify(plan.body)).toEqual([
        expect.objectContaining({
          action: 'end',
          until: today,
          label: expect.objectContaining({ role: 'coordinator' }),
        }),
      ])
      const confirmed = await call(request, 'POST', '/api/people/departures', admin, {
        data: { personIds: [coordinator.personId], lastDay: today, previewToken: plan.body?.previewToken },
      })
      expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
      expect(await roleAssignmentEnds(club, coordinator.personId)).toEqual([{ role: 'coordinator', validTo: today }])

      // The last day: the coordinator still reads the section.
      expect(await sessionIds(coordinator.token)).toContain(session)

      // After the last day (the ends moved to yesterday; the account is not closed yet): the scope is gone.
      await withClient(async (client) => {
        await client.query(
          `update people_role_assignments set valid_to = current_date - 1 where tenant_id = $1 and person_id = $2`,
          [club.tenant.tenantId, coordinator.personId],
        )
        await client.query(`update people_persons set left_on = current_date - 1 where tenant_id = $1 and id = $2`, [
          club.tenant.tenantId,
          coordinator.personId,
        ])
      })
      // The section view omits the session (a perspective without its grant lists nothing) and reading the session
      // itself as its coordinator answers 403; the administrator still sees it.
      expect(await sessionIds(coordinator.token)).not.toContain(session)
      const itemAfter = await readCalendarItem(request, coordinator.token, String(session), 'as=coordinator')
      expect(itemAfter.status, JSON.stringify(itemAfter.body)).toBe(403)
      expect(await sessionIds(admin)).toContain(session)
    } finally {
      await club.cleanup()
    }
  })
})
