import { expect, test } from '@playwright/test'
import { addDays, createActivity, weekdayOf } from '../_fixtures/activities'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  calendarDate,
  call,
  createClub,
  createPerson,
} from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup, createSeason } from '../_fixtures/groups'
import { createGuardianship } from '../_fixtures/people'
import {
  createDiscountRule,
  createFee,
  feeById,
  generate,
  issueCourseCharges,
  listCharges,
  periodFromNow,
  type ChargeItem,
} from '../_fixtures/payments'

// TEST-CF09 (course fees spec phase 1, REQ-CF10, DD-CF08, Q-CF09; #1489): monthly, one-off and per-session fees next to
// two course fees. Kuba plays in Żaki (monthly fee, a one-off camp) and leaves the swim group before the term, so the
// course does not charge him; his sisters Ola (who also swims per session) and Ela take the course, and their course
// charges carry no discount under the default sibling rule (monthly only). The month's generation bills exactly the same charges with and without the course fees (undone, the course
// fees deleted, generated again), Kuba's leaving the course group does not make him "moved", and the season rollover
// never offers a course fee.
test.describe.configure({ timeout: 300_000 })

type Key = Pick<ChargeItem, 'sourceId' | 'personId' | 'amount' | 'discountAmount' | 'periodLabel' | 'dueDate'>

function keysOf(charges: readonly ChargeItem[]): Key[] {
  return charges
    .filter((charge) => charge.status === 'open')
    .map(({ sourceId, personId, amount, discountAmount, periodLabel, dueDate }) => ({
      sourceId,
      personId,
      amount,
      discountAmount,
      periodLabel,
      dueDate,
    }))
    .sort((a, b) =>
      `${String(a.sourceId)}${String(a.personId)}`.localeCompare(`${String(b.sourceId)}${String(b.personId)}`),
    )
}

type Generation = { id: string; kind: string; period: string; updatedAt: string }

