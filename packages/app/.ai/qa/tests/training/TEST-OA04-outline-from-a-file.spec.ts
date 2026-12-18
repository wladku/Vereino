import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { addDays, createActivity, safeDay, weekdayOf } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { call, calendarDate, createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { createOutlineFromFile, readOutlineFiles } from '../_fixtures/outline-files'
import { phoneJpeg } from '../_fixtures/pictures'
import { pdf } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// Training outline attachments spec TEST-OA04 (REQ-OA04, AC-OA04, J-OA01, DD-OA05, DD-OA08; #1733) and the phase 2 exit
// gate: from the session page a coach on a 375 px phone taps "From a file", takes a photo and saves — at most four taps
// from Today — and the session's card shows the outline with the file: the topic is the file's name, the length the
// session's, the age category empty. A second outline for the same session answers 409 `outline_exists` and stores
// no file. Through the API: a PDF for a recurring activity becomes its series outline and every planned session's copy
// lists the file; a file-only outline is edited without an age category; a wrong file is refused with its code; the
// new outline page offers "From a file" and the file-only editor shows its files first. Both languages, light and dark.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type OutlineRead = {
  id: string
  updatedAt: string
  topic: string
  ageCategory: string
  durationMinutes: number
  occurrenceId: string | null
  files: { attachmentId: string; fileName: string; kind: string }[]
}

