import { expect, test, type Page } from '@playwright/test'
import { undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import { prepareForAccessibilityScan, scanInColorSchemes, expectNoPageOverflow } from '../_fixtures/axe'
import { familyFor, saveAttendanceList } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { competitionSession, plain, readResults, saveResults, sessionVersion } from '../_fixtures/competitions'
import { actionLogEntries } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// TEST-AD09 (any-discipline spec REQ-AD08, AC-AD05, J-AD02; #1503): the coach of a started competition records a place
// and a time for two children; an unchanged page version answers 409; a competition tomorrow 409 `score_before_start`;
// a training 422 `result_not_applicable`; a person not on the list 422 `result_person_not_in_session`; a row with
// neither a place nor a value 422 `result_empty`; another group's coach 403; a save leaving a child out clears its
// result; the undo of the last save restores it. In the browser (375 px, both locales, light and dark) the coach block
// shows the results card: the absent child is greyed, a wrong place is marked at the field, a save shows the result.
test.describe.configure({ timeout: 420_000 })

function watch(page: Page): { errors: string[] } {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', (response) => {
    const url = response.url()
    if (url.includes('/api/') && (response.status() === 403 || response.status() === 404)) {
      errors.push(`${String(response.status())} ${url}`)
    }
  })
  return { errors }
}