test('TEST-CF09 a course fee changes nothing in the monthly, one-off and per-session charges', async ({ request }) => {
  const club = await createClub(request, 'test-cf09')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const month = periodFromNow(1)
    const termStart = `${month}-15`
    const termEnd = addDays(termStart, 98)
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
    const pool = await createStructure(request, admin, 'sections', { name: 'Basen' })
    const pitch = await createStructure(request, admin, 'places', {
      name: 'Boisko A',
      kind: 'pitch',
      capacityGroups: 2,
    })
    const lane = await createStructure(request, admin, 'places', { name: 'Tor 1', kind: 'pool', capacityGroups: 2 })
    const season = await createSeason(request, admin, {
      name: `Sezon ${today}`,
      startsOn: addDays(today, -60),
      endsOn: addDays(today, 13),
    })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team', seasonId: season })
    const kids = await createGroup(request, admin, { sectionId: pool, name: 'Basen — dzieci', kind: 'class_group' })
    const swim = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — początkujący',
      kind: 'class_group',
    })
    await createActivity(request, admin, {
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
    await createActivity(request, admin, {
      groupId: kids,
      name: 'Basen — dzieci',
      type: 'training',
      placeId: lane,
      startsOn: `${month}-10`,
      startTime: '17:00',
      endTime: '18:00',
    })
    const { id: camp } = await createActivity(request, admin, {
      groupId: zaki,
      name: 'Obóz zimowy',
      type: 'camp',
      placeId: pitch,
      startsOn: `${month}-20`,
      startTime: '09:00',
      endTime: '17:00',
    })

    const anna = await createPerson(request, admin, {
      firstName: 'Anna',
      lastName: 'Lis',
      birthDate: birthDateTurning(41),
    })
    const ola = await createPerson(request, admin, {
      firstName: 'Ola',
      lastName: 'Lis',
      birthDate: birthDateTurning(11),
    })
    const kuba = await createPerson(request, admin, {
      firstName: 'Kuba',
      lastName: 'Lis',
      birthDate: birthDateTurning(8),
    })
    const ela = await createPerson(request, admin, {
      firstName: 'Ela',
      lastName: 'Lis',
      birthDate: birthDateTurning(6),
    })
    for (const ward of [ola, kuba, ela]) {
      await createGuardianship(request, admin, {
        guardianPersonId: anna,
        wardPersonId: ward,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: today,
      })
    }
    const since = addDays(today, -30)
    await addMembership(request, admin, { groupId: zaki, personId: kuba, role: 'participant', validFrom: since })
    await addMembership(request, admin, { groupId: kids, personId: ola, role: 'participant', validFrom: since })
    await addMembership(request, admin, { groupId: swim, personId: ola, role: 'participant', validFrom: since })
    await addMembership(request, admin, { groupId: swim, personId: ela, role: 'participant', validFrom: since })
    // Kuba leaves the swim group at the end of today, before the term.
    await addMembership(request, admin, {
      groupId: swim,
      personId: kuba,
      role: 'participant',
      validFrom: since,
      validTo: today,
    })

    await createFee(request, admin, {
      name: 'Żaki',
      groupId: zaki,
      period: 'monthly',
      amount: 15000,
      dueDay: 10,
      validFrom: addDays(today, -60),
    })
    await createFee(request, admin, {
      name: 'Basen — dzieci',
      groupId: kids,
      period: 'per_occurrence',
      amount: 2000,
      dueDay: 5,
      validFrom: today,
    })
    await createFee(request, admin, {
      name: 'Obóz zimowy',
      activityId: camp,
      period: 'one_off',
      amount: 90000,
      dueDay: 1,
      validFrom: today,
    })
    const course = {
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
    }
    const swimCourse = await createFee(request, admin, { ...course, name: 'Pływanie — początkujący', groupId: swim })
    // A course on the season's team, running past the season's end: the rollover never offers it.
    const keeperCourse = await createFee(request, admin, {
      ...course,
      name: 'Kurs bramkarski',
      groupId: zaki,
      sessionCount: 10,
      validFrom: addDays(today, -7),
      validTo: addDays(today, 90),
    })
    await createDiscountRule(request, admin, { name: 'Rodzeństwo', kind: 'sibling', percent: 30, validFrom: since })

    // Ola and Ela take the course, Kuba (gone before the term) does not; the default sibling rule (monthly only)
    // discounts neither sister.
    const issued = await issueCourseCharges(request, admin, swimCourse)
    expect(issued.status, JSON.stringify(issued.body)).toBe(201)
    expect(issued.body).toMatchObject({ created: 2 })
    const courseCharges = await listCharges(request, admin, '&period=course')
    expect(courseCharges.map((charge) => charge.personId).sort()).toEqual([ola, ela].sort())
    expect(courseCharges.map((charge) => charge.discountAmount)).toEqual([0, 0])

    // The month with the course fees.
    const withCourses = await generate(request, admin, month)
    expect(withCourses.status, JSON.stringify(withCourses.body)).toBe(200)
    expect(withCourses.body).toMatchObject({ created: 3, skipped: 0 })
    const first = keysOf([
      ...(await listCharges(request, admin, `&period=${month}`)),
      ...(await listCharges(request, admin, '&period=one_off')),
    ])
    // Kuba left the course group but is not "moved": his Żaki fee is billed.
    expect(
      first
        .filter((key) => key.personId === kuba)
        .map((key) => key.periodLabel)
        .sort(),
    ).toEqual([month, 'one_off'])
    expect(first.every((key) => key.sourceId !== swimCourse && key.sourceId !== keeperCourse)).toBe(true)

    // The rollover never offers a course fee.
    const rollover = await call<{ candidates?: { recordId: string }[] }>(
      request,
      'POST',
      '/api/groups/seasons/rollover/preview',
      admin,
      {
        data: {
          fromSeasonId: season,
          season: { name: `Sezon nowy ${today}`, startsOn: addDays(today, 14), endsOn: addDays(today, 379) },
          groups: [],
          records: [],
        },
      },
    )
    expect(rollover.status, JSON.stringify(rollover.body)).toBe(200)
    const candidates = (rollover.body?.candidates ?? []).map((candidate) => candidate.recordId)
    expect(candidates).not.toContain(keeperCourse)
    expect(candidates.length).toBeGreaterThan(0)

    // The same month without the course fees: undo it, delete both course fees, generate again.
    const runs = await call<{ items?: Generation[] }>(request, 'GET', '/api/payments/charge-generations', admin)
    const monthRun = runs.body?.items?.find((run) => run.kind === 'period' && run.period === month)
    if (!monthRun) throw new Error('[internal] the month generation is not listed')
    const undone = await call(request, 'POST', `/api/payments/charge-generations/${monthRun.id}/undo`, admin, {
      data: {},
      headers: { [OPTIMISTIC_LOCK_HEADER]: monthRun.updatedAt },
    })
    expect(undone.status, JSON.stringify(undone.body)).toBe(200)
    for (const fee of [swimCourse, keeperCourse]) {
      const row = await feeById(request, admin, fee)
      const deleted = await call(request, 'DELETE', `/api/payments/fees?id=${fee}`, admin, {
        headers: { [OPTIMISTIC_LOCK_HEADER]: String(row.updatedAt) },
      })
      expect(deleted.status, JSON.stringify(deleted.body)).toBe(200)
    }
    const without = await generate(request, admin, month)
    expect(without.body).toMatchObject({ created: 3, skipped: 0 })
    const second = keysOf([
      ...(await listCharges(request, admin, `&period=${month}`)),
      ...(await listCharges(request, admin, '&period=one_off')),
    ])
    expect(second).toEqual(first)
  } finally {
    await club.cleanup()
  }
})
