import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { getAuthToken } from '../_fixtures/auth'
import { addDays, createActivity, getOccurrence, type OccurrenceItem } from '../_fixtures/activities'
import { prepareForAccessibilityScan, scanInColorSchemes, expectNoPageOverflow } from '../_fixtures/axe'
import {
  familyFor,
  readAttendanceList,
  readCalendarItem,
  saveAttendanceList,
  sessionsOf,
  startNow,
} from '../_fixtures/attendance'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { signedInStaff } from '../_fixtures/groups'
import { actionLogEntries } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// TEST-CS05 (coach substitutions spec phase 2, REQ-CS05, REQ-CS06, J-CS03, AC-CS04; #1582): Bartek substitutes for
// Marek and closes the Żaki training — the session records "closed by Bartek" with the time, on the session read, the
// coach's calendar item and the attendance list; the administrator's reopen clears it and the reopen's undo restores
// it. Marek closes another session that Piotr really ran; the academy coordinator, on the phone (375 px), opens
// "Correct coach", is told what is missing, sees Bartek disabled (he led an overlapping done session), picks Piotr and
// writes the reason: a `coach_corrected` entry with the reason encrypted at rest, and the units report credits Piotr.
// Refused: a coach or the pool coordinator (403), a short reason (400), a planned session (422 `correction_not_done`),
// a non-coach (422 `coach_not_candidate`), the same coach (422), a busy coach (409), and a session whose month is
// neither the current nor the previous one (422 `correction_window_closed`).
// #1607: a save over a session someone else changed (409) keeps the sheet open with the coach and the reason, and
// "Reload" lets the coordinator save again; the phone history shows the correction's reason; the panel's "Correct
// coach" dialog keeps the reason after a 409 the same way.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const CORRECTION_REASON = 'Piotr prowadził, ustalone telefonicznie'

type ClosedBy = { personId: string | null; name: string | null; at: string } | null
type Coded = { code?: string; kind?: string; coachPersonId?: string }
type SessionDetail = OccurrenceItem & {
  closedBy: ClosedBy
  mayCorrectCoach: boolean
  substituteForPersonId: string | null
  substitutions: {
    kind: string
    reason: string | null
    previousCoachPersonId: string | null
    newCoachPersonId: string | null
  }[]
}
type Options = { items: { id: string; busy: { occurrenceId: string } | null }[] }
type ReportRow = { personId: string; handedOver: number; takenOver: number; sessions: { id: string; role: string }[] }

const lock = (updatedAt: string | null | undefined): Record<string, string> =>
  updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: updatedAt } : {}

async function detail(request: APIRequestContext, token: string, id: string): Promise<SessionDetail> {
  const result = await getOccurrence(request, token, id)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body as SessionDetail
}

async function correct(
  request: APIRequestContext,
  token: string,
  id: string,
  updatedAt: string | null | undefined,
  data: Record<string, unknown>,
) {
  return call<Coded>(request, 'POST', `/api/activities/occurrences/${id}/coach-correction`, token, {
    data,
    headers: lock(updatedAt),
  })
}

