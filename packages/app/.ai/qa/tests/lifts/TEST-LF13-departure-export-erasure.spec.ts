import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub, createSecondOrganization } from '../_fixtures/club'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { endGuardianship, guardianships } from '../_fixtures/people'
import { askForSeat, liftsClubFor, offerSeats, readyToLift, requestAction, sessionLifts } from '../_fixtures/lifts'

// TEST-LF13 (parent lifts spec REQ-LF13; #922): club B's administrator reads club A's session lifts as unknown (404;
// every route's probe is in the isolation inventory run by ISSUE-628); the person data export holds the subject's own
// offers, requests and acknowledgement and no other family's name; a departing driver's open offer is withdrawn and
// the request on it goes back to its guardian; the erasure deletes every lifts row of the person; the club data
// catalogue lists the four lifts tables (`club_core export-club` / `delete-club` refuse a missing one).
test.describe.configure({ timeout: 480_000 })

async function count(sql: string, params: unknown[]): Promise<number> {
  return withClient(async (client) => Number((await client.query<{ count: string }>(sql, params)).rows[0]?.count ?? 0))
}

test('TEST-LF13 lifts in isolation, departure, data export and erasure', async ({ request }) => {
  const club = await createClub(request, 'test-lf13-erasure')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    const admin = club.adminToken
    for (const member of [lifts.g1, lifts.adult]) await readyToLift(request, member.token, occurrence)
    const offer = await offerSeats(request, lifts.adult.token, {
      occurrenceId: occurrence,
      direction: 'to',
      seats: 2,
      pickupPlace: 'Parking Nowaków',
    })
    const ask = await askForSeat(request, lifts.g1.token, {
      occurrenceId: occurrence,
      direction: 'to',
      passengerPersonIds: [lifts.c1],
      targetOfferId: offer.body?.id,
    })
    const accepted = await requestAction(request, lifts.adult.token, String(ask.body?.id), 'accept', {
      updatedAt: ask.body?.updatedAt,
    })
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)

    // Club B: the same id answers like an unknown one.
    const clubB = await createSecondOrganization(request, club)
    const foreign = await sessionLifts(request, clubB.adminToken, occurrence)
    expect(foreign.status).toBe(404)

    // The data export of the driver: own offer with its place; G1's request appears without G1's name or place.
    const exported = documentOf(await exportPerson(request, admin, lifts.adult.personId))
    expect(section(exported, 'lifts_offers').rows).toEqual([
      expect.objectContaining({ id: offer.body?.id, pickupPlace: 'Parking Nowaków', status: 'open' }),
    ])
    expect(section(exported, 'lifts_notice_acknowledgements').rows).toHaveLength(1)
    expect(JSON.stringify(exported.sections.filter((entry) => entry.module === 'lifts'))).not.toContain('Brama szkoły')
    const guardianExport = documentOf(await exportPerson(request, admin, lifts.g1.personId))
    expect(section(guardianExport, 'lifts_requests').rows).toEqual([
      expect.objectContaining({ id: ask.body?.id, relation: 'requester', pickupPlace: 'Brama szkoły' }),
    ])

    // The driver leaves the club: the offer is withdrawn and G1's request is back with G1.
    const lastDay = calendarDate()
    const preview = await call<{ previewToken?: string }>(request, 'POST', '/api/people/departures/preview', admin, {
      data: { personIds: [lifts.adult.personId], lastDay },
    })
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', admin, {
      data: { personIds: [lifts.adult.personId], lastDay, previewToken: preview.body?.previewToken },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    const g1View = await sessionLifts(request, lifts.g1.token, occurrence)
    expect(g1View.body?.myLifts).toHaveLength(0)
    expect(g1View.body?.decisions).toEqual([
      expect.objectContaining({ requestId: ask.body?.id, kind: 'choose_driver' }),
    ])

    // The erasure of the child C1 (no account) deletes its passenger rows and G1's request it was the only passenger of.
    // C1's guardianship ended yesterday: nothing keeps the child's record.
    for (const link of (await guardianships(request, admin, `wardPersonId=${lifts.c1}`)).items) {
      const ended = await endGuardianship(request, admin, link.id, link.updatedAt, calendarDate(-1))
      expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    }
    const childPreview = await call<{ previewToken?: string }>(
      request,
      'POST',
      '/api/people/departures/preview',
      admin,
      {
        data: { personIds: [lifts.c1], lastDay },
      },
    )
    expect(childPreview.status, JSON.stringify(childPreview.body)).toBe(200)
    const childDeparted = await call(request, 'POST', '/api/people/departures', admin, {
      data: { personIds: [lifts.c1], lastDay, previewToken: childPreview.body?.previewToken },
    })
    expect(childDeparted.status, JSON.stringify(childDeparted.body)).toBe(200)
    const recorded = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', admin, {
      data: { subjectPersonId: lifts.c1, requesterKind: 'guardian', erasure: true, note: 'Pismo' },
    })
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(201)
    const person = await call<{ updatedAt?: string }>(request, 'GET', `/api/people/persons/${lifts.c1}`, admin)
    const anonymized = await call(request, 'POST', `/api/people/persons/${lifts.c1}/anonymize`, admin, {
      data: { requestId: String(recorded.body?.id), confirmLastName: 'Kowalska' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(person.body?.updatedAt) },
    })
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
    expect(await count('select count(*) from lifts_request_children where passenger_person_id = $1', [lifts.c1])).toBe(
      0,
    )
    expect(await count('select count(*) from lifts_requests where id = $1', [ask.body?.id])).toBe(0)
    // The departed driver's withdrawn offer stays until the purge.
    expect(
      await count('select count(*) from lifts_offers where driver_person_id = $1 and status = $2', [
        lifts.adult.personId,
        'withdrawn',
      ]),
    ).toBe(1)
  } finally {
    await club.cleanup()
  }
})
