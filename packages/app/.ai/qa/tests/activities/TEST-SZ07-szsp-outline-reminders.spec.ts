import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, createActivity } from '../_fixtures/activities'
import { familyFor, sessionsOf, type Family } from '../_fixtures/attendance'
import { calendarDate, call, createClub, type Club } from '../_fixtures/club'
import { outlineContent } from '../_fixtures/library'
import { certifyClub, runSzspDeadlineReminders } from '../_fixtures/szsp'

// SZSP copy view spec TEST-SZ07 (REQ-SZ10, DD-SZ10, DD-SZ13, Q-SZ07; #1023): a silver club (SZSP takes a session's
// outline until 3 h before its start) whose school team Żaki has two sessions on the same day: A without an outline
// and B whose coach wrote one. The hourly `activities:szsp-deadline-reminders` job, replayed at A's start − 26 h,
// reminds about A only — once, to the team's coach and the academy coordinator, in the app and by e-mail — and sets
// A's `szsp_outline_reminded_at`; before the window (− 28 h) and on a second run nothing is sent. The same club at green
// level gets no outline reminder.
test.describe.configure({ timeout: 360_000 })

const HOUR = 3_600_000
const NOTHING = { lockSessions: 0, lockReminded: 0, outlineSessions: 0, outlineReminded: 0, failed: 0 }

/** The channels each person got for the outline digests, and the templates those dispatches used. */
async function deliveries(club: Club): Promise<{ channels: Map<string, string[]>; templates: Set<string> }> {
  return withClient(async (client) => {
    const rows = await client.query<{ person_id: string | null; channel: string; template_id: string }>(
      `select r.person_id, r.channel, d.template_id
         from foundation_dispatches d join foundation_deliveries r on r.dispatch_id = d.id
        where d.tenant_id = $1 and d.organization_id = $2 and d.idempotency_key like 'szsp-outline:%'`,
      [club.tenant.tenantId, club.tenant.organizationId],
    )
    const channels = new Map<string, string[]>()
    for (const row of rows.rows) {
      if (!row.person_id) continue
      channels.set(row.person_id, [...(channels.get(row.person_id) ?? []), row.channel].sort())
    }
    return { channels, templates: new Set(rows.rows.map((row) => row.template_id)) }
  })
}

async function remindedAt(occurrenceId: string): Promise<Date | null> {
  return withClient(async (client) => {
    const rows = await client.query<{ szsp_outline_reminded_at: Date | null }>(
      'select szsp_outline_reminded_at from activities_occurrences where id = $1',
      [occurrenceId],
    )
    return rows.rows[0]?.szsp_outline_reminded_at ?? null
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

const before = (startAt: string, hours: number) => new Date(Date.parse(startAt) - hours * HOUR).toISOString()

test('TEST-SZ07 SZSP outline reminder: at silver, once, only for a session without an outline; never at green', async ({
  request,
}) => {
  const club = await createClub(request, 'test-sz07')
  try {
    const family = await familyFor(request, club)
    const day = addDays(calendarDate(), 10)
    await certifyClub(request, club, 'silver', [family.academy])

    const sessionA = await session(request, club, family, 'Trening SZ07 A', day, '17:00', '18:00')
    const sessionB = await session(request, club, family, 'Trening SZ07 B', day, '15:00', '16:00')
    // B's coach writes its outline (training outlines spec REQ-O06).
    const outline = await call(request, 'POST', '/api/training/outlines', family.coach.token, {
      data: { ...outlineContent('Prowadzenie piłki SZ07'), occurrenceId: sessionB.id },
    })
    expect(outline.status, JSON.stringify(outline.body)).toBe(201)

    // 28 h before A (and 26 h before B) neither window is open yet: A's opens at 27 h, B has an outline anyway.
    expect(runSzspDeadlineReminders(club, before(sessionA.startAt, 28)).counts).toEqual(NOTHING)

    // 26 h before A: A only, one digest to the coach and one to the coordinator, in the app and by e-mail.
    const first = runSzspDeadlineReminders(club, before(sessionA.startAt, 26))
    expect(first.counts).toEqual({ ...NOTHING, outlineSessions: 1, outlineReminded: 2 })
    const sent = await deliveries(club)
    expect([...sent.channels.keys()].sort()).toEqual([family.academyCoordinator.personId, family.coach.personId].sort())
    expect(sent.channels.get(family.coach.personId)).toEqual(['email', 'in_app'])
    expect(sent.channels.get(family.academyCoordinator.personId)).toEqual(['email', 'in_app'])
    expect([...sent.templates]).toEqual(['activities.szsp_outline_due'])
    expect(await remindedAt(sessionA.id)).not.toBeNull()
    expect(await remindedAt(sessionB.id)).toBeNull()

    // A second run an hour later sends nothing new.
    expect(runSzspDeadlineReminders(club, before(sessionA.startAt, 25)).counts).toEqual(NOTHING)
    expect((await deliveries(club)).channels.size).toBe(2)

    // At green SZSP has no outline deadline: a session without an outline is never reminded.
    await certifyClub(request, club, 'green')
    const sessionC = await session(request, club, family, 'Trening SZ07 C', addDays(day, 1), '17:00', '18:00')
    expect(runSzspDeadlineReminders(club, before(sessionC.startAt, 26)).counts).toEqual(NOTHING)
    expect(await remindedAt(sessionC.id)).toBeNull()
    expect((await deliveries(club)).channels.size).toBe(2)
  } finally {
    await club.cleanup()
  }
})