test('TEST-OA04 a coach links a photo of a paper outline to a session in one step; the outline is file-only', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-oa04')
  try {
    const family = await familyFor(request, club)
    const today = calendarDate()
    const activity = await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Trening Żaków',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: addDays(today, 4),
      startTime: '17:00',
      endTime: '18:30',
    })
    const session = (await sessionsOf(request, club, activity.id)).at(0)
    if (!session) throw new Error('[test] the training has no session')

    // --- The phone: the session page → "From a file" → a photo → "Save" ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    const password = await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    const coach = await getAuthToken(request, family.coach.email, password)
    await page.goto(`/club/occurrences/${session.id}?as=coach`)
    const widget = page.getByTestId('training-session-outline')
    await expect(widget.getByTestId('training-widget-none')).toBeVisible()
    await widget.getByTestId('training-widget-from-file').click()
    const sheet = widget.getByTestId('training-from-file-sheet')
    await expect(sheet.getByTestId('training-from-file-duration')).toHaveValue('90')
    // "Save" without a file names the missing field.
    await sheet.getByTestId('training-from-file-save').click()
    await expect(sheet.getByTestId('training-from-file-problems')).toBeVisible()
    await expect(sheet.getByTestId('training-from-file-input')).toHaveAttribute('aria-invalid', 'true')
    await sheet.getByTestId('training-from-file-input').setInputFiles({ ...phoneJpeg(), name: 'Konspekt wtorek.jpg' })
    await expect(sheet.getByTestId('training-from-file-preview')).toBeVisible()
    await sheet.getByTestId('training-from-file-save').click()
    await expect(widget.getByTestId('training-widget-topic')).toContainText('Konspekt wtorek')
    await expect(widget.getByTestId('training-widget-file-count')).toContainText('1')
    await expect(widget.getByTestId('training-file-name')).toContainText('Konspekt wtorek.jpg')

    const listed = await call<{ items?: { id: string }[] }>(
      request,
      'GET',
      `/api/training/outlines?occurrenceId=${session.id}`,
      coach,
    )
    expect(listed.status).toBe(200)
    expect(listed.body?.items).toHaveLength(1)
    const outlineId = String(listed.body?.items?.[0]?.id)
    const read = await call<OutlineRead>(request, 'GET', `/api/training/outlines/${outlineId}`, coach)
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(read.body?.topic).toBe('Konspekt wtorek')
    expect(read.body?.ageCategory).toBe('')
    expect(read.body?.durationMinutes).toBe(90)
    expect(read.body?.occurrenceId).toBe(session.id)
    expect(read.body?.files).toHaveLength(1)
    expect(read.body?.files[0]?.kind).toBe('photo')
    // The photo is stored without its location (DD-OA04).
    const stored = await request.get(
      `/api/training/outlines/${outlineId}/files/${String(read.body?.files[0]?.attachmentId)}`,
      {
        headers: { authorization: `Bearer ${coach}` },
      },
    )
    expect(stored.status()).toBe(200)
    expect((await stored.body()).toString('binary')).not.toContain('SECRET-PITCH')

    // A second outline for the same session: 409, and the refused upload leaves no outline behind.
    const second = await createOutlineFromFile(request, coach, pdf('Drugi.pdf'), { occurrenceId: session.id })
    expect(second.status, JSON.stringify(second.body)).toBe(409)
    expect(second.body?.code).toBe('outline_exists')
    // A file that is not a PDF or a photo by its bytes.
    const html = await createOutlineFromFile(request, coach, {
      name: 'plan.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('<html><body>plan</body></html>'),
    })
    expect(html.status, JSON.stringify(html.body)).toBe(422)
    expect(html.body?.code).toBe('outline_file_format_unsupported')
    const mine = await call<{ items?: unknown[] }>(request, 'GET', '/api/training/outlines?view=mine', coach)
    expect(mine.body?.items).toEqual([])

    // The file-only outline is edited without an age category (the update accepts an empty one).
    const edited = await call<{ updatedAt: string }>(request, 'PUT', '/api/training/outlines', coach, {
      headers: { 'x-om-ext-optimistic-lock-expected-updated-at': String(read.body?.updatedAt) },
      data: { id: outlineId, topic: 'Konspekt z kartki', ageCategory: '' },
    })
    expect(edited.status, JSON.stringify(edited.body)).toBe(200)

    // --- A recurring activity: the PDF becomes its series outline, and each planned session's copy lists it ---
    const first = safeDay(undefined, 3)
    const series = await createActivity(request, club.adminToken, {
      groupId: family.zaki,
      name: 'Cykl Żaków',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      recurrenceRule: `FREQ=WEEKLY;BYDAY=${weekdayOf(first)};UNTIL=${addDays(first, 14).replace(/-/g, '')}`,
      startsOn: first,
      startTime: '16:00',
      endTime: '17:00',
    })
    const fromPdf = await createOutlineFromFile(request, coach, pdf('Program cyklu.pdf'), {
      activityId: series.id,
      topic: 'Program jesienny',
      ageCategory: 'U9',
    })
    expect(fromPdf.status, JSON.stringify(fromPdf.body)).toBe(201)
    expect(fromPdf.body?.file?.kind).toBe('pdf')
    const seriesRead = await call<OutlineRead>(
      request,
      'GET',
      `/api/training/outlines/${String(fromPdf.body?.id)}`,
      coach,
    )
    expect(seriesRead.body?.topic).toBe('Program jesienny')
    expect(seriesRead.body?.ageCategory).toBe('U9')
    expect(seriesRead.body?.durationMinutes).toBe(60)
    const copyIds = fromPdf.body?.copyIds ?? []
    expect(copyIds).toHaveLength(3)
    for (const copyId of copyIds) {
      const copy = await readOutlineFiles(request, coach, copyId)
      expect(copy.files.map((file) => file.attachmentId)).toEqual([fromPdf.body?.file?.attachmentId])
    }

    // --- The new outline page offers "From a file"; an own file-only outline opens with its files first ---
    await page.goto('/club/training/outlines/new')
    await page.getByTestId('training-new-from-file').click()
    const ownSheet = page.getByTestId('training-from-file-sheet')
    await ownSheet.getByTestId('training-from-file-input').setInputFiles(pdf('Moje ćwiczenia.pdf'))
    await ownSheet.getByTestId('training-from-file-save').click()
    await expect(page).toHaveURL(/\/club\/training\/outlines\/[0-9a-f-]{36}$/)
    await expect(page.getByTestId('training-outline-title')).toHaveText('Moje ćwiczenia')
    await expect(page.getByTestId('training-outline-type-optional')).toBeVisible()
    await expect(page.getByTestId('training-files').getByTestId('training-file')).toHaveCount(1)
    await expect(page.getByTestId('training-outline-age')).not.toHaveAttribute('required', '')
    const ownUrl = page.url()

    // --- Both languages, light and dark: the session sheet and the file-only editor pass axe and fit the phone ---
    await prepareForAccessibilityScan(page)
    for (const locale of ['en', 'pl'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
      await page.goto(ownUrl)
      expect(
        await scanInColorSchemes(page, testInfo, `/club/training/outlines/[id] file-only (${locale})`, async () => {
          await expect(page.getByTestId('training-outline-type-optional')).toHaveText(
            uiText('training.fromFile.typeOptional', { exact: true }),
          )
        }),
      ).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto('/club/training/outlines/new')
      expect(
        await scanInColorSchemes(page, testInfo, `/club/training/outlines/new from a file (${locale})`, async () => {
          // The reload of each colour scheme starts on the typed editor again.
          await page.getByTestId('training-new-from-file').click()
          await expect(page.getByTestId('training-from-file-sheet')).toBeVisible()
        }),
      ).toEqual({})
      await page.emulateMedia({ colorScheme: 'light' })
      await expectNoPageOverflow(page)
      await page.setViewportSize({ width: 375, height: 812 })
    }
  } finally {
    await club.cleanup()
  }
})
