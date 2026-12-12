import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, cancelOccurrence, createActivity, listOccurrences, weekdayOf } from '../_fixtures/activities'
import { birthDateTurning, calendarDate, call, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { createGuardianship } from '../_fixtures/people'
import {
  createFee,
  feeById,
  generateDueOn,
  issueCourseCharges,
  listCharges,
  periodFromNow,
  putPaymentsSettings,
} from '../_fixtures/payments'

// TEST-CF01 (course fees spec phase 1, REQ-CF01, REQ-CF02, REQ-CF06, REQ-CF10, DD-CF08; #1489): Dev Academy's swim group
// "Pływanie — początkujący" has a weekly series of 15 sessions in a term starting next month, whose last weeks lie
// past the 16-week generation horizon, and three participants. A course fee (450.00 zł, 15 sessions, no due date given:
// the day before the term) counts all 15 planned sessions; "Issue course charges" creates one `course` charge per
// participant due the day before the term, and a second issue creates nothing. A session the club cancels changes no
// charge. The daily job before the generation day issues the course to a new participant (a `course` run in the month)
// and still generates the month on the generation day: the monthly path ignores the course fee and the course run.
test.describe.configure({ timeout: 300_000 })

type CourseCharge = {
  personId: string | null
  sourceId: string | null
  periodLabel: string | null
  amount: number
  dueDate: string | null
  status: string | null
  course?: { feeName: string; sessionCount: number; startsOn: string; endsOn: string } | null
}

type GenerationRow = { id: string; kind: string; feeName: string | null; period: string; created: number }

test('TEST-CF01 a course fee gives each participant one charge, once; the month is generated as before', async ({
  request,
}) => {
  const club = await createClub(request, 'test-cf01')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const month = periodFromNow(1)
    // The term: 15 weekly sessions from the 15th of next month; the last ones lie past the 16-week horizon.
    const termStart = `${month}-15`
    const termEnd = addDays(termStart, 14 * 7)
    const pool = await createStructure(request, admin, 'sections', { name: 'Basen' })
    const lane = await createStructure(request, admin, 'places', { name: 'Tor 1', kind: 'pool', capacityGroups: 1 })
    const swim = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — początkujący',
      kind: 'class_group',
    })
    const kids = await createGroup(request, admin, { sectionId: pool, name: 'Basen — dzieci', kind: 'class_group' })
    const series = await createActivity(request, admin, {
      groupId: swim,
      name: 'Pływanie — początkujący',
      type: 'training',
      placeId: lane,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(termStart)}`,
      startsOn: termStart,
      endsOn: termEnd,
      startTime: '16:00',
      endTime: '17:00',
    })
    expect(series.generatedUntil && series.generatedUntil < termEnd, 'the horizon ends inside the term').toBe(true)

    const anna = await createPerson(request, admin, {
      firstName: 'Anna',
      lastName: 'Kowal',
      birthDate: birthDateTurning(40),
    })
    const zosia = await createPerson(request, admin, {
      firstName: 'Zosia',
      lastName: 'Kowal',
      birthDate: birthDateTurning(9),
    })
    const kuba = await createPerson(request, admin, {
      firstName: 'Kuba',
      lastName: 'Kowal',
      birthDate: birthDateTurning(7),
    })
    const ola = await createPerson(request, admin, {
      firstName: 'Ola',
      lastName: 'Kowal',
      birthDate: birthDateTurning(6),
    })
    const adam = await createPerson(request, admin, {
      firstName: 'Adam',
      lastName: 'Nowak',
      birthDate: birthDateTurning(30),
    })
    for (const ward of [zosia, kuba, ola]) {
      await createGuardianship(request, admin, {
        guardianPersonId: anna,
        wardPersonId: ward,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: today,
      })
    }
    for (const person of [zosia, kuba, adam]) {
      await addMembership(request, admin, { groupId: swim, personId: person, role: 'participant', validFrom: today })
    }
    await addMembership(request, admin, { groupId: kids, personId: ola, role: 'participant', validFrom: today })

    const course = await createFee(request, admin, {
      name: 'Pływanie — początkujący',
      groupId: swim,
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
    })
    const monthly = await createFee(request, admin, {
      name: 'Basen — dzieci',
      groupId: kids,
      period: 'monthly',
      amount: 12000,
      dueDay: 10,
      validFrom: today,
    })
    expect(await feeById(request, admin, course)).toMatchObject({
      period: 'course',
      sessionCount: 15,
      dueOn: addDays(termStart, -1),
      dueDay: Number(addDays(termStart, -1).slice(8, 10)),
      lateJoinRule: 'pro_rata_sessions',
      plannedSessions: 15,
    })

    // One charge per participant, due the day before the term; a second issue creates nothing.
    const first = await issueCourseCharges(request, admin, course)
    expect(first.status, JSON.stringify(first.body)).toBe(201)
    expect(first.body).toMatchObject({ created: 3, skipped: 0, payerMissing: 0 })
    const charges = (await listCharges(request, admin, '&period=course')) as unknown as CourseCharge[]
    expect(charges).toHaveLength(3)
    expect(new Set(charges.map((charge) => charge.personId))).toEqual(new Set([zosia, kuba, adam]))
    for (const charge of charges) {
      expect(charge).toMatchObject({
        sourceId: course,
        periodLabel: 'course',
        amount: 45000,
        dueDate: addDays(termStart, -1),
        status: 'open',
        course: { feeName: 'Pływanie — początkujący', sessionCount: 15, startsOn: termStart, endsOn: termEnd },
      })
    }
    const second = await issueCourseCharges(request, admin, course)
    expect(second.status, JSON.stringify(second.body)).toBe(201)
    expect(second.body).toMatchObject({ created: 0, skipped: 3 })
    const runs = await call<{ items?: GenerationRow[] }>(request, 'GET', '/api/payments/charge-generations', admin)
    expect(runs.body?.items?.filter((run) => run.kind === 'course')).toEqual([
      expect.objectContaining({ feeName: 'Pływanie — początkujący', created: 0 }),
      expect.objectContaining({ feeName: 'Pływanie — początkujący', created: 3 }),
    ])

    // A session the club cancels reduces no charge (REQ-CF06); the calendar now plans 14.
    const sessions = await listOccurrences(request, admin, `&activityId=${series.id}`)
    const firstSession = sessions.items[0]
    const cancelled = await cancelOccurrence(request, admin, firstSession.id, 'Basen zamknięty', firstSession.updatedAt)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    expect((await feeById(request, admin, course)).plannedSessions).toBe(14)
    for (const charge of (await listCharges(request, admin, '&period=course')) as unknown as CourseCharge[]) {
      expect(charge.amount).toBe(45000)
    }

    // The daily job: before the generation day it issues the course to Ola, who joined on the 1st (a course run in the
    // month), and on the generation day it still generates the month, which bills only the monthly fee.
    expect((await putPaymentsSettings(request, admin, { generationDay: 10 })).status).toBe(200)
    await addMembership(request, admin, { groupId: swim, personId: ola, role: 'participant', validFrom: `${month}-01` })
    const early = generateDueOn(club, `${month}-02`)
    expect(early.outcome).toMatchObject({ due: false, period: month, reason: 'before_day' })
    expect(early.courses).toMatchObject({ fees: 1, issued: 1, created: 1, failed: 0 })
    const onDay = generateDueOn(club, `${month}-10`)
    expect(onDay.outcome).toEqual({ due: true, period: month })
    expect(onDay.summary).toMatchObject({ period: month, created: 1 })
    expect(onDay.courses).toMatchObject({ issued: 0, created: 0 })
    const monthCharges = await listCharges(request, admin, `&period=${month}`)
    expect(monthCharges.map((charge) => charge.sourceId)).toEqual([monthly])
    const olaCourse = ((await listCharges(request, admin, '&period=course')) as unknown as CourseCharge[]).filter(
      (charge) => charge.personId === ola,
    )
    expect(olaCourse).toEqual([expect.objectContaining({ amount: 45000, dueDate: addDays(termStart, -1) })])

    const kinds = await withClient(async (client) => {
      const { rows } = await client.query<{ kind: string; fee_id: string | null }>(
        `select kind, fee_id from payments_charge_generations
          where organization_id = $1 and period = $2 and deleted_at is null order by kind`,
        [club.tenant.organizationId, month],
      )
      return rows
    })
    expect(kinds).toEqual([
      { kind: 'course', fee_id: course },
      { kind: 'period', fee_id: null },
    ])
  } finally {
    await club.cleanup()
  }
})
