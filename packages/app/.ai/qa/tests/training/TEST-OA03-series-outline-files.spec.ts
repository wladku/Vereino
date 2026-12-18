import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, createActivity, getActivity, safeDay, updateActivity, weekdayOf } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { call, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { outlineContent } from '../_fixtures/library'
import { OUTLINE_LOCK_HEADER, attachOutlineFile, type OutlineFileView } from '../_fixtures/outline-files'
import { pdf } from '../_fixtures/publication'

// Training outline attachments spec TEST-OA03 (REQ-OA05, REQ-OA02, AC-OA05, BR-OA2, BR-OA4; #1732): a weekly training
// with a series outline. A PDF attached to the series outline reaches the session that the series gets next (its copy
// lists the file and serves it, and the session card shows the paperclip count). Removing the file from the series keeps
// the stored file while the copy still lists it; deleting that copy releases it. A session that ended more than 72 hours
// ago refuses a file on its outline (409 `outline_locked`).
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type Item = { id: string; updatedAt: string }
const LOCK = OUTLINE_LOCK_HEADER
const attach = attachOutlineFile

async function copiesOf(request: APIRequestContext, token: string, occurrenceId: string): Promise<Item[]> {
  const listed = await call<{ items?: Item[] }>(
    request,
    'GET',
    `/api/training/outlines?occurrenceId=${occurrenceId}`,
    token,
  )
  expect(listed.status, JSON.stringify(listed.body)).toBe(200)
  return listed.body?.items ?? []
}

async function attachmentExists(id: string): Promise<boolean> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      'select count(*)::text as count from attachments where id = $1',
      [id],
    )
    return Number(result.rows[0]?.count ?? 0) > 0
  })
}

test('TEST-OA03 series outline files reach new session copies, stay while referenced and respect the lock', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-oa03')
  try {
    const family = await familyFor(request, club)
    const coordinator = family.academyCoordinator.token
    const coach = family.coach.token
    const first = safeDay(undefined, 3)
    const activity = await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Trening Żaków',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(first)};UNTIL=${addDays(first, 21).replace(/-/g, '')}`,
      startsOn: first,
      startTime: '17:00',
      endTime: '18:00',
    })
    const sessions = await sessionsOf(request, club, activity.id)
    expect(sessions).toHaveLength(4)
    const [s1, , , s4] = sessions
    const series = await call<{ id: string; updatedAt: string }>(
      request,
      'POST',
      '/api/training/outlines',
      coordinator,
      {
        data: { ...outlineContent('Cykl z plikiem'), activityId: activity.id },
      },
    )
    expect(series.status, JSON.stringify(series.body)).toBe(201)
    const seriesId = String(series.body?.id)

    // Shorten the series by a week (the last session and its unedited copy go), then attach a PDF to the series.
    const before = await getActivity(request, club.adminToken, activity.id)
    const shortened = await updateActivity(
      request,
      club.adminToken,
      { id: activity.id, endsOn: addDays(first, 14) },
      before.body?.updatedAt,
    )
    expect(shortened.status, JSON.stringify(shortened.body)).toBe(200)
    await expect.poll(async () => (await copiesOf(request, coach, s4.id)).length, { timeout: 60_000 }).toBe(0)
    const added = await attach(request, coordinator, seriesId, String(series.body?.updatedAt), pdf('Program cyklu.pdf'))
    expect(added.status, JSON.stringify(added.body)).toBe(201)
    const file = added.body?.file as OutlineFileView
    // An existing copy keeps its own content: the file is not pushed into it.
    const [firstCopy] = await copiesOf(request, coach, s1.id)
    const firstRead = await call<{ files: OutlineFileView[] }>(
      request,
      'GET',
      `/api/training/outlines/${firstCopy.id}`,
      coach,
    )
    expect(firstRead.body?.files).toEqual([])

    // --- Extending the series again: the new session's copy shares the series outline's file ---
    const current = await getActivity(request, club.adminToken, activity.id)
    const extended = await updateActivity(
      request,
      club.adminToken,
      { id: activity.id, endsOn: addDays(first, 21) },
      current.body?.updatedAt,
    )
    expect(extended.status, JSON.stringify(extended.body)).toBe(200)
    const newSession = (await sessionsOf(request, club, activity.id)).find(
      (session) => String(session.occurrenceDate) === addDays(first, 21),
    )
    if (!newSession) throw new Error('[test] the extended series has no new session')
    await expect.poll(async () => (await copiesOf(request, coach, newSession.id)).length, { timeout: 60_000 }).toBe(1)
    const [copy] = await copiesOf(request, coach, newSession.id)
    const copyRead = await call<{ files: OutlineFileView[] }>(
      request,
      'GET',
      `/api/training/outlines/${copy.id}`,
      coach,
    )
    expect(copyRead.body?.files.map((item) => item.attachmentId)).toEqual([file.attachmentId])
    const served = await request.get(String(copyRead.body?.files[0]?.url), {
      headers: { authorization: `Bearer ${coach}` },
    })
    expect(served.status()).toBe(200)
    expect(served.headers()['content-type']).toBe('application/pdf')

    // The session card shows the paperclip count and the file.
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto(`/club/occurrences/${newSession.id}?as=coach`)
    const widget = page.getByTestId('training-session-outline')
    await expect(widget.getByTestId('training-widget-file-count')).toContainText('1')
    await expect(widget.getByTestId('training-file-name')).toContainText('Program cyklu.pdf')

    // --- Removing the file from the series keeps the stored file: the copy still lists it ---
    const seriesNow = await call<Item>(request, 'GET', `/api/training/outlines/${seriesId}`, coordinator)
    const removed = await call(
      request,
      'DELETE',
      `/api/training/outlines/${seriesId}/files/${file.attachmentId}`,
      coordinator,
      {
        headers: { [LOCK]: String(seriesNow.body?.updatedAt) },
      },
    )
    expect(removed.status, JSON.stringify(removed.body)).toBe(200)
    expect(await attachmentExists(file.attachmentId)).toBe(true)
    const stillServed = await request.get(String(copyRead.body?.files[0]?.url), {
      headers: { authorization: `Bearer ${club.adminToken}` },
    })
    expect(stillServed.status()).toBe(200)

    // --- Deleting the last outline that lists it releases the file ---
    const copyNow = await call<Item>(request, 'GET', `/api/training/outlines/${copy.id}`, club.adminToken)
    const deleted = await call(request, 'DELETE', `/api/training/outlines?id=${copy.id}`, club.adminToken, {
      headers: { [LOCK]: String(copyNow.body?.updatedAt) },
    })
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200)
    await expect.poll(() => attachmentExists(file.attachmentId), { timeout: 30_000 }).toBe(false)

    // --- A session that ended more than 72 hours ago: its outline refuses a file ---
    await withClient((client) =>
      client.query(
        "update activities_occurrences set start_at = now() - interval '5 days', end_at = now() - interval '5 days' + interval '1 hour' where id = $1",
        [s1.id],
      ),
    )
    const locked = await call<Item>(request, 'GET', `/api/training/outlines/${firstCopy.id}`, club.adminToken)
    const refused = await attach(
      request,
      club.adminToken,
      firstCopy.id,
      String(locked.body?.updatedAt),
      pdf('Za pozno.pdf'),
    )
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body?.code).toBe('outline_locked')
  } finally {
    await club.cleanup()
  }
})
