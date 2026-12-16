import { expect, test, type APIRequestContext } from '@playwright/test'
import { undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import {
  addDays,
  createActivity,
  getActivity,
  getOccurrence,
  moveOccurrence,
  postActivity,
} from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { calendarDate, type Club } from '../_fixtures/club'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  addSzspEventType,
  certifyClub,
  deleteSzspEventType,
  mondayOf,
  szspEventTypes,
  szspList,
  updateSzspEventType,
  type SzspEventTypeRow,
} from '../_fixtures/szsp'
import { actionLogEntries } from '../_fixtures/people'
import { uiText } from '../_fixtures/ui-text'

// SZSP copy view spec TEST-SZ04 (REQ-SZ05, REQ-SZ06, J-SZ03; owner decision on #1021): a silver club turns certification
// on and gets the default SZSP dictionary (the subtypes of PZPN's manuals, #1342); the club administrator adds a subtype
// and deactivates another (a stale edit answers 409, a duplicate code 409, a coach 403). A training series carries a
// type and subtype of the dictionary (an unknown or deactivated code answers 400); a single 2 h 30 match session proposes
// the match type (not billable) with the "longer than 2 hours" warning. The coach files that match as an ordinary
// training: it stays in its series, the view shows the session's type and both warnings; as an internal game ("Mecz" /
// "gra wewnętrzna") it proposes that topic, is not billable and has no `match_as_training` warning. A session
// of a class group carries no SZSP facts. In the browser the coach's session edit shows the pickers and the warnings
// (375 px), and the club settings list the dictionary. The series create form (#1108) offers the pickers for a team of the
// school only (`schoolTeam` of the dictionary read; a group of another club 404) and saves the chosen pair (375 px).
// Deleting an entry (REQ-SZ12, SZ-AC-10; #1639): an unused entry is deleted for good against its version (stale 409, no
// version 400, coach 403), written to the action log and undoable; a type with subtypes, a code a series stores and a
// code only a session stores answer 409 `szsp_code_in_use`. In the settings the administrator deletes an unused entry
// after a confirmation, and a used one shows the 409 at its row.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

async function oneSession(request: APIRequestContext, club: Club, activityId: string): Promise<string> {
  const session = (await sessionsOf(request, club, activityId)).at(0)
  if (!session) throw new Error(`[test] activity ${activityId} has no session`)
  return session.id
}

function row(items: SzspEventTypeRow[] | undefined, code: string): SzspEventTypeRow {
  const found = items?.find((item) => item.code === code)
  if (!found) throw new Error(`[test] no SZSP entry ${code}`)
  return found
}

