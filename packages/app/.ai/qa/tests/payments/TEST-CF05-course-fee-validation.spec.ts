import { expect, test } from '@playwright/test'
import { addDays, createActivity } from '../_fixtures/activities'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { createGroup } from '../_fixtures/groups'
import { courseOverview, createFee, feeById, issueCourseCharges, periodFromNow, postFee } from '../_fixtures/payments'

// TEST-CF05 (course fees spec phase 1, REQ-CF01; #1489): a course fee is refused with 422 `course_fee_invalid` naming
// the field — an activity target, no term end, 0 sessions, a due date after the term end — on create and on update;
// a monthly fee and a course issue of a monthly fee (422 `course_fee_not_issuable`) behave as before. Phase 3 (#1491,
// REQ-CF08): instalments are refused with 422 `course_instalments_invalid` naming the broken rule — one instalment,
// thirteen, a zero amount, a sum other than the price, dates out of order, a date after the term — on create and when
// a price change no longer matches them; the course overview of a monthly fee answers 422 `course_fee_not_course`.
test.describe.configure({ timeout: 180_000 })

type Coded = { code?: string; field?: string; problem?: string; error?: string }

test('TEST-CF05 an incomplete course fee is refused at its field', async ({ request }) => {
  const club = await createClub(request, 'test-cf05')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const termStart = `${periodFromNow(1)}-15`
    const termEnd = addDays(termStart, 98)
    const pool = await createStructure(request, admin, 'sections', { name: 'Basen' })
    const lane = await createStructure(request, admin, 'places', { name: 'Tor 1', kind: 'pool', capacityGroups: 1 })
    const swim = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — początkujący',
      kind: 'class_group',
    })
    const { id: activity } = await createActivity(request, admin, {
      groupId: swim,
      name: 'Pływanie',
      type: 'training',
      placeId: lane,
      startsOn: termStart,
      startTime: '16:00',
      endTime: '17:00',
    })
    const course = {
      name: 'Pływanie — początkujący',
      groupId: swim,
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
    }
    const refused = async (data: Record<string, unknown>, field: string) => {
      const result = await postFee(request, admin, data)
      expect(result.status, JSON.stringify(result.body)).toBe(422)
      expect(result.body as Coded).toMatchObject({ code: 'course_fee_invalid', field })
    }
    await refused({ ...course, groupId: null, activityId: activity }, 'groupId')
    await refused({ ...course, validTo: null }, 'validTo')
    await refused({ ...course, sessionCount: 0 }, 'sessionCount')
    await refused({ ...course, sessionCount: 201 }, 'sessionCount')
    await refused({ ...course, dueOn: addDays(termEnd, 1) }, 'dueOn')

    // A valid course; an update that breaks it is refused the same way.
    const fee = await createFee(request, admin, { ...course, dueOn: termStart })
    const row = await feeById(request, admin, fee)
    expect(row).toMatchObject({ dueOn: termStart, lateJoinRule: 'pro_rata_sessions' })
    const broken = await call<Coded>(request, 'PUT', '/api/payments/fees', admin, {
      data: { id: fee, sessionCount: 0 },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(row.updatedAt) },
    })
    expect(broken.status, JSON.stringify(broken.body)).toBe(422)
    expect(broken.body).toMatchObject({ code: 'course_fee_invalid', field: 'sessionCount' })

    // Instalments (phase 3): each broken rule is named.
    const parts = [
      { dueOn: addDays(termStart, -1), amount: 15000 },
      { dueOn: addDays(termStart, 27), amount: 15000 },
      { dueOn: addDays(termStart, 55), amount: 15000 },
    ]
    const refusedInstalments = async (instalments: unknown[], problem: string, amount = 45000) => {
      const result = await postFee(request, admin, { ...course, amount, instalments })
      expect(result.status, JSON.stringify(result.body)).toBe(422)
      expect(result.body as Coded).toMatchObject({ code: 'course_instalments_invalid', field: 'instalments', problem })
    }
    await refusedInstalments([{ ...parts[0], amount: 45000 }], 'count')
    await refusedInstalments(
      Array.from({ length: 13 }, (_, index) => ({ dueOn: addDays(termStart, index), amount: 100 })),
      'count',
      1300,
    )
    await refusedInstalments([parts[0], parts[1], { ...parts[2], amount: 0 }], 'amount', 30000)
    await refusedInstalments([parts[0], parts[1], { ...parts[2], amount: 14999 }], 'sum')
    await refusedInstalments([parts[1], parts[0], parts[2]], 'order')
    await refusedInstalments([parts[0], parts[1], { ...parts[2], dueOn: addDays(termEnd, 1) }], 'afterTerm')
    const split = await createFee(request, admin, { ...course, dueOn: termStart, instalments: parts })
    const splitRow = await feeById(request, admin, split)
    expect(splitRow).toMatchObject({ dueOn: null, instalments: parts, dueDay: Number(parts[0].dueOn.slice(8, 10)) })
    const repriced = await call<Coded>(request, 'PUT', '/api/payments/fees', admin, {
      data: { id: split, amount: 50000 },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(splitRow.updatedAt) },
    })
    expect(repriced.status, JSON.stringify(repriced.body)).toBe(422)
    expect(repriced.body).toMatchObject({ code: 'course_instalments_invalid', problem: 'sum' })

    // Another period stores no course field, and its course issue is refused.
    const monthly = await createFee(request, admin, {
      name: 'Basen',
      groupId: swim,
      period: 'monthly',
      amount: 12000,
      dueDay: 10,
      sessionCount: 15,
      dueOn: today,
      lateJoinRule: 'full',
      validFrom: today,
    })
    expect(await feeById(request, admin, monthly)).toMatchObject({
      period: 'monthly',
      sessionCount: null,
      dueOn: null,
      lateJoinRule: null,
      dueDay: 10,
    })
    const notCourse = await issueCourseCharges(request, admin, monthly)
    expect(notCourse.status, JSON.stringify(notCourse.body)).toBe(422)
    expect(notCourse.body).toMatchObject({ code: 'course_fee_not_issuable' })
    const unknown = await issueCourseCharges(request, admin, '00000000-0000-4000-8000-000000000000')
    expect(unknown.status, JSON.stringify(unknown.body)).toBe(404)
    const monthlyOverview = await courseOverview(request, admin, monthly)
    expect(monthlyOverview.status, JSON.stringify(monthlyOverview.body)).toBe(422)
    expect(monthlyOverview.body).toMatchObject({ code: 'course_fee_not_course' })
    const unknownOverview = await courseOverview(request, admin, '00000000-0000-4000-8000-000000000000')
    expect(unknownOverview.status, JSON.stringify(unknownOverview.body)).toBe(404)
  } finally {
    await club.cleanup()
  }
})
