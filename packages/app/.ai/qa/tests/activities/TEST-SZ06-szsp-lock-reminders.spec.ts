import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, createActivity } from '../_fixtures/activities'
import { familyFor, sessionsOf, type Family } from '../_fixtures/attendance'
import { calendarDate, createClub, type Club } from '../_fixtures/club'
import { certifyClub, markCopied, runSzspDeadlineReminders, szspList } from '../_fixtures/szsp'

// SZSP copy view spec TEST-SZ06 (REQ-SZ09, DD-SZ10, DD-SZ11; #1022): a silver club (attendance lock 72 h after the
// start) whose school team Żaki has three sessions: A, B (an hour and a half earlier the same day, marked "copied to
// SZSP") and C (a day earlier). The hourly `activities:szsp-deadline-reminders` job, replayed at A's start + 49 h,
// reminds about A only — B is copied, C is locked already — once, to the team's coach and the academy coordinator, in
// the app and by e-mail, and sets A's `szsp_lock_reminded_at`; a second run sends nothing. A run after A's lock sends
// nothing either, and a club without a level is skipped.
test.describe.configure({ timeout: 360_000 })

const HOUR = 3_600_000

/** The channels each person got for the dispatches whose key starts with `prefix`. */
async function deliveries(club: Club, prefix: string): Promise<Map<string, string[]>> {
  return withClient(async (client) => {
    const rows = await client.query<{ person_id: string | null; channel: string }>(
      `select r.person_id, r.channel
         from foundation_dispatches d join foundation_deliveries r on r.dispatch_id = d.id
        where d.tenant_id = $1 and d.organization_id = $2 and d.idempotency_key like $3`,
      [club.tenant.tenantId, club.tenant.organizationId, `${prefix}%`],
    )
    const result = new Map<string, string[]>()
    for (const row of rows.rows) {
      if (!row.person_id) continue
      result.set(row.person_id, [...(result.get(row.person_id) ?? []), row.channel].sort())
    }
    return result
  })
}

async function remindedAt(occurrenceId: string): Promise<Date | null> {
  return withClient(async (client) => {
    const rows = await client.query<{ szsp_lock_reminded_at: Date | null }>(
      'select szsp_lock_reminded_at from activities_occurrences where id = $1',
      [occurrenceId],
    )
    return rows.rows[0]?.szsp_lock_reminded_at ?? null
  })
}

async function session(
  request: APIRequestContext,
  club: Club,
  family: Family,
  name: string,
  date: string,
  start: string,
  end: string,
): Promise<{ id: string; startAt: string }> {
  const activity = await createActivity(request, club.adminToken, {
    groupId: family.zaki,
    name,
    type: 'training',
    placeId: family.pitch,
    coachPersonId: family.coach.personId,
    startsOn: date,
    startTime: start,
    endTime: end,
  })
  const row = (await sessionsOf(request, club, activity.id)).at(0)
  if (!row?.startAt) throw new Error(`[test] activity ${activity.id} has no session`)
  return { id: row.id, startAt: row.startAt }
}

test('TEST-SZ06 SZSP lock reminder: 24 h before the lock, once, not for copied or locked sessions', async ({
  request,
}) => {
  const club = await createClub(request, 'test-sz06')
  try {
    const family = await familyFor(request, club)
    const day = addDays(calendarDate(), 10)

    // Without a certification level the job skips the club.
    const sessionA = await session(request, club, family, 'Trening SZ06 A', day, '17:00', '18:00')
    const atA49 = new Date(Date.parse(sessionA.startAt) + 49 * HOUR).toISOString()
    expect(runSzspDeadlineReminders(club, atA49).counts).toEqual({ lockSessions: 0, lockReminded: 0, failed: 0 })

    await certifyClub(request, club, 'silver', [family.academy])
    const sessionB = await session(request, club, family, 'Trening SZ06 B', day, '15:00', '15:30')
    const sessionC = await session(request, club, family, 'Trening SZ06 C', addDays(day, -1), '17:00', '18:00')

    // B is ticked "copied to SZSP" by the coach.
    const list = await szspList(request, family.coach.token, { groupId: family.zaki, from: addDays(day, -1), to: day })
    const itemB = list.items.find((item) => item.occurrenceId === sessionB.id)
    if (!itemB) throw new Error('[test] session B missing from the list')
    expect(itemB.lockAt).toBe(new Date(Date.parse(sessionB.startAt) + 72 * HOUR).toISOString())
    expect(itemB.locked).toBe(false)
    const copied = await markCopied(request, family.coach.token, true, [
      { occurrenceId: sessionB.id, fingerprint: itemB.copiedFingerprint },
    ])
    expect(copied.status, JSON.stringify(copied.body)).toBe(200)

    // 23 h after A's start nothing is due (C, a day earlier, is at 47 h; its window opens at 48 h).
    const atA23 = new Date(Date.parse(sessionA.startAt) + 23 * HOUR).toISOString()
    expect(runSzspDeadlineReminders(club, atA23).counts).toEqual({ lockSessions: 0, lockReminded: 0, failed: 0 })

    // 49 h after A: A only (B is copied, C locked 1 h ago), one digest to the coach and one to the coordinator.
    const first = runSzspDeadlineReminders(club, atA49)
    expect(first.counts).toEqual({ lockSessions: 1, lockReminded: 2, failed: 0 })
    const sent = await deliveries(club, 'szsp-lock:')
    expect([...sent.keys()].sort()).toEqual([family.academyCoordinator.personId, family.coach.personId].sort())
    expect(sent.get(family.coach.personId)).toEqual(['email', 'in_app'])
    expect(sent.get(family.academyCoordinator.personId)).toEqual(['email', 'in_app'])
    expect(await remindedAt(sessionA.id)).not.toBeNull()
    expect(await remindedAt(sessionB.id)).toBeNull()
    expect(await remindedAt(sessionC.id)).toBeNull()

    // A second run an hour later sends nothing new; neither does a run after A's lock.
    const atA50 = new Date(Date.parse(sessionA.startAt) + 50 * HOUR).toISOString()
    expect(runSzspDeadlineReminders(club, atA50).counts).toEqual({ lockSessions: 0, lockReminded: 0, failed: 0 })
    const atA73 = new Date(Date.parse(sessionA.startAt) + 73 * HOUR).toISOString()
    expect(runSzspDeadlineReminders(club, atA73).counts).toEqual({ lockSessions: 0, lockReminded: 0, failed: 0 })
    expect((await deliveries(club, 'szsp-lock:')).size).toBe(2)
  } finally {
    await club.cleanup()
  }
})
