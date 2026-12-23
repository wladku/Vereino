import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { familyFor, oneOff } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { getSquad, putSquad } from '../_fixtures/squads'

// Match call-up spec phase 1 (#1927; REQ-SQ06, AC-SQ06): TEST-SQ04 — the refusals inside one club; the cross-club
// probes (a club B session id → 404 on both routes, a club B person → 422 with no data) run in `ISSUE-628` from the
// isolation inventory. Here: a guardian, a player and a coach of another group are refused (403) without any squad data,
// an unknown session answers 404, and an unknown person 422 naming only the id that was sent.
test.describe.configure({ timeout: 300_000 })

test('TEST-SQ04 the squad routes refuse members, other coaches, unknown sessions and unknown persons', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'test-sq04')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const match = await oneOff(request, club, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Mecz ligowy SQ04',
      type: 'match',
      weekday: 'SA',
      fromDaysAhead: 2,
      start: '10:00',
      end: '11:30',
    })
    const sent = await putSquad(request, admin, match.session.id, [family.younger.personId], null)
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)

    for (const token of [family.guardian.token, family.elder.token, family.instructor.token]) {
      const read = await getSquad(request, token, match.session.id)
      expect(read.status, JSON.stringify(read.body)).toBe(403)
      expect(JSON.stringify(read.body)).not.toContain(family.younger.personId)
      const write = await putSquad(request, token, match.session.id, [family.elder.personId], null)
      expect(write.status, JSON.stringify(write.body)).toBe(403)
    }
    const unknownSession = randomUUID()
    expect((await getSquad(request, admin, unknownSession)).status).toBe(404)
    expect((await putSquad(request, admin, unknownSession, [family.younger.personId], null)).status).toBe(404)
    const stranger = randomUUID()
    const version = String(sent.body?.squad?.updatedAt)
    const refused = await putSquad(request, admin, match.session.id, [stranger], version)
    expect(refused.status, JSON.stringify(refused.body)).toBe(422)
    expect(refused.body).toMatchObject({ code: 'squad_person_not_candidate', personIds: [stranger] })
    expect(JSON.stringify(refused.body)).not.toContain(family.younger.personId)
    // Nothing changed.
    expect((await getSquad(request, admin, match.session.id)).body?.squad?.personIds).toEqual([family.younger.personId])
  } finally {
    await club.cleanup()
  }
})
