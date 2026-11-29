import { expect, test } from '@playwright/test'
import { call, createClub } from '../_fixtures/club'
import { joinLifts, liftsClubFor, offerSeats, sessionLifts } from '../_fixtures/lifts'

// TEST-LF11 (parent lifts spec REQ-LF11; #922): a new guardian's first offer without the acknowledgement answers 409
// `lifts_notice_required`; an outdated version is refused (409 `lifts_notice_outdated`); after the acknowledgement the
// offer is created (201).
test.describe.configure({ timeout: 420_000 })

test('TEST-LF11 the private-arrangement notice comes before the first write', async ({ request }) => {
  const club = await createClub(request, 'test-lf11-notice')
  try {
    const lifts = await liftsClubFor(request, club)
    const { occurrence } = lifts
    await joinLifts(request, lifts.g1.token)
    const before = await sessionLifts(request, lifts.g1.token, occurrence)
    expect(before.body?.noticeAcknowledged).toBe(false)
    const refused = await offerSeats(request, lifts.g1.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    expect(refused.status).toBe(409)
    expect(refused.body?.code).toBe('lifts_notice_required')
    const outdated = await call<{ code?: string }>(request, 'POST', '/api/lifts/notice', lifts.g1.token, {
      data: { version: 'old-version' },
    })
    expect(outdated.status).toBe(409)
    expect(outdated.body?.code).toBe('lifts_notice_outdated')
    const ack = await call(request, 'POST', '/api/lifts/notice', lifts.g1.token, {
      data: { version: before.body?.noticeVersion },
    })
    expect(ack.status, JSON.stringify(ack.body)).toBe(200)
    expect((await sessionLifts(request, lifts.g1.token, occurrence)).body?.noticeAcknowledged).toBe(true)
    const created = await offerSeats(request, lifts.g1.token, { occurrenceId: occurrence, direction: 'to', seats: 2 })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
  } finally {
    await club.cleanup()
  }
})
