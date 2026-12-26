import { expect, test } from '@playwright/test'
import {
  addDays,
  cancelOccurrence,
  createActivity,
  listOccurrences,
  nextWeekday,
  zoneInstant,
} from '../_fixtures/activities'
import {
  birthDateTurning,
  calendarDate,
  call,
  createAccount,
  createClub,
  createPerson,
  signInAs,
  testEmailFor,
} from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import {
  cancelInternalBooking,
  phoneRental,
  postInternalBooking,
  postRental,
  postZoneRule,
  rentalPitch,
} from '../_fixtures/facilities'
import { addMembership, createGroup } from '../_fixtures/groups'
import { cancelCharge, getCharge, listCharges, recordPayment, reversePayment } from '../_fixtures/payments'
import { createGuardianship } from '../_fixtures/people'
import { flatCounts, usageCountsThroughContributors } from '../_fixtures/usage-counts'

// Issue #1951: the adoption counts of the usage metric catalogue, read through every `clubUsageCounts.<module>`
// contributor the way the usage statistics' daily club job reads them. In club A, against a baseline taken before:
// - staff: a new coach membership adds one person (`adoption.staff.*`);
// - participants: a person whose first membership starts today is added; one who already took part yesterday is not;
// - guardians: a guardian whose account is created and set up today counts in both keys; one without an account not;
// - groups, places, bookings (a rental, an internal booking, a cancelled one left out), sessions (on a future day only:
//   the total ends with the club day asked), charges (a cancelled one left out; the rental's charge counts), payments
//   (a reversed one left out);
// - yesterday's counts hold none of today's records; a non-rolling run returns only the `.added` and event keys.
// Club B's group never reaches club A's counts, and club B's counts hold only its own records.
test.describe.configure({ timeout: 600_000 })

const ADDED_KEYS = [
  'adoption.staff.added',
  'adoption.participants.added',
  'adoption.guardians_with_account.added',
  'adoption.groups.added',
  'adoption.places.added',
  'adoption.bookings.added',
]
const TOTAL_KEYS = [
  'adoption.staff.total',
  'adoption.participants.total',
  'adoption.guardians_with_account.total',
  'adoption.groups.total',
  'adoption.sessions.total',
  'adoption.places.total',
  'adoption.bookings.total',
  'adoption.charges.total',
  'adoption.payments.total',
]

