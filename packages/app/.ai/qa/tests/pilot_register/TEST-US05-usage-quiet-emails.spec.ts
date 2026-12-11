import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  createCliClub,
  operatorSession,
  pilotOf,
  quietStateOf,
  reminderDeliveries,
  removeCliClub,
  runPilotDaily,
  setPilotColumns,
  setStagingPilot,
  usageList,
  withStatus,
  zoneDay,
  type CliClub,
} from '../_fixtures/pilot-register'
import { lastSignIn } from '../_fixtures/usage'

// TEST-US05 (operator usage statistics spec REQ-US07, US-AC-07, *Rules* → Gone quiet, Quiet spell, Quiet e-mails;
// #1397): a counted `pilot` club whose staff never signed in since its start 30 days ago, a staging pilot marked 20 days
// ago and an unmarked not counted club, each run through its daily job (`pilot_register daily`). The app's clock cannot
// move, so the test moves the club instead: the spell's start and the staging mark are set back in the register row,
// and the club's time zone is switched from UTC−12 to UTC+14 (always a later "today") for the second spell.
// - the counted club goes quiet: one start e-mail; a rerun the same day ("day 15") sends nothing; reminder 1 once the
//   spell is 7 days old, reminder 2 at 14 days; after a skipped week only the latest due reminder (5) goes; with the
//   register not acting (a staging copy) the state moves but no e-mail goes;
// - the administrator signs in: the next run clears the flag and sends one "back" e-mail; a later silence starts a
//   second spell with its own start e-mail;
// - the staging pilot gets the same flag and e-mails on a non-production instance; with `VEREINO_OPERATOR_EMAIL` unset
//   the flag still shows and the e-mail is skipped; removing the mark clears the flag without a "back" e-mail;
// - the unmarked not counted club is never flagged or e-mailed.
test.describe.configure({ timeout: 900_000 })

const EARLY = 'Etc/GMT+12'
const LATE = 'Pacific/Kiritimati'
const NOT_PRODUCTION = { VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: '' }

/** Makes the club administrator's grants valid since 30 days ago, so they hold on the counted day. */
async function backdateRoles(club: CliClub): Promise<void> {
  await withClient((client) =>
    client.query(
      'update people_role_assignments set valid_from = valid_from - 30 where tenant_id = $1 and organization_id = $2',
      [club.tenantId, club.organizationId],
    ),
  )
}

/** The quiet e-mails of a register row: `<idempotency key suffix> → template`. */
async function quietMails(pilotId: string, club: CliClub): Promise<Record<string, string>> {
  const prefix = `usage-quiet:${club.organizationId}:`
  const rows = (await reminderDeliveries(pilotId)).filter((row) => row.idempotency_key.startsWith(prefix))
  for (const row of rows) expect(row).toMatchObject({ channel: 'email', person_id: null })
  return Object.fromEntries(rows.map((row) => [row.idempotency_key.slice(prefix.length), row.template_id]))
}

