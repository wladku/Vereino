import { expect, test } from '@playwright/test'
import { addDays, createActivity, weekdayOf } from '../_fixtures/activities'
import { birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { createGuardianship } from '../_fixtures/people'
import {
  chargeOf,
  createFee,
  generateDueOn,
  issueCourseCharges,
  listCharges,
  periodFromNow,
} from '../_fixtures/payments'

// TEST-CF02 (course fees spec phase 1, REQ-CF03, DD-CF04, J-CF03; #1489): a swim group with 15 weekly sessions and two
// course fees of 450.00 zł on it — one pro rata for late joiners (the default), one `full`. Zosia is on the roster at
// the term start and pays 450.00 on both. Kuba joins after five sessions: the daily job on his first day charges him
// 450.00 × 10 / 15 = 300.00 on the pro rata fee and 450.00 on the `full` fee, due 7 days later (the fee's due date has
// passed). A second group's course has no session left when Ola joins: she is not charged, even under `full`.
test.describe.configure({ timeout: 300_000 })

test('TEST-CF02 a late joiner pays pro rata by the sessions left, or in full; none left, no charge', async ({
  request,
}) => {
  const club = await createClub(request, 'test-cf02')
  try {
    const admin = club.adminToken
    const today = calendarDate()
    const termStart = `${periodFromNow(1)}-15`
    const termEnd = addDays(termStart, 14 * 7)
    const joined = addDays(termStart, 5 * 7)
    const pool = await createStructure(request, admin, 'sections', { name: 'Basen' })
    const lane = await createStructure(request, admin, 'places', { name: 'Tor 1', kind: 'pool', capacityGroups: 2 })
    const beginners = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — początkujący',
      kind: 'class_group',
    })
    const advanced = await createGroup(request, admin, {
      sectionId: pool,
      name: 'Pływanie — zaawansowani',
      kind: 'class_group',
    })
    await createActivity(request, admin, {
      groupId: beginners,
      name: 'Pływanie — początkujący',
      type: 'training',
      placeId: lane,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(termStart)}`,
      startsOn: termStart,
      endsOn: termEnd,
      startTime: '16:00',
      endTime: '17:00',
    })
    // Three sessions in the first three weeks; the term runs two weeks longer.
    await createActivity(request, admin, {
      groupId: advanced,
      name: 'Pływanie — zaawansowani',
      type: 'training',
      placeId: lane,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(termStart)}`,
      startsOn: termStart,
      endsOn: addDays(termStart, 14),
      startTime: '17:00',
      endTime: '18:00',
    })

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
      birthDate: birthDateTurning(11),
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
    await addMembership(request, admin, { groupId: beginners, personId: zosia, role: 'participant', validFrom: today })
    await addMembership(request, admin, { groupId: beginners, personId: kuba, role: 'participant', validFrom: joined })
    await addMembership(request, admin, {
      groupId: advanced,
      personId: ola,
      role: 'participant',
      validFrom: addDays(termStart, 21),
    })

    const course = {
      period: 'course',
      amount: 45000,
      dueDay: 1,
      sessionCount: 15,
      validFrom: termStart,
      validTo: termEnd,
    }
    const proRata = await createFee(request, admin, {
      ...course,
      name: 'Kurs — raty proporcjonalne',
      groupId: beginners,
    })
    const full = await createFee(request, admin, {
      ...course,
      name: 'Kurs — pełna cena',
      groupId: beginners,
      lateJoinRule: 'full',
    })
    const shortCourse = await createFee(request, admin, {
      ...course,
      name: 'Kurs zaawansowany',
      groupId: advanced,
      sessionCount: 3,
      validTo: addDays(termStart, 28),
      lateJoinRule: 'full',
    })

    // Before the term: only Zosia is on the roster.
    for (const fee of [proRata, full]) {
      const issued = await issueCourseCharges(request, admin, fee)
      expect(issued.status, JSON.stringify(issued.body)).toBe(201)
      expect(issued.body).toMatchObject({ created: 1, skipped: 0 })
    }
    let charges = await listCharges(request, admin, '&period=course')
    expect(chargeOf(charges, zosia, proRata)).toMatchObject({ amount: 45000, dueDate: addDays(termStart, -1) })
    expect(chargeOf(charges, zosia, full)).toMatchObject({ amount: 45000 })

    // Ola joins the advanced group after its last session: no charge, even under `full`.
    const late = generateDueOn(club, addDays(termStart, 21))
    expect(late.courses).toMatchObject({ fees: 3, issued: 0, created: 0, failed: 0 })
    expect(charges.filter((charge) => charge.sourceId === shortCourse)).toHaveLength(0)
    expect((await listCharges(request, admin, '&period=course')).filter((c) => c.personId === ola)).toHaveLength(0)

    // Kuba's first day (the advanced course's term has ended): the daily job charges him by the sessions left.
    const onJoin = generateDueOn(club, joined)
    expect(onJoin.courses).toMatchObject({ fees: 2, issued: 2, created: 2, failed: 0 })
    charges = await listCharges(request, admin, '&period=course')
    expect(chargeOf(charges, kuba, proRata)).toMatchObject({
      amount: 30000,
      payerPersonId: anna,
      dueDate: addDays(joined, 7),
    })
    expect(chargeOf(charges, kuba, full)).toMatchObject({ amount: 45000, dueDate: addDays(joined, 7) })
  } finally {
    await club.cleanup()
  }
})