/** Someone else changes the session: its version moves on, so a save with the old lock token answers 409. */
async function bumpVersion(id: string): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update activities_occurrences set updated_at = updated_at + interval '1 second' where id = $1`,
      [id],
    )
  })
}

/** A one-off training of Żaki on `date` at `placeId` led by `coachPersonId`; returns its session. */
async function training(
  request: APIRequestContext,
  club: Club,
  input: { groupId: string; placeId: string; name: string; date: string; coachPersonId: string },
): Promise<OccurrenceItem> {
  const { id } = await createActivity(request, club.adminToken, {
    groupId: input.groupId,
    name: input.name,
    type: 'training',
    placeId: input.placeId,
    coachPersonId: input.coachPersonId,
    startsOn: input.date,
    startTime: '17:00',
    endTime: '18:00',
  })
  const session = (await sessionsOf(request, club, id)).at(0)
  if (!session) throw new Error(`[test] the one-off ${input.name} has no session`)
  return session
}

test('TEST-CS05 closing records who closed the session; a coordinator corrects a closed session’s coach in the open month', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-cs05')
  try {
    const admin = club.adminToken
    const family = await familyFor(request, club)
    const marek = family.coach
    const coordinator = family.academyCoordinator
    const bartek = await signedInStaff(request, club, { firstName: 'Bartek', lastName: 'Zastępca', role: 'coach' })
    const piotr = await signedInStaff(request, club, { firstName: 'Piotr', lastName: 'Pomocny', role: 'coach' })
    // Today's sessions, so the session's month is the club's current one whatever the day (a correction is limited to
    // the current and the previous month). Each is started with `sameDay`, so right after midnight on the 1st it does
    // not start 30 minutes ago in the previous month and drop out of this month's units report (#2184).
    const today = calendarDate()

    // --- J-CS03 part 1: Bartek substitutes for Marek and closes the session ---
    const substituted = await training(request, club, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening Żaków',
      date: today,
      coachPersonId: marek.personId,
    })
    const assigned = await call<Coded>(
      request,
      'POST',
      `/api/activities/occurrences/${substituted.id}/coach`,
      coordinator.token,
      { data: { coachPersonId: bartek.personId }, headers: lock(substituted.updatedAt) },
    )
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200)
    const open = await detail(request, admin, substituted.id)
    expect(open.closedBy).toBeNull()
    expect(open.mayCorrectCoach).toBe(false)
    const startedSubstituted = await startNow(request, club, substituted.id, { sameDay: true })
    const before = Date.now()
    const closed = await saveAttendanceList(
      request,
      bartek.token,
      substituted.id,
      { entries: [], complete: true },
      startedSubstituted,
    )
    expect(closed.status, JSON.stringify(closed.body)).toBe(200)
    const closedByBartek = await detail(request, admin, substituted.id)
    expect(closedByBartek.status).toBe('done')
    expect(closedByBartek.closedBy).toMatchObject({ personId: bartek.personId, name: 'Bartek Zastępca' })
    expect(Date.parse(closedByBartek.closedBy?.at ?? '')).toBeGreaterThanOrEqual(before - 5_000)
    // The coach's own read and the attendance list name him too, with whom he substituted for.
    const asCoach = await readCalendarItem(request, bartek.token, substituted.id, 'as=coach')
    expect(asCoach.status, JSON.stringify(asCoach.body)).toBe(200)
    expect((asCoach.body as { closedBy?: ClosedBy } | null)?.closedBy?.personId).toBe(bartek.personId)
    const list = await readAttendanceList(request, bartek.token, substituted.id)
    expect((list.body as { closedBy?: ClosedBy } | null)?.closedBy?.name).toBe('Bartek Zastępca')
    expect(
      (list.body?.occurrence as { substituteForPersonId?: string | null } | undefined)?.substituteForPersonId,
    ).toBe(marek.personId)
    const stored = await withClient(async (client) => {
      const { rows } = await client.query<{ completed_by_person_id: string | null; completed_at: Date | null }>(
        'select completed_by_person_id, completed_at from activities_occurrences where id = $1',
        [substituted.id],
      )
      return rows[0]
    })
    expect(stored?.completed_by_person_id).toBe(bartek.personId)
    expect(stored?.completed_at).toBeTruthy()

    // The administrator's reopen clears who closed it; the reopen's undo restores it.
    const reopened = await call<Coded>(request, 'POST', `/api/activities/occurrences/${substituted.id}/reopen`, admin, {
      data: { reason: 'Brakuje obecności' },
      headers: lock(closedByBartek.updatedAt),
    })
    expect(reopened.status, JSON.stringify(reopened.body)).toBe(200)
    expect((await detail(request, admin, substituted.id)).closedBy).toBeNull()
    const reopenLog = (await actionLogEntries(request, admin, substituted.id)).find(
      (entry) => entry.commandId === 'activities.occurrences.reopen',
    )
    expect(reopenLog?.undoToken).toBeTruthy()
    const undone = await undoByToken(request, admin, String(reopenLog?.undoToken))
    expect(undone.status(), await undone.text()).toBe(200)
    const restored = await detail(request, admin, substituted.id)
    expect(restored.status).toBe('done')
    expect(restored.closedBy).toEqual(closedByBartek.closedBy)

    // --- J-CS03 part 2: Marek closes a session Piotr really ran ---
    const wrong = await training(request, club, {
      groupId: family.zaki,
      placeId: family.poolPlace,
      name: 'Trening z Piotrem',
      date: today,
      coachPersonId: marek.personId,
    })
    const startedWrong = await startNow(request, club, wrong.id, { sameDay: true })
    const closedByMarek = await saveAttendanceList(
      request,
      marek.token,
      wrong.id,
      { entries: [], complete: true },
      startedWrong,
    )
    expect(closedByMarek.status, JSON.stringify(closedByMarek.body)).toBe(200)
    const done = await detail(request, coordinator.token, wrong.id)
    expect(done.closedBy).toMatchObject({ personId: marek.personId, name: 'Marek Trener' })
    expect(done.mayCorrectCoach).toBe(true)
    // Marek reads it as its coach: closed by him, and no correction for a coach.
    const marekView = await readCalendarItem(request, marek.token, wrong.id, 'as=coach')
    expect(marekView.status, JSON.stringify(marekView.body)).toBe(200)
    expect(marekView.body).toMatchObject({ mayCorrectCoach: false, closedBy: { personId: marek.personId } })

    // The options: Bartek led the overlapping done session, so he is busy; Piotr is free.
    const options = await call<Options>(
      request,
      'GET',
      `/api/activities/occurrences/${wrong.id}/coach-correction`,
      coordinator.token,
    )
    expect(options.status, JSON.stringify(options.body)).toBe(200)
    const byId = new Map((options.body?.items ?? []).map((item) => [item.id, item]))
    expect(byId.get(bartek.personId)?.busy?.occurrenceId).toBe(substituted.id)
    expect(byId.get(piotr.personId)?.busy).toBeNull()
    expect(byId.has(marek.personId)).toBe(false)

    // --- Refusals; nothing changes ---
    const asMarek = await correct(request, marek.token, wrong.id, done.updatedAt, {
      coachPersonId: piotr.personId,
      reason: CORRECTION_REASON,
    })
    expect(asMarek.status, JSON.stringify(asMarek.body)).toBe(403)
    const asPool = await correct(request, family.poolCoordinator.token, wrong.id, done.updatedAt, {
      coachPersonId: piotr.personId,
      reason: CORRECTION_REASON,
    })
    expect(asPool.status, JSON.stringify(asPool.body)).toBe(403)
    const short = await correct(request, coordinator.token, wrong.id, done.updatedAt, {
      coachPersonId: piotr.personId,
      reason: ' ab ',
    })
    expect(short.status, JSON.stringify(short.body)).toBe(400)
    const notCoach = await correct(request, coordinator.token, wrong.id, done.updatedAt, {
      coachPersonId: family.guardian.personId,
      reason: CORRECTION_REASON,
    })
    expect(notCoach.status, JSON.stringify(notCoach.body)).toBe(422)
    expect(notCoach.body?.code).toBe('coach_not_candidate')
    const same = await correct(request, coordinator.token, wrong.id, done.updatedAt, {
      coachPersonId: marek.personId,
      reason: CORRECTION_REASON,
    })
    expect(same.status, JSON.stringify(same.body)).toBe(422)
    expect(same.body?.code).toBe('occurrence_coach_unchanged')
    const busy = await correct(request, coordinator.token, wrong.id, done.updatedAt, {
      coachPersonId: bartek.personId,
      reason: CORRECTION_REASON,
    })
    expect(busy.status, JSON.stringify(busy.body)).toBe(409)
    expect(busy.body?.code).toBe('occurrence_coach_conflict')
    const planned = await training(request, club, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening jutrzejszy',
      date: addDays(calendarDate(), 2),
      coachPersonId: marek.personId,
    })
    const notDone = await correct(request, coordinator.token, planned.id, planned.updatedAt, {
      coachPersonId: piotr.personId,
      reason: CORRECTION_REASON,
    })
    expect(notDone.status, JSON.stringify(notDone.body)).toBe(422)
    expect(notDone.body?.code).toBe('correction_not_done')
    expect((await detail(request, admin, wrong.id)).coachPersonId).toBe(marek.personId)

    // --- The coordinator on the phone (375 px): "Correct coach" ---
    page.setDefaultTimeout(30_000)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 812 })
    coordinator.token = await getAuthToken(
      request,
      coordinator.email,
      await signInBrowser(page, request, club, coordinator.userId, coordinator.email),
    )
    await page.goto(`/club/occurrences/${wrong.id}?as=coordinator`)
    await expect(page.getByTestId('session-closed-by')).toContainText('Marek Trener')
    await page.getByTestId('club-session-correct-coach').click()
    const sheet = page.getByTestId('assign-coach-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId('assign-coach-option')).not.toHaveCount(0)
    const violations = await scanInColorSchemes(
      page,
      testInfo,
      '/club/occurrences/[id] correct coach sheet',
      async () => {
        await page.getByTestId('club-session-correct-coach').click()
        await expect(page.getByTestId('assign-coach-sheet')).toBeVisible()
      },
      { platformBaseline: true },
    )
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.reload()
    await page.getByTestId('club-session-correct-coach').click()
    // Saving with nothing chosen lists both problems and marks the reason.
    await sheet.getByTestId('assign-coach-submit').click()
    const problems = sheet.getByTestId('assign-coach-problems')
    await expect(problems.getByRole('listitem')).toHaveCount(2)
    await expect(sheet.getByTestId('assign-coach-reason')).toHaveAttribute('aria-invalid', 'true')
    // Bartek is disabled as busy; Piotr is chosen and the reason written.
    const busyOption = sheet.getByTestId('assign-coach-option').and(page.locator('[data-busy="true"]'))
    await expect(busyOption).toHaveCount(1)
    await expect(busyOption).toBeDisabled()
    await sheet.getByRole('radio', { name: /Piotr Pomocny/ }).check()
    await sheet.getByTestId('assign-coach-reason').fill(CORRECTION_REASON)
    await expect(problems).toHaveCount(0)
    // #1607: someone else changed the session meanwhile; the 409 keeps the sheet, the choice and the reason.
    await bumpVersion(wrong.id)
    await sheet.getByTestId('assign-coach-submit').click()
    await expect(sheet.getByTestId('assign-coach-problem')).toContainText(
      uiText('activities.substitutions.correct.conflict'),
    )
    await expect(sheet.getByTestId('assign-coach-reason')).toHaveValue(CORRECTION_REASON)
    await expect(sheet.getByTestId('assign-coach-submit')).toBeDisabled()
    await sheet.getByTestId('assign-coach-reload').click()
    await expect(sheet.getByTestId('assign-coach-problem')).toHaveCount(0)
    await expect(sheet.getByTestId('assign-coach-reason')).toHaveValue(CORRECTION_REASON)
    await expect(sheet.getByRole('radio', { name: /Piotr Pomocny/ })).toBeChecked()
    const answer = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/activities/occurrences/${wrong.id}/coach-correction`) &&
        response.request().method() === 'POST',
    )
    await sheet.getByTestId('assign-coach-submit').click()
    const corrected = await answer
    expect(corrected.status()).toBe(200)
    expect(((await corrected.json()) as Coded).kind).toBe('coach_corrected')
    await expect(
      page.getByText(uiText('activities.substitutions.correct.done', { params: { name: 'Piotr Pomocny' } })).first(),
    ).toBeVisible()
    await expect(
      page.getByTestId('club-session-history-entry').and(page.locator('[data-kind="coach_corrected"]')),
    ).toHaveCount(1)
    // #1607: the phone history shows the correction's reason, as the panel does.
    await expect(
      page.getByTestId('club-session-history-entry').and(page.locator('[data-kind="coach_corrected"]')),
    ).toContainText(uiText('activities.substitutions.history.reason', { params: { reason: CORRECTION_REASON } }))
    await expectNoPageOverflow(page)

    // The record: Piotr leads it, the entry keeps Marek and the reason; at rest the reason is encrypted.
    const after = await detail(request, admin, wrong.id)
    expect(after.coachPersonId).toBe(piotr.personId)
    expect(after.status).toBe('done')
    expect(after.closedBy?.personId).toBe(marek.personId)
    const entry = after.substitutions.at(-1)
    expect(entry).toMatchObject({
      kind: 'coach_corrected',
      previousCoachPersonId: marek.personId,
      newCoachPersonId: piotr.personId,
      reason: CORRECTION_REASON,
    })
    const atRest = await withClient(async (client) => {
      const { rows } = await client.query<{ reason: string | null; acting_role: string }>(
        `select reason, acting_role from activities_substitution_entries where occurrence_id = $1 and kind = 'coach_corrected'`,
        [wrong.id],
      )
      return rows
    })
    expect(atRest).toHaveLength(1)
    expect(atRest[0]?.acting_role).toBe('coordinator')
    expect(atRest[0]?.reason).toBeTruthy()
    expect(atRest[0]?.reason).not.toContain('Piotr')

    // The units report credits Piotr with the session Marek handed over; Bartek keeps his.
    const month = today.slice(0, 7)
    const report = await call<{ items?: ReportRow[] }>(
      request,
      'GET',
      `/api/activities/reports/coach-units?month=${month}`,
      admin,
    )
    expect(report.status, JSON.stringify(report.body)).toBe(200)
    const rowOf = (personId: string) => report.body?.items?.find((row) => row.personId === personId)
    expect(rowOf(piotr.personId)?.sessions).toContainEqual(
      expect.objectContaining({ id: wrong.id, role: 'taken_over' }),
    )
    expect(rowOf(marek.personId)?.sessions).toContainEqual(
      expect.objectContaining({ id: wrong.id, role: 'handed_over' }),
    )
    expect(rowOf(bartek.personId)?.sessions).toContainEqual(
      expect.objectContaining({ id: substituted.id, role: 'taken_over' }),
    )

    // --- #1607: the panel's "Correct coach" dialog keeps the reason after a 409 and saves after "Reload" ---
    const DESK_REASON = 'Marek jednak prowadził, potwierdzone'
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`/backend/activities/occurrences/${wrong.id}`)
    await page.getByTestId('occurrence-correct-coach-button').click()
    const dialog = page.getByTestId('assign-coach-dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('radio', { name: /Marek Trener/ }).check()
    await dialog.getByTestId('assign-coach-reason').fill(DESK_REASON)
    await bumpVersion(wrong.id)
    await dialog.getByTestId('assign-coach-submit').click()
    await expect(dialog.getByTestId('assign-coach-problem')).toContainText(
      uiText('activities.substitutions.correct.conflict'),
    )
    await expect(dialog.getByTestId('assign-coach-reason')).toHaveValue(DESK_REASON)
    await dialog.getByTestId('assign-coach-reload').click()
    await expect(dialog.getByTestId('assign-coach-problem')).toHaveCount(0)
    await expect(dialog.getByTestId('assign-coach-reason')).toHaveValue(DESK_REASON)
    const deskAnswer = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/activities/occurrences/${wrong.id}/coach-correction`) &&
        response.request().method() === 'POST',
    )
    await dialog.getByTestId('assign-coach-submit').click()
    expect((await deskAnswer).status()).toBe(200)
    await expect(dialog).toHaveCount(0)
    const back = await detail(request, admin, wrong.id)
    expect(back.coachPersonId).toBe(marek.personId)
    expect(back.substitutions.at(-1)).toMatchObject({ kind: 'coach_corrected', reason: DESK_REASON })

    // --- The month closes: a session of four months ago is no longer corrected ---
    await withClient(async (client) => {
      await client.query('update activities_occurrences set occurrence_date = $2 where id = $1', [
        wrong.id,
        addDays(calendarDate(), -125),
      ])
    })
    const old = await detail(request, admin, wrong.id)
    expect(old.mayCorrectCoach).toBe(false)
    const closedMonth = await correct(request, admin, wrong.id, old.updatedAt, {
      coachPersonId: marek.personId,
      reason: CORRECTION_REASON,
    })
    expect(closedMonth.status, JSON.stringify(closedMonth.body)).toBe(422)
    expect(closedMonth.body?.code).toBe('correction_window_closed')
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
