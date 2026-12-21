import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { memberAccount } from '../_fixtures/attendance'
import {
  expectFeedRefused,
  feedEvents,
  feedRows,
  feedTokenOf,
  issueFeed,
  readFeed,
  reissueFeed,
  sessionEvents,
} from '../_fixtures/calendar-feeds'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  call,
  createClub,
  createPerson,
  uniqueSuffix,
} from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { personVersion } from '../_fixtures/medical'
import { publish } from '../_fixtures/publication'

// Calendar subscription feed spec TEST-CF05 (REQ-CF07, REQ-CF08; phase 1, #1827): every refusal of the feed route
// answers the same 404 with one body, never 410 — an unknown or malformed token, the instance's own address instead of
// the club's, an expired, a reissued (revoked) token, the club `read_only`, the holder's account blocked or closed, and
// the switch off. A refused read writes nothing (`last_read_on` stays empty), and the server log of the run holds no
// token. TEST-CF07 on a club address: the 61st read of one token in a minute (the test limiter opt-in) answers 429 with
// `Retry-After`; the route family is also in `ISSUE-738-sessionless-rate-limits`.
test.describe.configure({ timeout: 600_000 })

const ACCESS_ENV = { VEREINO_PILOT_LAPSE_RULE: 'on', VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: '1' }

test('TEST-CF05 every refusal of a calendar feed answers the same 404, writes nothing and logs no token', async ({
  request,
}) => {
  const club = await createClub(request, 'test-cf05')
  const apps: ClubDomainApp[] = []
  try {
    const admin = club.adminToken
    const personId = await createPerson(request, admin, {
      firstName: 'Ewa',
      lastName: 'Feedowa',
      birthDate: birthDateTurning(35),
    })
    const member = await memberAccount(request, club, personId, 'cf05')
    const slug = `cf05-${uniqueSuffix()}`
    await publish(request, admin, slug, [])
    const app = await startClubDomainApp({ VEREINO_CALENDAR_FEEDS: 'on', ...ACCESS_ENV })
    apps.push(app)
    const first = await issueFeed(request, member.token, { perspectives: ['self'], locale: 'en' })
    const reissued = await reissueFeed(request, member.token, first.feed.updatedAt)
    expect(reissued.status, JSON.stringify(reissued.body)).toBe(200)
    const token = feedTokenOf(String(reissued.body?.address))
    const feedId = String(reissued.body?.feed.id)
    const tokens = [first.token, token]

    // Unknown and malformed tokens, the reissued feed's old token, the instance's own and the bare club domain.
    expectFeedRefused(await readFeed(app, slug, randomBytes(32).toString('base64url')), 'an unknown token')
    expectFeedRefused(await readFeed(app, slug, 'not-a-token'), 'a malformed token')
    expectFeedRefused(await readFeed(app, slug, 'a'.repeat(400)), 'a long token')
    expectFeedRefused(await readFeed(app, slug, first.token), 'the reissued feed’s old token')
    expectFeedRefused(await readFeed(app, slug, token, { host: `127.0.0.1:${String(app.port)}` }), 'the instance host')
    expectFeedRefused(await readFeed(app, slug, token, { host: app.domain }), 'the bare club domain')
    expectFeedRefused(
      await readFeed(app, slug, token, { host: `nope-${uniqueSuffix()}.${app.domain}` }),
      'an unknown club',
    )

    // Expired.
    await withClient((client) =>
      client.query(`update activities_calendar_feeds set expires_at = now() - interval '1 minute' where id = $1`, [
        feedId,
      ]),
    )
    expectFeedRefused(await readFeed(app, slug, token), 'an expired token')
    await withClient((client) =>
      client.query(`update activities_calendar_feeds set expires_at = now() + interval '300 days' where id = $1`, [
        feedId,
      ]),
    )

    // The club is read-only (the club access state of its tenant).
    const stateId = randomUUID()
    await withClient((client) =>
      client.query(
        `insert into club_core_access_states
           (id, tenant_id, organization_id, source, status, restriction_stage, restriction_started_on, read_only_from,
            deletion_date, created_at, updated_at)
         values ($1, $2, $3, 'pilot_register', 'ended', 'read_only', current_date - 20, current_date - 6,
                 current_date + 30, now(), now())`,
        [stateId, club.tenant.tenantId, club.tenant.organizationId],
      ),
    )
    try {
      expectFeedRefused(await readFeed(app, slug, token), 'a read-only club')
    } finally {
      await withClient((client) => client.query(`delete from club_core_access_states where id = $1`, [stateId]))
    }

    // The account is blocked.
    const block = (blocked: boolean) =>
      personVersion(request, admin, personId).then((version) =>
        call(request, 'PUT', `/api/people/persons/${personId}/account`, admin, {
          data: { blocked },
          headers: { [OPTIMISTIC_LOCK_HEADER]: version },
        }),
      )
    const blocked = await block(true)
    expect(blocked.status, JSON.stringify(blocked.body)).toBe(200)
    expectFeedRefused(await readFeed(app, slug, token), 'a blocked account')

    // Nothing written by a refusal.
    expect((await feedRows(club.tenant.tenantId, { id: feedId }))[0]?.last_read_on).toBeNull()

    // Unblocked, the same address answers again: a valid calendar (the member is in no group).
    const unblocked = await block(false)
    expect(unblocked.status, JSON.stringify(unblocked.body)).toBe(200)
    expect(sessionEvents(await feedEvents(app, slug, token))).toEqual([])

    // The switch off: the same token on an app started with `VEREINO_CALENDAR_FEEDS=off`.
    const off = await startClubDomainApp({ VEREINO_CALENDAR_FEEDS: 'off', ...ACCESS_ENV })
    apps.push(off)
    expectFeedRefused(await readFeed(off, slug, token), 'the switch off')

    // The account is closed: the feed rows go with it and the address answers 404.
    const closed = await call(request, 'DELETE', `/api/people/persons/${personId}/account`, admin)
    expect(closed.status, JSON.stringify(closed.body)).toBe(204)
    expectFeedRefused(await readFeed(app, slug, token), 'a closed account')
    await expect
      .poll(async () => (await feedRows(club.tenant.tenantId, { userId: member.userId })).length, { timeout: 60_000 })
      .toBe(0)

    // TEST-CF07 on a club address: over the per-token limit (the test limiter opt-in), 429 with `Retry-After`.
    const limited = randomBytes(32).toString('base64url')
    tokens.push(limited)
    let refusal: Awaited<ReturnType<typeof readFeed>> | null = null
    for (let attempt = 1; attempt <= 61 && !refusal; attempt += 1) {
      const response = await readFeed(app, slug, limited, { headers: { 'x-om-test-rate-limit': 'on' } })
      if (response.status === 429) refusal = response
      else expect(response.status, `attempt ${String(attempt)}`).toBe(404)
    }
    expect(refusal?.status, 'the 61st read is refused').toBe(429)
    expect(Number(refusal?.headers['retry-after'])).toBeGreaterThan(0)

    // No token in either server log.
    for (const running of apps) {
      const log = running.log()
      for (const value of tokens) expect(log, 'the server log holds no feed token').not.toContain(value)
    }
  } finally {
    for (const running of apps) await running.stop()
    await club.cleanup()
  }
})