test('TEST-AD09 the coach records results of a started competition; refusals; the undo; the results card', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-ad09')
  try {
    const family = await familyFor(request, club)
    const coach = family.coach.token
    const competition = await competitionSession(request, club, family)
    const tomorrow = await competitionSession(request, club, family, {
      name: 'Mityng jutro',
      started: false,
      startTime: '13:00',
    })
    const training = await competitionSession(request, club, family, {
      name: 'Trening',
      type: 'training',
      startTime: '16:00',
    })
    const hania = family.younger.personId
    const kuba = family.elder.personId

    // --- The coach records a place and a time ---
    const first = await saveResults(
      request,
      coach,
      competition,
      [
        { personId: hania, place: 2, value: ' 0:41,27 ' },
        { personId: kuba, value: '0:44,02' },
      ],
      await sessionVersion(request, coach, competition),
    )
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    expect(first.body?.readAs).toBe('staff')
    expect(plain(first.body?.items)).toEqual(
      [
        { personId: hania, place: 2, value: '0:41,27' },
        { personId: kuba, place: null, value: '0:44,02' },
      ].sort((a, b) => a.personId.localeCompare(b.personId)),
    )
    expect(first.body?.items.find((item) => item.personId === hania)?.personName).toBe(
      `${family.younger.firstName} ${family.younger.lastName}`,
    )
    // The page's version from before the save is stale now.
    const stalePage = await saveResults(
      request,
      coach,
      competition,
      [{ personId: hania, place: 1 }],
      '2020-01-01T00:00:00.000Z',
    )
    expect(stalePage.status, JSON.stringify(stalePage.body)).toBe(409)
    const noVersion = await saveResults(request, coach, competition, [{ personId: hania, place: 1 }], null)
    expect(noVersion.status, JSON.stringify(noVersion.body)).toBe(400)

    // --- Refusals ---
    const early = await saveResults(
      request,
      coach,
      tomorrow,
      [{ personId: hania, place: 1 }],
      await sessionVersion(request, coach, tomorrow),
    )
    expect(early.status, JSON.stringify(early.body)).toBe(409)
    expect(early.body?.code).toBe('score_before_start')
    const notCompetition = await saveResults(
      request,
      coach,
      training,
      [{ personId: hania, place: 1 }],
      await sessionVersion(request, coach, training),
    )
    expect(notCompetition.status, JSON.stringify(notCompetition.body)).toBe(422)
    expect(notCompetition.body?.code).toBe('result_not_applicable')
    const outsider = await saveResults(
      request,
      coach,
      competition,
      [{ personId: family.instructor.personId, place: 1 }],
      await sessionVersion(request, coach, competition),
    )
    expect(outsider.status, JSON.stringify(outsider.body)).toBe(422)
    expect(outsider.body?.code).toBe('result_person_not_in_session')
    const empty = await saveResults(
      request,
      coach,
      competition,
      [{ personId: hania, place: null, value: '  ' }],
      await sessionVersion(request, coach, competition),
    )
    expect(empty.status, JSON.stringify(empty.body)).toBe(422)
    expect(empty.body?.code).toBe('result_empty')
    const twice = await saveResults(
      request,
      coach,
      competition,
      [
        { personId: hania, place: 1 },
        { personId: hania, place: 2 },
      ],
      await sessionVersion(request, coach, competition),
    )
    expect(twice.status, JSON.stringify(twice.body)).toBe(400)
    const foreign = await saveResults(
      request,
      family.instructor.token,
      competition,
      [{ personId: hania, place: 1 }],
      await sessionVersion(request, coach, competition),
    )
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(403)
    expect(plain((await readResults(request, coach, competition)).body?.items)).toHaveLength(2)

    // --- The administrator's save leaves Kuba out (his result is cleared); its undo restores it ---
    const adminSave = await saveResults(
      request,
      club.adminToken,
      competition,
      [{ personId: hania, place: 1, value: '0:40,90' }],
      await sessionVersion(request, coach, competition),
    )
    expect(adminSave.status, JSON.stringify(adminSave.body)).toBe(200)
    expect(plain(adminSave.body?.items)).toEqual([{ personId: hania, place: 1, value: '0:40,90' }])
    const log = (await actionLogEntries(request, club.adminToken, competition)).find(
      (entry) => entry.commandId === 'activities.occurrences.record_results',
    )
    expect(log?.undoToken).toBeTruthy()
    const undone = await undoByToken(request, club.adminToken, String(log?.undoToken))
    expect(undone.status(), await undone.text()).toBe(200)
    expect(plain((await readResults(request, coach, competition)).body?.items)).toEqual(plain(first.body?.items))

    // --- The results card in the browser: Kuba present, Hania present, the other child absent ---
    const marked = await saveAttendanceList(
      request,
      club.adminToken,
      competition,
      {
        entries: [
          { personId: hania, actual: 'present' },
          { personId: kuba, actual: 'present' },
          { personId: family.other.child.personId, actual: 'absent' },
        ],
      },
      await sessionVersion(request, coach, competition),
    )
    expect(marked.status, JSON.stringify(marked.body)).toBe(200)

    const coachPage = watch(page)
    page.setDefaultTimeout(30_000)
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await prepareForAccessibilityScan(page)
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto(`/club/occurrences/${competition}`)
    const origin = new URL(page.url()).origin
    for (const locale of ['pl', 'en'] as const) {
      await page.context().addCookies([{ name: 'locale', value: locale, url: origin }])
      await page.goto(`/club/occurrences/${competition}`)
      const form = page.getByTestId('results-form')
      await expect(form).toBeVisible()
      await expect(form.getByTestId('results-row')).toHaveCount(2)
      await expect(
        form.locator(`[data-testid="results-row-absent"][data-person-id="${family.other.child.personId}"]`),
      ).toBeVisible()
      await expect(form.locator(`[data-person-id="${hania}"]`).getByTestId('results-place')).toHaveValue('2')
      await expect(form.locator(`[data-person-id="${kuba}"]`).getByTestId('results-value')).toHaveValue('0:44,02')
      await expectNoPageOverflow(page)
    }
    // A wrong place is marked at its field and nothing is saved.
    const form = page.getByTestId('results-form')
    const kubaPlace = form.locator(`[data-person-id="${kuba}"]`).getByTestId('results-place')
    await kubaPlace.fill('0')
    await form.getByTestId('results-save').click()
    await expect(kubaPlace).toHaveAttribute('aria-invalid', 'true')
    await expect(kubaPlace).toBeFocused()
    await expect(page.getByTestId('results-problems')).toBeVisible()
    await kubaPlace.fill('3')
    await expect(kubaPlace).not.toHaveAttribute('aria-invalid', 'true')
    await form.getByTestId('results-save').click()
    await expect(page.getByTestId('club-session-announcement')).toHaveText(uiText('activities.results.saved'))
    await page.reload()
    await expect(
      page.getByTestId('results-form').locator(`[data-person-id="${kuba}"]`).getByTestId('results-place'),
    ).toHaveValue('3')

    const violations = await scanInColorSchemes(page, testInfo, '/club/occurrences/[id] (results card)', async () => {
      await expect(page.getByTestId('results-form')).toBeVisible()
    })
    expect(violations).toEqual({})
    expect(coachPage.errors).toEqual([])
  } finally {
    await club.cleanup()
  }
})
