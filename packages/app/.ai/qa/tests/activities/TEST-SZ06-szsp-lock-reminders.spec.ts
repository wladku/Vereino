import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, createActivity } from '../_fixtures/activities'
import { familyFor, sessionsOf, type Family } from '../_fixtures/attendance'
import { calendarDate, createClub, type Club } from '../_fixtures/club'
import { certifyClub, markCopied, runSzspDeadlineReminders, szspList } from '../_fixtures/szsp'

// SZSP copy view spec TEST-SZ06 (REQ-SZ09, DD-SZ10, DD-SZ11, Q-SZ06; #1022, #1526): a silver club (attendance lock
// 72 h after the session end) whose school team Żaki has three sessions: A (two hours), B (half an hour after A the same
// day, marked "copied to SZSP") and C (a day earlier). The hourly `activities:szsp-deadline-reminders` job, replayed at
// A's end + 70.5 h — already past the lock the start-based rule before #1526 gave — reminds about A only — B is copied, C is
// locked already — once, to the team's coach and the academy coordinator, in the app and by e-mail, and sets A's
// `szsp_lock_reminded_at`; a second run sends nothing. A run after A's lock sends nothing either, and a club without a
// level is skipped.
test.describe.configure({ timeout: 360_000 })

const HOUR = 3_600_000
const NOTHING = { lockSessions: 0, lockReminded: 0, outlineSessions: 0, outlineReminded: 0, failed: 0 }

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
): Promise<{ id: string; startAt: string; endAt: string }> {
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
  if (!row?.startAt || !row.endAt) throw new Error(`[test] activity ${activity.id} has no session`)
  return { id: row.id, startAt: row.startAt, endAt: row.endAt }
}

test('TEST-SZ06 SZSP lock reminder: 24 h before the lock, once, not for copied or locked sessions', async ({
  request,
}) => {
  const club = await createClub(request, 'test-sz06')
  try {
    const family = await familyFor(request, club)
    const day = addDays(calendarDate(), 10)

    // Without a certification level the job skips the club.
    const sessionA = await session(request, club, family, 'Trening SZ06 A', day, '15:00', '17:00')
    const afterA = (hours: number) => new Date(Date.parse(sessionA.endAt) + hours * HOUR).toISOString()
    const due = afterA(70.5)
    expect(runSzspDeadlineReminders(club, due).counts).toEqual(NOTHING)

    await certifyClub(request, club, 'silver', [family.academy])
    const sessionB = await session(request, club, family, 'Trening SZ06 B', day, '17:30', '18:00')
    const sessionC = await session(request, club, family, 'Trening SZ06 C', addDays(day, -1), '15:00', '17:00')

    // B is ticked "copied to SZSP" by the coach.
    const list = await szspList(request, family.coach.token, { groupId: family.zaki, from: addDays(day, -1), to: day })
    const itemB = list.items.find((item) => item.occurrenceId === sessionB.id)
    if (!itemB) throw new Error('[test] session B missing from the list')
    expect(itemB.lockAt).toBe(new Date(Date.parse(sessionB.endAt) + 72 * HOUR).toISOString())
    expect(itemB.locked).toBe(false)
    const copied = await markCopied(request, family.coach.token, true, [
      { occurrenceId: sessionB.id, fingerprint: itemB.copiedFingerprint },
    ])
    expect(copied.status, JSON.stringify(copied.body)).toBe(200)

    // 23 h after A's end nothing is due (C, a day earlier, is 47 h after its end; its window opens at 48 h).
    expect(runSzspDeadlineReminders(club, afterA(23)).counts).toEqual(NOTHING)

    // 70.5 h after A's end (72.5 h after its start): A only (B is copied, C locked 22.5 h ago), one digest to the coach
    // and one to the coordinator.
    const first = runSzspDeadlineReminders(club, due)
    expect(first.counts).toEqual({ ...NOTHING, lockSessions: 1, lockReminded: 2 })
    const sent = await deliveries(club, 'szsp-lock:')
    expect([...sent.keys()].sort()).toEqual([family.academyCoordinator.personId, family.coach.personId].sort())
    expect(sent.get(family.coach.personId)).toEqual(['email', 'in_app'])
    expect(sent.get(family.academyCoordinator.personId)).toEqual(['email', 'in_app'])
    expect(await remindedAt(sessionA.id)).not.toBeNull()
    expect(await remindedAt(sessionB.id)).toBeNull()
    expect(await remindedAt(sessionC.id)).toBeNull()

    // A second run a quarter of an hour later sends nothing new; neither does a run at A's lock.
    expect(runSzspDeadlineReminders(club, afterA(70.75)).counts).toEqual(NOTHING)
    expect(runSzspDeadlineReminders(club, afterA(72)).counts).toEqual(NOTHING)
    expect((await deliveries(club, 'szsp-lock:')).size).toBe(2)
  } finally {
    await club.cleanup()
  }
})