test('TEST-SZ04 SZSP type and subtype: club dictionary, series and session types, kind defaults, warnings', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'test-sz04')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate()
    await certifyClub(request, club, 'silver', [family.academy])

    // --- The dictionary: seeded when certification is turned on ---
    await expect.poll(async () => (await szspEventTypes(request, admin)).body?.seeded, { timeout: 30_000 }).toBe(true)
    const seeded = (await szspEventTypes(request, admin)).body
    expect(seeded?.level).toBe('silver')
    expect(row(seeded?.items, 'trening')).toMatchObject({ parentCode: null, kind: 'training', billable: true })
    expect(row(seeded?.items, 'trening_zwykly')).toMatchObject({ parentCode: 'trening', label: 'Trening zwykły' })
    expect(row(seeded?.items, 'mecz_gra_wewnetrzna')).toMatchObject({
      parentCode: 'mecz',
      kind: 'match',
      billable: false,
      topic: 'gra wewnętrzna',
    })
    expect(row(seeded?.items, 'mecz')).toMatchObject({ kind: 'match', billable: false })
    // The camp's "Turniej" joined the default in version 2026-12-12-camp-tournament (#1526).
    expect(row(seeded?.items, 'oboz_turniej')).toMatchObject({ parentCode: 'oboz', kind: 'match', billable: false })
    expect(seeded?.items?.filter((item) => item.parentCode !== null)).toHaveLength(14)

    // `groupId` (#1108): whether that group is a team of the school; a group unknown in the club answers 404.
    expect((await szspEventTypes(request, admin)).body?.schoolTeam).toBeNull()
    expect((await szspEventTypes(request, admin, family.zaki)).body?.schoolTeam).toBe(true)
    expect((await szspEventTypes(request, admin, family.poolGroup)).body?.schoolTeam).toBe(false)
    const strange = await szspEventTypes(request, admin, '00000000-0000-4000-8000-000000000000')
    expect(strange.status).toBe(404)
    expect(strange.body?.code).toBe('report_group_not_found')

    // The coach neither reads (no `activities.view`) nor edits it.
    expect((await szspEventTypes(request, family.coach.token)).status).toBe(403)
    expect(
      (await addSzspEventType(request, family.coach.token, { code: 'x', label: 'X', kind: 'training' })).status,
    ).toBe(403)

    // The administrator adds a subtype; a duplicate code 409, a subtype as parent 400.
    const added = await addSzspEventType(request, admin, {
      code: 'trening_wlasny',
      label: 'Trening własny klubu',
      parentCode: 'trening',
      kind: 'training',
      billable: true,
    })
    expect(added.status, JSON.stringify(added.body)).toBe(201)
    const duplicate = await addSzspEventType(request, admin, { code: 'mecz', label: 'Mecz 2', kind: 'match' })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body?.code).toBe('szsp_entry_duplicate')
    const badParent = await addSzspEventType(request, admin, {
      code: 'pod_podtyp',
      label: 'Podtyp podtypu',
      parentCode: 'trening_zwykly',
      kind: 'training',
    })
    expect(badParent.status).toBe(400)
    expect(badParent.body?.code).toBe('szsp_entry_parent_invalid')

    // Deactivating an entry; a stale version answers 409.
    const championship = row(seeded?.items, 'mecz_mistrzowski')
    const deactivated = await updateSzspEventType(request, admin, String(championship.id), {
      isActive: false,
      updatedAt: championship.updatedAt,
    })
    expect(deactivated.status, JSON.stringify(deactivated.body)).toBe(200)
    const stale = await updateSzspEventType(request, admin, String(championship.id), {
      label: 'Mecz mistrzowski (stary)',
      updatedAt: championship.updatedAt,
    })
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)

    // --- Deleting an entry (REQ-SZ12, #1639) ---
    const mistake = await addSzspEventType(request, admin, {
      code: 'trening_pomylka',
      label: 'Trening dodany przez pomyłkę',
      parentCode: 'trening',
      kind: 'training',
    })
    expect(mistake.status, JSON.stringify(mistake.body)).toBe(201)
    const mistakeId = String(mistake.body?.id)
    expect((await deleteSzspEventType(request, family.coach.token, mistakeId, mistake.body?.updatedAt)).status).toBe(
      403,
    )
    const noVersion = await deleteSzspEventType(request, admin, mistakeId)
    expect(noVersion.status, JSON.stringify(noVersion.body)).toBe(400)
    expect(noVersion.body?.code).toBe('lock_token_required')
    const staleDelete = await deleteSzspEventType(request, admin, mistakeId, '2020-01-01T00:00:00.000Z')
    expect(staleDelete.status, JSON.stringify(staleDelete.body)).toBe(409)
    const deleted = await deleteSzspEventType(request, admin, mistakeId, mistake.body?.updatedAt)
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200)
    const codesNow = async () => ((await szspEventTypes(request, admin)).body?.items ?? []).map((item) => item.code)
    expect(await codesNow()).not.toContain('trening_pomylka')
    expect((await deleteSzspEventType(request, admin, mistakeId, mistake.body?.updatedAt)).status).toBe(404)
    // The delete is in the action log and its undo puts the entry back with its id.
    const deleteEntry = (await actionLogEntries(request, admin, mistakeId)).find(
      (item) => item.commandId === 'activities.szsp_event_types.delete',
    )
    expect(deleteEntry?.undoToken, 'the delete is in the action log and undoable').toBeTruthy()
    const undone = await undoByToken(request, admin, String(deleteEntry?.undoToken))
    expect(undone.ok(), `undo ${String(undone.status())} ${await undone.text()}`).toBe(true)
    const restored = row((await szspEventTypes(request, admin)).body?.items, 'trening_pomylka')
    expect(restored).toMatchObject({ id: mistakeId, parentCode: 'trening', label: 'Trening dodany przez pomyłkę' })
    // A type with subtypes answers 409 `szsp_code_in_use`.
    const trainingType = row(seeded?.items, 'trening')
    const typeInUse = await deleteSzspEventType(request, admin, String(trainingType.id), trainingType.updatedAt)
    expect(typeInUse.status, JSON.stringify(typeInUse.body)).toBe(409)
    expect(typeInUse.body?.code).toBe('szsp_code_in_use')

    // --- Series: the type and subtype of the dictionary; unknown or deactivated codes 400 ---
    const day = addDays(mondayOf(today), 8)
    const series = {
      groupId: family.zaki,
      name: 'Trening SZ04',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: day,
      startTime: '17:00',
      endTime: '18:30',
    }
    const unknown = await postActivity(request, admin, { ...series, szspEventType: 'brak' })
    expect(unknown.status, JSON.stringify(unknown.body)).toBe(400)
    expect(unknown.body?.code).toBe('szsp_type_unknown')
    const inactive = await postActivity(request, admin, {
      ...series,
      szspEventType: 'mecz',
      szspEventSubtype: 'mecz_mistrzowski',
    })
    expect(inactive.status, JSON.stringify(inactive.body)).toBe(400)
    const training = await createActivity(request, admin, {
      ...series,
      szspEventType: 'trening',
      szspEventSubtype: 'trening_wlasny',
    })
    const trainingSession = await oneSession(request, club, training.id)
    const trainingDetail = await getActivity(request, admin, training.id)
    expect(trainingDetail.body).toMatchObject({ szspEventType: 'trening', szspEventSubtype: 'trening_wlasny' })
    expect(Array.isArray((trainingDetail.body as { szspDictionary?: unknown }).szspDictionary)).toBe(true)
    // A code the series stores cannot be deleted.
    const own = row((await szspEventTypes(request, admin)).body?.items, 'trening_wlasny')
    const seriesInUse = await deleteSzspEventType(request, admin, String(own.id), own.updatedAt)
    expect(seriesInUse.status, JSON.stringify(seriesInUse.body)).toBe(409)
    expect(seriesInUse.body?.code).toBe('szsp_code_in_use')

    // A single 2 h 30 match: the kind proposes the match type, not billable, with the 2-hour warning.
    const match = await createActivity(request, admin, {
      ...series,
      name: 'Mecz SZ04',
      type: 'match',
      startsOn: addDays(day, 4),
      startTime: '10:00',
      endTime: '12:30',
    })
    const matchSession = await oneSession(request, club, match.id)
    const query = { groupId: family.zaki, from: mondayOf(today), to: addDays(mondayOf(today), 20) }
    const first = await szspList(request, family.coach.token, query)
    expect(first.items.find((item) => item.occurrenceId === trainingSession)).toMatchObject({
      type: 'trening',
      typeLabel: 'Trening',
      subtype: 'trening_wlasny',
      subtypeLabel: 'Trening własny klubu',
      typeSource: 'series',
      billable: true,
      warnings: [],
      topic: 'Trening SZ04',
    })
    expect(first.items.find((item) => item.occurrenceId === matchSession)).toMatchObject({
      type: 'mecz',
      subtype: null,
      typeSource: 'default',
      billable: false,
      warnings: ['over_two_hours'],
    })

    // --- The coach files the match as an ordinary training (J-SZ03): SZSP would reject a league match there ---
    const before = await getOccurrence(request, admin, matchSession)
    expect(before.status, JSON.stringify(before.body)).toBe(200)
    const filed = await moveOccurrence(
      request,
      family.coach.token,
      matchSession,
      { szspEventType: 'trening', szspEventSubtype: 'trening_zwykly' },
      String(before.body?.updatedAt),
    )
    expect(filed.status, JSON.stringify(filed.body)).toBe(200)
    const after = await getOccurrence(request, admin, matchSession)
    expect(after.body).toMatchObject({
      isDetached: false,
      szsp: {
        kind: 'match',
        session: { type: 'trening', subtype: 'trening_zwykly' },
        typeSource: 'session',
        billable: true,
        warnings: ['match_as_training', 'over_two_hours'],
      },
    })
    const second = await szspList(request, family.coach.token, query)
    expect(second.items.find((item) => item.occurrenceId === matchSession)).toMatchObject({
      typeLabel: 'Trening',
      subtypeLabel: 'Trening zwykły',
      typeSource: 'session',
      topic: 'Mecz SZ04',
      warnings: ['match_as_training', 'over_two_hours'],
    })
    const wrong = await moveOccurrence(
      request,
      admin,
      matchSession,
      { szspEventType: 'mecz', szspEventSubtype: 'trening_zwykly' },
      String(after.body?.updatedAt),
    )
    expect(wrong.status, JSON.stringify(wrong.body)).toBe(400)
    expect(wrong.body?.code).toBe('szsp_type_unknown')

    // As an internal game (a subtype of "Mecz" in SZSP): its topic, not billable, no `match_as_training`.
    const internal = await moveOccurrence(
      request,
      admin,
      matchSession,
      { szspEventType: 'mecz', szspEventSubtype: 'mecz_gra_wewnetrzna' },
      String(after.body?.updatedAt),
    )
    expect(internal.status, JSON.stringify(internal.body)).toBe(200)
    const third = await szspList(request, family.coach.token, query)
    expect(third.items.find((item) => item.occurrenceId === matchSession)).toMatchObject({
      typeLabel: 'Mecz',
      subtypeLabel: 'Jednostka treningowa w formie meczu (gra wewnętrzna)',
      topic: 'gra wewnętrzna',
      billable: false,
      warnings: ['over_two_hours'],
    })
    // Back to the ordinary training for the coach's edit below.
    const internalSaved = await getOccurrence(request, admin, matchSession)
    const back = await moveOccurrence(
      request,
      admin,
      matchSession,
      { szspEventType: 'trening', szspEventSubtype: 'trening_zwykly' },
      String(internalSaved.body?.updatedAt),
    )
    expect(back.status, JSON.stringify(back.body)).toBe(200)
    // `trening_zwykly` is stored only by that session (no series carries it): it cannot be deleted either.
    const ordinary = row((await szspEventTypes(request, admin)).body?.items, 'trening_zwykly')
    const sessionInUse = await deleteSzspEventType(request, admin, String(ordinary.id), ordinary.updatedAt)
    expect(sessionInUse.status, JSON.stringify(sessionInUse.body)).toBe(409)
    expect(sessionInUse.body?.code).toBe('szsp_code_in_use')

    // A session of a class group (no school team): no SZSP facts.
    const pool = await createActivity(request, admin, {
      groupId: family.poolGroup,
      name: 'Basen SZ04',
      type: 'training',
      placeId: family.poolPlace,
      startsOn: day,
      startTime: '08:00',
      endTime: '09:00',
    })
    const poolSession = await oneSession(request, club, pool.id)
    expect((await getOccurrence(request, admin, poolSession)).body).toMatchObject({ szsp: null })

    // --- The browser: the coach's session edit at 375 px ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, family.coach.userId, family.coach.email)
    await page.goto(`/club/occurrences/${matchSession}/edit`)
    const fieldset = page.getByTestId('club-edit-szsp')
    await expect(fieldset).toBeVisible()
    await expect(page.locator('[data-testid="club-edit-szsp-warning"][data-warning="match_as_training"]')).toBeVisible()
    await page.getByTestId('club-edit-szsp-type').click()
    await page.getByRole('option', { name: 'Mecz', exact: true }).click()
    await expect(page.locator('[data-testid="club-edit-szsp-warning"][data-warning="match_as_training"]')).toHaveCount(
      0,
    )
    await expect(page.getByTestId('club-edit-szsp-effective')).toContainText(uiText('activities.szsp.notBillable'))
    await page.getByTestId('club-edit-submit').click()
    await expect
      .poll(
        async () =>
          ((await getOccurrence(request, admin, matchSession)).body as { szsp?: { type?: string } }).szsp?.type,
      )
      .toBe('mecz')
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    expect(noOverflow).toBe(true)

    // --- The club settings list the dictionary for the administrator ---
    await page.setViewportSize({ width: 1280, height: 900 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto('/backend/club/settings')
    const dictionary = page.getByTestId('szsp-dictionary')
    await expect(dictionary).toBeVisible()
    await expect(dictionary.locator('[data-testid="szsp-dictionary-row"][data-code="trening_wlasny"]')).toBeVisible()
    await expect(
      dictionary
        .locator('[data-testid="szsp-dictionary-row"][data-code="mecz_mistrzowski"]')
        .getByTestId('szsp-dictionary-inactive'),
    ).toBeVisible()
    // Deleting an entry in use: confirmed, then the 409 shows at its row and the entry stays.
    const usedRow = dictionary.locator('[data-testid="szsp-dictionary-row"][data-code="trening_wlasny"]')
    await usedRow.getByTestId('szsp-dictionary-delete').click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: uiText('activities.common.delete', { exact: true }) })
      .click()
    await expect(usedRow.getByTestId('szsp-dictionary-row-problem')).toContainText(
      uiText('activities.errors.szsp_code_in_use'),
    )
    // Deleting the unused entry: cancelled first, then confirmed; the row goes.
    const mistakeRow = dictionary.locator('[data-testid="szsp-dictionary-row"][data-code="trening_pomylka"]')
    await mistakeRow.getByTestId('szsp-dictionary-delete').click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: uiText('activities.common.cancel', { exact: true }) })
      .click()
    await expect(mistakeRow).toBeVisible()
    await mistakeRow.getByTestId('szsp-dictionary-delete').click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: uiText('activities.common.delete', { exact: true }) })
      .click()
    await expect(mistakeRow).toHaveCount(0)
    await expect(usedRow).toBeVisible()

    // --- The series create form (#1108) at 375 px: the pickers only for a team of the school ---
    await page.setViewportSize({ width: 375, height: 812 })
    // A direct load streams the form in a hidden `<div hidden id="S:0">` after `</main>` until React reveals it
    // (#1338): scope the form's locators to the page's main element so that copy never counts.
    const main = page.locator('#main-content')
    await page.goto(`/backend/activities/activities/create?groupId=${family.poolGroup}`)
    await expect(main.locator('[data-crud-field-id="groupId"]')).toContainText('Basen')
    await expect(main.getByTestId('activities-create-szsp')).toHaveCount(0)
    await page.goto(`/backend/activities/activities/create?groupId=${family.zaki}`)
    const createSzsp = main.getByTestId('activities-create-szsp')
    await expect(createSzsp).toBeVisible()
    await main.locator('[data-crud-field-id="name"] input').fill('Trening SZ04 nowy')
    await main.getByTestId('activities-place-select').click()
    await page.getByRole('option', { name: /Boisko A/ }).click()
    await main.locator('[data-crud-field-id="startsOn"] input').fill(addDays(day, 1))
    await main.locator('[data-crud-field-id="startTime"] input').fill('16:00')
    await main.locator('[data-crud-field-id="endTime"] input').fill('18:30')
    await main.getByTestId('activities-repeat-once').click()
    await main.getByTestId('activities-form-szsp-type').click()
    await page.getByRole('option', { name: 'Trening', exact: true }).click()
    await main.getByTestId('activities-form-szsp-subtype').click()
    await page.getByRole('option', { name: 'Trening własny klubu', exact: true }).click()
    // 2 h 30: the warning shows, and never blocks saving.
    await expect(
      createSzsp.locator('[data-testid="activities-form-szsp-warning"][data-warning="over_two_hours"]'),
    ).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.getByTestId('activities-preview-button').click()
    await expect(page.getByTestId('activities-preview-clear')).toBeVisible()
    await page.getByTestId('activities-create-submit').click()
    await expect(page).toHaveURL(/\/backend\/activities\/occurrences/)
    // The browser's session reads it back (signing in ended the administrator's API token).
    const listed = await page.request.get('/api/activities/activities?pageSize=200')
    const createdItems = ((await listed.json()) as { items?: { id: string; name: string }[] }).items ?? []
    const createdId = createdItems.find((item) => item.name === 'Trening SZ04 nowy')?.id
    if (!createdId) throw new Error('[test] the created series is not listed')
    const createdDetail = await page.request.get(`/api/activities/activities/${createdId}`)
    expect(await createdDetail.json()).toMatchObject({
      szspEventType: 'trening',
      szspEventSubtype: 'trening_wlasny',
    })
  } finally {
    await club.cleanup()
  }
})