test('TEST-US05 a quiet club gets one start e-mail, weekly reminders and a back e-mail', async ({ request }) => {
  const { token: operator } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const countedClub = createCliClub('us05c')
    const stagingClub = createCliClub('us05s')
    const otherClub = createCliClub('us05o')
    clubs.push(countedClub, stagingClub, otherClub)
    for (const club of clubs) await backdateRoles(club)
    const counted = await withStatus(request, operator, await pilotOf(request, operator, countedClub.slug), 'pilot')
    const stagingRow = await pilotOf(request, operator, stagingClub.slug)
    expect((await setStagingPilot(request, operator, stagingRow, true, 'pilot on staging')).status).toBe(200)
    const other = await pilotOf(request, operator, otherClub.slug)
    await setPilotColumns(counted.id, { club_time_zone: EARLY })
    await setPilotColumns(stagingRow.id, { staging_pilot_since: zoneDay('Europe/Warsaw', -20) })
    const today = zoneDay(EARLY)

    // --- Day 14: the counted club's staff never signed in since its start 30 days ago ---
    const start = runPilotDaily(countedClub)
    expect(start.usage.quiet, JSON.stringify(start.usage)).toMatchObject({
      done: true,
      quietSince: today,
      notice: 'start',
      operator: 'enqueued',
    })
    expect(await quietStateOf(counted.id)).toEqual({ quietSince: today, lastNotice: 0 })
    expect(await quietMails(counted.id, countedClub)).toEqual({
      [`${today}:start`]: 'pilot_register.usage_quiet_started',
    })
    const listed = await usageList(request, operator, `q=${countedClub.slug}&quiet=true`)
    expect(listed.items.map((item) => [item.pilotId, item.quietSince])).toEqual([[counted.id, today]])

    // --- Day 15: a rerun sends nothing ---
    expect(runPilotDaily(countedClub).usage.quiet).toMatchObject({ done: false, skipped: 'unchanged' })
    expect(Object.keys(await quietMails(counted.id, countedClub))).toHaveLength(1)

    // --- Day 21 and 28: reminders 1 and 2, each once ---
    await setPilotColumns(counted.id, { quiet_since: zoneDay(EARLY, -7) })
    expect(runPilotDaily(countedClub).usage.quiet).toMatchObject({ notice: 'reminder:1', operator: 'enqueued' })
    expect(runPilotDaily(countedClub).usage.quiet).toMatchObject({ skipped: 'unchanged' })
    await setPilotColumns(counted.id, { quiet_since: zoneDay(EARLY, -14) })
    expect(runPilotDaily(countedClub).usage.quiet).toMatchObject({ notice: 'reminder:2', operator: 'enqueued' })
    // A skipped week: only the latest due reminder goes.
    await setPilotColumns(counted.id, { quiet_since: zoneDay(EARLY, -35) })
    expect(runPilotDaily(countedClub).usage.quiet).toMatchObject({ notice: 'reminder:5', operator: 'enqueued' })
    expect(await quietMails(counted.id, countedClub)).toEqual({
      [`${today}:start`]: 'pilot_register.usage_quiet_started',
      [`${zoneDay(EARLY, -7)}:reminder:1`]: 'pilot_register.usage_quiet_reminder',
      [`${zoneDay(EARLY, -14)}:reminder:2`]: 'pilot_register.usage_quiet_reminder',
      [`${zoneDay(EARLY, -35)}:reminder:5`]: 'pilot_register.usage_quiet_reminder',
    })
    // Where the register does not act (a staging copy of production), the state moves but no e-mail goes.
    await setPilotColumns(counted.id, { quiet_since: zoneDay(EARLY, -42) })
    expect(runPilotDaily(countedClub, NOT_PRODUCTION).usage.quiet).toMatchObject({
      notice: 'reminder:6',
      operator: 'not_allowed',
    })
    expect(await quietStateOf(counted.id)).toEqual({ quietSince: zoneDay(EARLY, -42), lastNotice: 6 })
    expect(Object.keys(await quietMails(counted.id, countedClub))).toHaveLength(4)

    // --- The administrator signs in: the flag clears with one "back" e-mail ---
    await lastSignIn(countedClub.adminUserId, 0)
    const back = runPilotDaily(countedClub)
    expect(back.usage.quiet, JSON.stringify(back.usage)).toMatchObject({ notice: 'back', operator: 'enqueued' })
    expect(await quietStateOf(counted.id)).toEqual({ quietSince: null, lastNotice: null })
    expect((await quietMails(counted.id, countedClub))[`${zoneDay(EARLY, -42)}:back`]).toBe(
      'pilot_register.usage_quiet_back',
    )
    expect(runPilotDaily(countedClub).usage.quiet).toMatchObject({ skipped: 'unchanged' })

    // --- A second silence, on a later club day: a new spell with its own start e-mail ---
    await setPilotColumns(counted.id, { club_time_zone: LATE })
    await lastSignIn(countedClub.adminUserId, 20)
    const later = zoneDay(LATE)
    expect(later > today).toBe(true)
    expect(runPilotDaily(countedClub).usage.quiet).toMatchObject({
      quietSince: later,
      notice: 'start',
      operator: 'enqueued',
    })
    expect((await quietMails(counted.id, countedClub))[`${later}:start`]).toBe('pilot_register.usage_quiet_started')

    // --- The staging pilot on a non-production instance: the same flag; an unset address skips the e-mail ---
    const stagingToday = zoneDay('Europe/Warsaw')
    const unset = runPilotDaily(stagingClub, { ...NOT_PRODUCTION, VEREINO_OPERATOR_EMAIL: '' })
    expect(unset.usage.quiet, JSON.stringify(unset.usage)).toMatchObject({
      quietSince: stagingToday,
      notice: 'start',
      operator: 'skipped',
    })
    expect(await quietStateOf(stagingRow.id)).toEqual({ quietSince: stagingToday, lastNotice: 0 })
    expect(await quietMails(stagingRow.id, stagingClub)).toEqual({})
    await setPilotColumns(stagingRow.id, { quiet_since: zoneDay('Europe/Warsaw', -7) })
    expect(runPilotDaily(stagingClub, NOT_PRODUCTION).usage.quiet).toMatchObject({
      notice: 'reminder:1',
      operator: 'enqueued',
    })
    expect(await quietMails(stagingRow.id, stagingClub)).toEqual({
      [`${zoneDay('Europe/Warsaw', -7)}:reminder:1`]: 'pilot_register.usage_quiet_reminder',
    })
    // Removing the mark clears the flag without a "back" e-mail.
    const marked = await pilotOf(request, operator, stagingClub.slug)
    expect((await setStagingPilot(request, operator, marked, false, 'moved to production')).status).toBe(200)
    expect(await quietStateOf(stagingRow.id)).toEqual({ quietSince: null, lastNotice: null })
    expect(runPilotDaily(stagingClub, NOT_PRODUCTION).usage.quiet).toMatchObject({ skipped: 'unchanged' })
    expect(Object.keys(await quietMails(stagingRow.id, stagingClub))).toHaveLength(1)

    // --- The unmarked not counted club: never flagged, never e-mailed ---
    await setPilotColumns(other.id, { staging_pilot_since: zoneDay('Europe/Warsaw', -40) })
    expect(runPilotDaily(otherClub).usage.quiet).toMatchObject({ skipped: 'unchanged', notice: null })
    expect(await quietStateOf(other.id)).toEqual({ quietSince: null, lastNotice: null })
    expect(await quietMails(other.id, otherClub)).toEqual({})
  } finally {
    for (const club of clubs) await removeCliClub(request, club)
  }
})
