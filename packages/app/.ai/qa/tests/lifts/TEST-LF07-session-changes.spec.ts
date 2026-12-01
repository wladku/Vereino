import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { cancelOccurrence, getOccurrence, moveOccurrence, safeDay, zoneInstant } from '../_fixtures/activities'
import { createClub, mercato } from '../_fixtures/club'
import {
  askForSeat,
  createMatch,
  liftNoticeHref,
  liftNotices,
  liftsClubFor,
  offerSeats,
  readyToLift,
  requestAction,
  sessionLifts,
  type LiftsClub,
} from '../_fixtures/lifts'

// TEST-LF07 (parent lifts spec REQ-LF07, LF-D07, Q-LF09; #922): agreed lifts on sessions S1, S2 and S3. S1 starts
// (its start is put in the past), so every write answers 409 `lifts_session_closed`; S2 is cancelled, so its lifts are
// cancelled and both sides are notified; S3 moves, so its lift is flagged until both sides confirm; the daily job
// deletes S1's rows once it ended more than 30 days ago.
test.describe.configure({ timeout: 480_000 })

async function agreedLift(request: APIRequestContext, lifts: LiftsClub, occurrenceId: string) {
  const offer = await offerSeats(request, lifts.g3.token, { occurrenceId, direction: 'to', seats: 2 })
  expect(offer.status, JSON.stringify(offer.body)).toBe(201)
  const ask = await askForSeat(request, lifts.g1.token, {
    occurrenceId,
    direction: 'to',
    passengerPersonIds: [lifts.c1],
    targetOfferId: offer.body?.id,
  })
  expect(ask.status, JSON.stringify(ask.body)).toBe(201)
  const accepted = await requestAction(request, lifts.g3.token, String(ask.body?.id), 'accept', {
    updatedAt: ask.body?.updatedAt,
  })
  expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
  return { offerId: String(offer.body?.id), requestId: String(ask.body?.id) }
}

async function rowsOf(occurrenceId: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      `select (select count(*) from lifts_offers where occurrence_id = $1) + (select count(*) from lifts_requests where occurrence_id = $1) as count`,
      [occurrenceId],
    )
    return Number(result.rows[0]?.count ?? 0)
  })
}

test('TEST-LF07 lifts close at the start, follow a cancel or a move, and are purged after 30 days', async ({
  request,
}) => {
  const club = await createClub(request, 'test-lf07-session-changes')
  try {
    const lifts = await liftsClubFor(request, club)
    const s1 = lifts.occurrence
    const base = { groupId: lifts.zaki, placeId: lifts.place, coachPersonId: lifts.coach.personId }
    const s2 = (await createMatch(request, club, { ...base, day: safeDay(undefined, 6), name: 'Mecz 2' })).occurrence
    const s3Day = safeDay(undefined, 8)
    const s3 = (await createMatch(request, club, { ...base, day: s3Day, name: 'Mecz 3' })).occurrence
    await readyToLift(request, lifts.g1.token, s1)
    await readyToLift(request, lifts.g3.token, s1)
    await agreedLift(request, lifts, s1)
    const lift2 = await agreedLift(request, lifts, s2)
    const lift3 = await agreedLift(request, lifts, s3)

    // S1 started: writes are refused, the view says closed.
    await withClient((client) =>
      client.query(
        `update activities_occurrences set start_at = now() - interval '10 minutes', end_at = now() + interval '80 minutes' where id = $1`,
        [s1],
      ),
    )
    const closed = await offerSeats(request, lifts.g1.token, { occurrenceId: s1, direction: 'from', seats: 1 })
    expect(closed.status).toBe(409)
    expect(closed.body?.code).toBe('lifts_session_closed')
    expect((await sessionLifts(request, lifts.g1.token, s1)).body?.session).toMatchObject({ closed: true })

    // S2 cancelled: its lift is cancelled.
    const s2Row = await getOccurrence(request, club.adminToken, s2)
    const cancelled = await cancelOccurrence(request, club.adminToken, s2, 'Boisko zamknięte', s2Row.body?.updatedAt)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    await expect
      .poll(async () => (await sessionLifts(request, lifts.g1.token, s2)).body?.myLifts.length, { timeout: 30_000 })
      .toBe(0)
    const s2Status = await withClient(async (client) => {
      const result = await client.query<{ status: string }>('select status from lifts_requests where id = $1', [
        lift2.requestId,
      ])
      return result.rows[0]?.status
    })
    expect(s2Status).toBe('cancelled')

    // S3 moved: flagged on both sides until both confirm.
    const s3Row = await getOccurrence(request, club.adminToken, s3)
    const moved = await moveOccurrence(
      request,
      club.adminToken,
      s3,
      { startAt: zoneInstant(s3Day, '17:00'), endAt: zoneInstant(s3Day, '18:30') },
      s3Row.body?.updatedAt,
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    await expect
      .poll(async () => (await sessionLifts(request, lifts.g1.token, s3)).body?.myLifts[0]?.needsConfirmation, {
        timeout: 30_000,
      })
      .toBe(true)
    for (const member of [lifts.g1, lifts.g3]) {
      const view = await sessionLifts(request, member.token, s3)
      const lift = view.body?.myLifts[0]
      expect(lift?.myConfirmationNeeded).toBe(true)
      const confirmed = await requestAction(request, member.token, lift3.requestId, 'confirm', {
        updatedAt: lift?.updatedAt,
      })
      expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
    }
    expect((await sessionLifts(request, lifts.g1.token, s3)).body?.myLifts[0]?.needsConfirmation).toBe(false)

    // The cancel and the move notices link to the session they are about (#980).
    for (const member of [lifts.g1, lifts.g3]) {
      await expect
        .poll(
          async () => (await liftNotices(request, member, [s1, s2, s3])).map((n) => `${n.type} ${String(n.linkHref)}`),
          {
            timeout: 30_000,
          },
        )
        .toEqual(
          expect.arrayContaining([
            `lifts.session_cancelled ${liftNoticeHref(s2)}`,
            `lifts.session_moved ${liftNoticeHref(s3)}`,
          ]),
        )
    }

    // The purge: S1 ended 31 days ago → its rows are deleted by the daily job; S3's stay.
    await withClient(async (client) => {
      for (const table of ['lifts_offers', 'lifts_requests']) {
        await client.query(`update ${table} set session_end_at = now() - interval '31 days' where occurrence_id = $1`, [
          s1,
        ])
      }
    })
    expect(await rowsOf(s1)).toBeGreaterThan(0)
    await withClient((client) =>
      client.query(
        `insert into foundation_club_jobs (tenant_id, organization_id, job_key, next_due_at, created_at, updated_at)
           values ($1, $2, 'lifts:daily', now() - interval '1 minute', now(), now())
           on conflict (tenant_id, organization_id, job_key)
           do update set next_due_at = now() - interval '1 minute', lease_until = null`,
        [club.tenant.tenantId, club.tenant.organizationId],
      ),
    )
    mercato(['foundation', 'club-jobs', 'sweep', '--job', 'lifts:daily'])
    await expect.poll(() => rowsOf(s1), { timeout: 60_000 }).toBe(0)
    expect(await rowsOf(s3)).toBeGreaterThan(0)
  } finally {
    await club.cleanup()
  }
})
