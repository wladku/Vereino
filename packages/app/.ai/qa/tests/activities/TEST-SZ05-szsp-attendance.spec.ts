import { expect, test, type Page } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, createActivity, getOccurrence } from '../_fixtures/activities'
import { scanInColorSchemes } from '../_fixtures/axe'
import { familyFor, readAttendanceList, rowOf, saveAttendanceList, sessionsOf, startNow } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { certifyClub, markCopied, overrideSzspStatus, szspList, type SzspItem } from '../_fixtures/szsp'

// SZSP copy view spec TEST-SZ05 (REQ-SZ07, REQ-SZ08, DD-SZ12, Q-SZ02, J-SZ04; #1022): a gold club (a higher level: the
// attendance locks 72 h after the end, Q-SZ06) whose school team Żaki held a session. The coach marked the elder present and
// the younger and the other family's child absent; the younger's parent declared the absence the day before, the
// other's after the start. The view lists the three players by surname in SZSP's terms — present, excused, absent — and
// tells when SZSP locks the list. The coach cannot override (no control, the route answers 403 `scope_denied`); the
// coordinator ticks "copied", an attendance save afterwards flags "attendance changed since marked", and in the browser
// (375 px, then desktop in light and dark) the coordinator switches the other child to "excused" — stored as an audited
// override while Vereino's own attendance stays "absent" — and ticks "copied" again.
test.describe.configure({ timeout: 420_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

/** Sets a declaration on a row directly: the declared "no" made `minutes` after (negative: before) the session start. */
async function declaredNo(occurrenceId: string, personId: string, minutes: number): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update activities_attendances a
          set declared = 'no', declaration_status = 'final', declared_at = o.start_at + ($3 || ' minutes')::interval
         from activities_occurrences o
        where o.id = a.occurrence_id and a.occurrence_id = $1 and a.person_id = $2`,
      [occurrenceId, personId, String(minutes)],
    )
  })
}

async function overrideLogCount(occurrenceId: string): Promise<number> {
  return withClient(async (client) => {
    const rows = await client.query<{ count: string }>(
      `select count(*)::text as count from action_logs
        where resource_kind = 'activities.attendance' and parent_resource_id = $1`,
      [occurrenceId],
    )
    return Number(rows.rows[0]?.count ?? 0)
  })
}

function itemOf(items: readonly SzspItem[], occurrenceId: string): SzspItem {
  const item = items.find((entry) => entry.occurrenceId === occurrenceId)
  if (!item) throw new Error(`[test] session ${occurrenceId} missing from the list`)
  return item
}

async function openAttendance(page: Page, occurrenceId: string) {
  const card = page.locator(`[data-testid="club-szsp-card"][data-occurrence-id="${occurrenceId}"]`)
  const details = card.getByTestId('club-szsp-attendance')
  await expect(details).toBeVisible()
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click()
  await expect(card.getByTestId('club-szsp-player')).toHaveCount(3)
  return card
}

test('TEST-SZ05 attendance in SZSP terms: mapping, coordinator override, copied mark and its change flag', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-sz05')
  try {
    const family = await familyFor(request, club)
    await certifyClub(request, club, 'gold', [family.academy])
    const activity = await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Trening SZ05',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: addDays(calendarDate(), 7),
      startTime: '17:00',
      endTime: '18:00',
    })
    const sessionId = (await sessionsOf(request, club, activity.id)).at(0)?.id
    if (!sessionId) throw new Error('[test] the activity has no session')
    const version = await startNow(request, club, sessionId, { sameDay: true })
    const { elder, younger } = family
    const child = family.other.child
    const saved = await saveAttendanceList(
      request,
      family.coach.token,
      sessionId,
      {
        entries: [
          { personId: elder.personId, actual: 'present' },
          { personId: younger.personId, actual: 'absent' },
          { personId: child.personId, actual: 'absent' },
        ],
      },
      version,
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    await declaredNo(sessionId, younger.personId, -24 * 60)
    await declaredNo(sessionId, child.personId, 10)

    // The view: players by surname, statuses per the mapping, the lock 72 h after the end (Q-SZ06, #1526).
    const endAt = (await getOccurrence(request, club.adminToken, sessionId)).body?.endAt
    const query = { groupId: family.zaki, from: addDays(calendarDate(), -1), to: addDays(calendarDate(), 1) }
    const coordinatorView = await szspList(request, family.academyCoordinator.token, query)
    expect(coordinatorView.canOverride).toBe(true)
    const item = itemOf(coordinatorView.items, sessionId)
    const expectedOrder = [elder, younger, child]
      .map((person) => ({ ...person }))
      .sort((a, b) => a.lastName.localeCompare(b.lastName, 'pl') || a.firstName.localeCompare(b.firstName, 'pl'))
      .map((person) => person.personId)
    expect(item.attendance.map((player) => player.personId)).toEqual(expectedOrder)
    const statusOf = (entry: SzspItem, personId: string) =>
      entry.attendance.find((player) => player.personId === personId)?.status
    expect(statusOf(item, elder.personId)).toBe('present')
    expect(statusOf(item, younger.personId)).toBe('excused')
    expect(statusOf(item, child.personId)).toBe('absent')
    expect(item.lockAt).toBe(new Date(Date.parse(String(endAt)) + 72 * 3_600_000).toISOString())
    expect(item.locked).toBe(false)
    expect(item.copied).toBeNull()

    // The coach sees no override control and is refused by the route.
    const coachView = await szspList(request, family.coach.token, query)
    expect(coachView.canOverride).toBe(false)
    const childRow = itemOf(coachView.items, sessionId).attendance.find((player) => player.personId === child.personId)
    const coachOverride = await overrideSzspStatus(request, family.coach.token, {
      occurrenceId: sessionId,
      personId: child.personId,
      status: 'excused',
      updatedAt: String(childRow?.attendanceUpdatedAt),
    })
    expect(coachOverride.status, JSON.stringify(coachOverride.body)).toBe(403)
    expect(coachOverride.body?.code ?? coachOverride.body?.error).toBe('scope_denied')

    // The coordinator ticks "copied"; an attendance save afterwards flags the change.
    const copied = await markCopied(request, family.academyCoordinator.token, true, [
      { occurrenceId: sessionId, fingerprint: item.copiedFingerprint },
    ])
    expect(copied.status, JSON.stringify(copied.body)).toBe(200)
    const list = (await readAttendanceList(request, family.coach.token, sessionId)).body
    const resaved = await saveAttendanceList(
      request,
      family.coach.token,
      sessionId,
      { entries: [{ personId: elder.personId, actual: 'absent' }] },
      list?.occurrence?.updatedAt,
    )
    expect(resaved.status, JSON.stringify(resaved.body)).toBe(200)
    const afterSave = itemOf((await szspList(request, family.academyCoordinator.token, query)).items, sessionId)
    expect(afterSave.copied?.by?.personId).toBe(family.academyCoordinator.personId)
    expect(afterSave.copiedChanged).toBe(true)
    expect(statusOf(afterSave, elder.personId)).toBe('absent')

    // --- The browser: the coordinator at 375 px ---
    const logsBefore = await overrideLogCount(sessionId)
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.academyCoordinator.userId, family.academyCoordinator.email)
    await page.goto(`/club/reports/pzpn?${new URLSearchParams(query).toString()}`)
    let card = await openAttendance(page, sessionId)
    await expect(card.getByTestId('club-szsp-copied')).toBeChecked()
    await expect(card.getByTestId('club-szsp-copied-changed')).toBeVisible()
    const childLine = card.locator(`[data-testid="club-szsp-player"][data-person-id="${child.personId}"]`)
    await expect(childLine.getByTestId('club-szsp-status')).toHaveAttribute('data-status', 'absent')
    const youngerLine = card.locator(`[data-testid="club-szsp-player"][data-person-id="${younger.personId}"]`)
    await expect(youngerLine.getByTestId('club-szsp-status')).toHaveAttribute('data-status', 'excused')

    // The parent called the coach before the session: the coordinator switches the child to "excused".
    await childLine.getByTestId('club-szsp-override').selectOption('excused')
    await expect(childLine.getByTestId('club-szsp-status')).toHaveAttribute('data-status', 'excused')
    await expect(childLine.getByTestId('club-szsp-overridden')).toBeVisible()
    await expect.poll(() => overrideLogCount(sessionId)).toBe(logsBefore + 1)
    const attendance = (await readAttendanceList(request, family.coach.token, sessionId)).body
    if (!attendance) throw new Error('[test] no attendance list')
    expect(rowOf(attendance, child.personId).actual).toBe('absent')

    // Ticking "copied" again clears the change flag.
    card = await openAttendance(page, sessionId)
    const copiedTick = card.getByTestId('club-szsp-copied')
    // The tick is controlled: it changes once the mark is saved and the list reloaded, so click and wait.
    await copiedTick.click()
    await expect(copiedTick).not.toBeChecked()
    await copiedTick.click()
    await expect(copiedTick).toBeChecked()
    await expect(card.getByTestId('club-szsp-copied-changed')).toHaveCount(0)
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    expect(noOverflow).toBe(true)

    // --- Desktop, light and dark ---
    await page.setViewportSize({ width: 1280, height: 900 })
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/reports/pzpn (SZSP attendance)',
      async () => {
        await openAttendance(page, sessionId)
      },
      { platformBaseline: true },
    )
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