test('ISSUE-1951 the adoption counts count each record once, in its club and club day', async ({ request }) => {
  test.setTimeout(600_000)
  const clubA = await createClub(request, 'issue-1951-club-a')
  try {
    const clubB = await createClub(request, 'issue-1951-club-b')
    try {
      const scopeA = { tenantId: clubA.tenant.tenantId, organizationId: clubA.tenant.organizationId }
      const scopeB = { tenantId: clubB.tenant.tenantId, organizationId: clubB.tenant.organizationId }
      const admin = clubA.adminToken
      const today = calendarDate()
      const yesterday = addDays(today, -1)
      const [baseline] = usageCountsThroughContributors([{ ...scopeA, day: today, rolling: true }]).map(flatCounts)
      for (const key of [...ADDED_KEYS, ...TOTAL_KEYS]) expect(baseline[key], key).toEqual(expect.any(Number))

      // Groups and a place (the rental pitch with its two teams), a hall for an internal booking.
      const setup = await rentalPitch(request, clubA)
      const hall = await createStructure(request, admin, 'places', { name: 'Salka', kind: 'hall' })

      // Staff: a coach of Żaki from today.
      const coach = await createPerson(request, admin, {
        firstName: 'Celina',
        lastName: 'Trener',
        birthDate: birthDateTurning(30),
      })
      await addMembership(request, admin, { groupId: setup.zaki, personId: coach, role: 'coach', validFrom: today })

      // Participants: Piotr's first membership starts today; Ola has taken part since yesterday.
      const piotr = await createPerson(request, admin, {
        firstName: 'Piotr',
        lastName: 'Nowy',
        birthDate: birthDateTurning(9),
      })
      const ola = await createPerson(request, admin, {
        firstName: 'Ola',
        lastName: 'Stara',
        birthDate: birthDateTurning(9),
      })
      await addMembership(request, admin, {
        groupId: setup.orliki,
        personId: piotr,
        role: 'participant',
        validFrom: today,
      })
      await addMembership(request, admin, {
        groupId: setup.zaki,
        personId: ola,
        role: 'participant',
        validFrom: yesterday,
      })
      await addMembership(request, admin, {
        groupId: setup.orliki,
        personId: ola,
        role: 'participant',
        validFrom: today,
      })

      // Guardians: Gosia (Piotr) gets an active account today; Olek (Ola) has no account.
      const guardian = async (firstName: string, wardPersonId: string) => {
        const personId = await createPerson(request, admin, {
          firstName,
          lastName: 'Rodzic',
          birthDate: birthDateTurning(40),
        })
        await createGuardianship(request, admin, {
          guardianPersonId: personId,
          wardPersonId,
          relation: 'parent',
          isPrimaryPayer: true,
          consents: { regulations: true },
          validFrom: today,
        })
        return personId
      }
      const gosia = await guardian('Gosia', piotr)
      await guardian('Olek', ola)
      const gosiaEmail = testEmailFor('Gosia')
      const account = await createAccount(request, admin, gosia, gosiaEmail)
      expect(account.status, JSON.stringify(account.body)).toBe(201)
      const gosiaUser = String(account.body?.userId)
      clubA.extraUserIds.push(gosiaUser)
      await signInAs(request, clubA, gosiaUser, gosiaEmail)

      // Bookings: a phone rental, an internal booking and a cancelled internal booking.
      const rentalDay = nextWeekday(addDays(today, 7), 'WE')
      const rental = await postRental(
        request,
        admin,
        phoneRental(setup.pitch, setup.neighbours, zoneInstant(rentalDay, '08:00')),
      )
      expect(rental.status, JSON.stringify(rental.body)).toBe(201)
      const zone = await postZoneRule(request, admin, {
        placeId: hall,
        weekdays: [2],
        timeFrom: '16:00',
        timeTo: '22:00',
        zone: 'public_free',
        priority: 1,
        validFrom: today,
      })
      expect(zone.status, JSON.stringify(zone.body)).toBe(201)
      const tuesday = nextWeekday(addDays(today, 7), 'TU')
      const booking = (from: string, to: string) =>
        postInternalBooking(request, admin, {
          placeId: hall,
          startsAt: zoneInstant(tuesday, from),
          endsAt: zoneInstant(tuesday, to),
          sectionId: setup.academy,
          purpose: `Szkolenie ${from}`,
        })
      const kept = await booking('16:00', '17:00')
      expect(kept.status, JSON.stringify(kept.body)).toBe(201)
      const dropped = await booking('18:00', '19:00')
      expect(dropped.status, JSON.stringify(dropped.body)).toBe(201)
      const cancelled = await cancelInternalBooking(request, admin, String(dropped.body?.id), dropped.body?.updatedAt)
      expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)

      // Sessions: two one-off trainings on a future Wednesday, one of them cancelled.
      const sessionDay = nextWeekday(addDays(today, 14), 'WE')
      const oneOff = (startTime: string, endTime: string) =>
        createActivity(request, admin, {
          groupId: setup.zaki,
          name: `Trening ${startTime}`,
          type: 'training',
          placeId: setup.pitch,
          startsOn: sessionDay,
          startTime,
          endTime,
        })
      await oneOff('16:00', '17:30')
      const toCancel = await oneOff('17:30', '19:00')
      const [session] = (await listOccurrences(request, admin, `&activityId=${toCancel.id}`)).items
      expect(session?.id).toBeTruthy()
      const cancelledSession = await cancelOccurrence(request, admin, session.id, 'Deszcz', session.updatedAt)
      expect(cancelledSession.status, JSON.stringify(cancelledSession.body)).toBe(200)

      // Charges and payments: one charge cancelled; on the other a reversed transfer and a kept one.
      const addCharge = async (description: string) => {
        const created = await call<{ chargeId?: string }>(request, 'POST', '/api/payments/charges', admin, {
          data: { personId: piotr, description, amount: 10_000, dueDate: calendarDate(7) },
        })
        expect(created.status, JSON.stringify(created.body)).toBe(201)
        return String(created.body?.chargeId)
      }
      const paidCharge = await addCharge('Składka')
      const cancelledCharge = await addCharge('Pomyłka')
      const cancelledResult = await cancelCharge(
        request,
        admin,
        cancelledCharge,
        (await getCharge(request, admin, cancelledCharge)).updatedAt,
        { reason: 'Pomyłka' },
      )
      expect(cancelledResult.status, JSON.stringify(cancelledResult.body)).toBe(200)
      const pay = async (amount: number) => {
        const result = await recordPayment(
          request,
          admin,
          paidCharge,
          (await getCharge(request, admin, paidCharge)).updatedAt,
          {
            amount,
            method: 'transfer',
            paidOn: today,
            reference: 'Przelew',
          },
        )
        expect(result.status, JSON.stringify(result.body)).toBe(201)
        return String(result.body?.paymentId)
      }
      const reversed = await pay(4_000)
      const reversal = await reversePayment(
        request,
        admin,
        reversed,
        (await getCharge(request, admin, paidCharge)).updatedAt,
        {
          reason: 'Zły tytuł',
        },
      )
      expect(reversal.status, JSON.stringify(reversal.body)).toBe(201)
      await pay(6_000)

      const liveCharges = (await listCharges(request, admin, '')).filter(
        (charge) => charge.status !== 'cancelled',
      ).length
      expect(liveCharges).toBeGreaterThanOrEqual(1)

      // Club B: one group of its own.
      const sectionB = await createStructure(request, clubB.adminToken, 'sections', { name: 'Sekcja B' })
      await createGroup(request, clubB.adminToken, { sectionId: sectionB, name: 'Drużyna B', kind: 'class_group' })

      const [aToday, aEvents, aYesterday, aSessionDay, bToday] = usageCountsThroughContributors([
        { ...scopeA, day: today, rolling: true },
        { ...scopeA, day: today, rolling: false },
        { ...scopeA, day: yesterday, rolling: true },
        { ...scopeA, day: sessionDay, rolling: true },
        { ...scopeB, day: today, rolling: true },
      ])
      expect(aToday.groups).not.toBeNull()
      expect(aToday.facilities).not.toBeNull()
      const a = flatCounts(aToday)
      for (const [key, value] of Object.entries(a)) {
        expect(Number.isInteger(value) && value >= 0, `${key}=${String(value)}`).toBe(true)
      }

      expect({
        staffAdded: a['adoption.staff.added'] - baseline['adoption.staff.added'],
        staffTotal: a['adoption.staff.total'] - baseline['adoption.staff.total'],
        participantsAdded: a['adoption.participants.added'] - baseline['adoption.participants.added'],
        participantsTotal: a['adoption.participants.total'] - baseline['adoption.participants.total'],
        guardiansAdded: a['adoption.guardians_with_account.added'] - baseline['adoption.guardians_with_account.added'],
        guardiansTotal: a['adoption.guardians_with_account.total'] - baseline['adoption.guardians_with_account.total'],
        groupsAdded: a['adoption.groups.added'] - baseline['adoption.groups.added'],
        groupsTotal: a['adoption.groups.total'] - baseline['adoption.groups.total'],
        placesAdded: a['adoption.places.added'] - baseline['adoption.places.added'],
        placesTotal: a['adoption.places.total'] - baseline['adoption.places.total'],
        bookingsAdded: a['adoption.bookings.added'] - baseline['adoption.bookings.added'],
        bookingsTotal: a['adoption.bookings.total'] - baseline['adoption.bookings.total'],
        sessionsTotal: a['adoption.sessions.total'] - baseline['adoption.sessions.total'],
        chargesTotal: a['adoption.charges.total'] - baseline['adoption.charges.total'],
        paymentsTotal: a['adoption.payments.total'] - baseline['adoption.payments.total'],
      }).toEqual({
        staffAdded: 1,
        staffTotal: 1,
        participantsAdded: 1,
        participantsTotal: 2,
        guardiansAdded: 1,
        guardiansTotal: 1,
        groupsAdded: 2,
        groupsTotal: 2,
        placesAdded: 2,
        placesTotal: 2,
        bookingsAdded: 2,
        bookingsTotal: 2,
        sessionsTotal: 0,
        // The rental's own charge counts as well: every charge of the club not cancelled.
        chargesTotal: liveCharges,
        paymentsTotal: 1,
      })

      // A non-rolling run: the day's additions and events only, the same values; no total.
      const events = flatCounts(aEvents)
      for (const key of ADDED_KEYS) expect(events[key], key).toBe(a[key])
      for (const key of TOTAL_KEYS) expect(events[key], key).toBeUndefined()
      expect(events['charges.issued']).toBe(a['charges.issued'])

      // Yesterday: only Ola had started; none of today's records counts.
      const y = flatCounts(aYesterday)
      expect(y['adoption.participants.total']).toBe(1)
      expect(y['adoption.participants.added']).toBe(1)
      for (const key of [
        'adoption.groups.total',
        'adoption.groups.added',
        'adoption.places.total',
        'adoption.places.added',
        'adoption.bookings.total',
        'adoption.bookings.added',
        'adoption.charges.total',
        'adoption.payments.total',
        'adoption.guardians_with_account.added',
        'adoption.guardians_with_account.total',
      ]) {
        expect(y[key], key).toBe(0)
      }

      // The session day: the held session counts, the cancelled one does not.
      const s = flatCounts(aSessionDay)
      expect(s['adoption.sessions.total'] - baseline['adoption.sessions.total']).toBe(1)

      // Club B: its own group only; club A's records never reach it.
      const b = flatCounts(bToday)
      expect({
        groupsTotal: b['adoption.groups.total'],
        groupsAdded: b['adoption.groups.added'],
        participants: b['adoption.participants.total'],
        guardians: b['adoption.guardians_with_account.total'],
        places: b['adoption.places.total'],
        bookings: b['adoption.bookings.total'],
        sessions: b['adoption.sessions.total'],
        charges: b['adoption.charges.total'],
        payments: b['adoption.payments.total'],
      }).toEqual({
        groupsTotal: 1,
        groupsAdded: 1,
        participants: 0,
        guardians: 0,
        places: 0,
        bookings: 0,
        sessions: 0,
        charges: 0,
        payments: 0,
      })
    } finally {
      await clubB.cleanup()
    }
  } finally {
    await clubA.cleanup()
  }
})
