import { expect, test, type Locator, type Page } from '@playwright/test'
import { addDays, createActivity, getOccurrence, moveOccurrence } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { calendarDate, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  addSzspEventType,
  certifyClub,
  mondayOf,
  szspEventTypes,
  szspList,
  updateSzspEventType,
  type SzspEventTypeRow,
} from '../_fixtures/szsp'
import { uiText } from '../_fixtures/ui-text'

// TEST-SZ09 (#1641; SZSP copy view spec REQ-SZ12, J-SZ06, SZ-AC-10 without the delete story): the club administrator
// manages the club's SZSP event type dictionary in the club settings, at 375 px and on desktop. A silver club turns the
// certification level on: the dictionary is seeded once with the current default (saving the settings again, or turning
// the level off and on, keeps the same rows). A coach gets 403 from both write routes; a stale `updatedAt` answers 409;
// another club's entry id answers 404. In the browser at 375 px the administrator edits a label, adds a subtype under
// "Trening" and deactivates a subtype a session already uses (the session keeps it); each write is audited. An edit made
// stale behind the open form answers 409 and changes nothing. On desktop, in Polish, the administrator activates the entry
// again and the list shows the changes. The delete of unused entries (SZ-AC-10) is a separate story; "Update to the new
// default" is TEST-SZ10.
test.describe.configure({ timeout: 420_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

// The current default (`2026-12-12-camp-tournament`: PZPN's manual table, #1342, and the camp's "Turniej", #1526).
const CURRENT_DEFAULT_CODES = [
  'trening',
  'trening_zwykly',
  'trening_motoryczny',
  'trening_dodatkowy',
  'trening_bramkarski',
  'trening_pelny_obszar',
  'mecz',
  'mecz_mistrzowski',
  'mecz_kontrolny',
  'mecz_turniej',
  'mecz_gra_wewnetrzna',
  'mecz_dodatkowy',
  'oboz',
  'oboz_trening_druzynowy',
  'oboz_trening_motoryczny',
  'oboz_trening_grupy',
  'oboz_mecz_kontrolny',
  'oboz_turniej',
  'wydarzenie_zagraniczne',
]

function row(items: SzspEventTypeRow[] | undefined, code: string): SzspEventTypeRow {
  const found = items?.find((item) => item.code === code)
  if (!found) throw new Error(`[test] no SZSP entry ${code}`)
  return found
}

const sortedCodes = (items: { code: string }[] | undefined) => (items ?? []).map((item) => item.code).sort()
const idsByCode = (items: SzspEventTypeRow[] | undefined) =>
  Object.fromEntries((items ?? []).map((item) => [item.code, item.id]))

async function setLocale(page: Page, locale: 'pl' | 'en') {
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
}

async function browserRows(page: Page): Promise<SzspEventTypeRow[]> {
  const read = await page.request.get('/api/activities/szsp/event-types')
  expect(read.status()).toBe(200)
  return ((await read.json()) as { items: SzspEventTypeRow[] }).items
}

async function auditedCommands(page: Page, resourceId: string): Promise<string[]> {
  const read = await page.request.get(`/api/audit_logs/audit-logs/actions?resourceId=${resourceId}`)
  expect(read.status()).toBe(200)
  return ((await read.json()) as { items?: { commandId?: string }[] }).items?.map((item) => item.commandId ?? '') ?? []
}

function writeOf(page: Page, method: 'POST' | 'PUT') {
  return page.waitForResponse(
    (response) =>
      response.url().includes('/api/activities/szsp/event-types') &&
      !response.url().includes('default-update') &&
      response.request().method() === method,
  )
}

function rowIn(dictionary: Locator, code: string): Locator {
  return dictionary.locator(`[data-testid="szsp-dictionary-row"][data-code="${code}"]`)
}

async function noHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

test('TEST-SZ09 SZSP dictionary: the administrator edits, adds and deactivates entries at 375 px and on desktop', async ({
  page,
  request,
}) => {
  const club: Club = await createClub(request, 'test-sz09')
  let other: Club | null = null
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate()

    // --- Seeded once from the current default when the level turns on ---
    await certifyClub(request, club, 'silver', [family.academy])
    await expect.poll(async () => (await szspEventTypes(request, admin)).body?.seeded, { timeout: 30_000 }).toBe(true)
    const seeded = (await szspEventTypes(request, admin)).body?.items
    expect(sortedCodes(seeded)).toEqual([...CURRENT_DEFAULT_CODES].sort())
    expect(seeded?.every((item) => item.id !== null && item.isActive)).toBe(true)
    expect(row(seeded, 'trening_motoryczny')).toMatchObject({
      label: 'Trening motoryczny/uzupełniający',
      parentCode: 'trening',
      kind: 'training',
      billable: true,
    })
    const seededIds = idsByCode(seeded)

    // Saving the settings again, or turning the level off and on, keeps the same rows.
    await certifyClub(request, club, 'gold')
    await certifyClub(request, club, null)
    await certifyClub(request, club, 'silver')
    const again = (await szspEventTypes(request, admin)).body
    expect(again?.seeded).toBe(true)
    expect(idsByCode(again?.items)).toEqual(seededIds)

    // --- Who may write: a coach 403; a stale version 409; another club's entry 404 ---
    const zwykly = row(seeded, 'trening_zwykly')
    expect(
      (await addSzspEventType(request, family.coach.token, { code: 'trener_typ', label: 'X', kind: 'training' }))
        .status,
    ).toBe(403)
    expect(
      (
        await updateSzspEventType(request, family.coach.token, String(zwykly.id), {
          label: 'Trening (trener)',
          updatedAt: zwykly.updatedAt,
        })
      ).status,
    ).toBe(403)
    const bumped = await updateSzspEventType(request, admin, String(zwykly.id), {
      topic: 'trening zwykły',
      updatedAt: zwykly.updatedAt,
    })
    expect(bumped.status, JSON.stringify(bumped.body)).toBe(200)
    const stale = await updateSzspEventType(request, admin, String(zwykly.id), {
      label: 'Trening zwykły (stary)',
      updatedAt: zwykly.updatedAt,
    })
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    expect(row((await szspEventTypes(request, admin)).body?.items, 'trening_zwykly').label).toBe('Trening zwykły')

    const clubB = await createClub(request, 'test-sz09-b')
    other = clubB
    const otherFamily = await familyFor(request, clubB)
    await certifyClub(request, clubB, 'silver', [otherFamily.academy])
    await expect
      .poll(async () => (await szspEventTypes(request, clubB.adminToken)).body?.seeded, { timeout: 30_000 })
      .toBe(true)
    const otherEntry = row((await szspEventTypes(request, clubB.adminToken)).body?.items, 'mecz')
    const foreign = await updateSzspEventType(request, admin, String(otherEntry.id), {
      label: 'Mecz klubu A',
      updatedAt: otherEntry.updatedAt,
    })
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(404)
    expect(row((await szspEventTypes(request, clubB.adminToken)).body?.items, 'mecz').label).toBe(otherEntry.label)

    // A session filed under `trening_motoryczny` (used before it is deactivated).
    const day = addDays(mondayOf(today), 8)
    const training = await createActivity(request, admin, {
      groupId: family.zaki,
      name: 'Trening SZ09',
      type: 'training',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: day,
      startTime: '17:00',
      endTime: '18:30',
    })
    const sessionId = (await sessionsOf(request, club, training.id)).at(0)?.id
    if (!sessionId) throw new Error('[test] the training has no session')
    const occurrence = await getOccurrence(request, admin, sessionId)
    const filed = await moveOccurrence(
      request,
      admin,
      sessionId,
      { szspEventType: 'trening', szspEventSubtype: 'trening_motoryczny' },
      String(occurrence.body?.updatedAt),
    )
    expect(filed.status, JSON.stringify(filed.body)).toBe(200)
    const query = { groupId: family.zaki, from: mondayOf(today), to: addDays(mondayOf(today), 20) }
    const sessionOf = async () => {
      const found = (await szspList(request, family.coach.token, query)).items.find(
        (item) => item.occurrenceId === sessionId,
      )
      if (!found) throw new Error(`[test] session ${sessionId} is not in the SZSP view`)
      return found
    }
    expect(await sessionOf()).toMatchObject({ type: 'trening', subtype: 'trening_motoryczny', typeSource: 'session' })

    // --- The browser at 375 px ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto('/backend/club/settings')
    await setLocale(page, 'en')
    await page.reload()
    const dictionary = page.getByTestId('szsp-dictionary')
    await expect(dictionary).toBeVisible()
    await expect(dictionary.getByTestId('szsp-dictionary-row')).toHaveCount(CURRENT_DEFAULT_CODES.length)
    await noHorizontalScroll(page)

    // Edit a label.
    await rowIn(dictionary, 'mecz_kontrolny').getByTestId('szsp-dictionary-edit').click()
    const form = dictionary.getByTestId('szsp-dictionary-form')
    await expect(form).toContainText(uiText('activities.szsp.dictionary.editTitle'))
    await expect(form.getByTestId('szsp-dictionary-code')).toHaveValue('mecz_kontrolny')
    await expect(form.getByTestId('szsp-dictionary-code')).toHaveAttribute('readonly', '')
    await form.getByTestId('szsp-dictionary-label').fill('Mecz kontrolny (sparing)')
    const edited = writeOf(page, 'PUT')
    await form.getByTestId('szsp-dictionary-save').click()
    expect((await edited).status()).toBe(200)
    await expect(form).toHaveCount(0)
    await expect(rowIn(dictionary, 'mecz_kontrolny')).toContainText('Mecz kontrolny (sparing)')
    const kontrolny = row(await browserRows(page), 'mecz_kontrolny')
    expect(kontrolny).toMatchObject({ label: 'Mecz kontrolny (sparing)', parentCode: 'mecz', kind: 'match' })
    expect(await auditedCommands(page, String(kontrolny.id))).toContain('activities.szsp_event_types.update')

    // Add a subtype under "Trening".
    await dictionary.getByTestId('szsp-dictionary-add').click()
    await expect(form).toContainText(uiText('activities.szsp.dictionary.addTitle'))
    await form.getByTestId('szsp-dictionary-label').fill('Trening szybkości')
    await form.getByTestId('szsp-dictionary-code').fill('trening_szybkosci')
    await form.getByTestId('szsp-dictionary-parent').click()
    await page.getByRole('option', { name: 'Trening', exact: true }).click()
    await form.getByTestId('szsp-dictionary-topic').fill('szybkość')
    await noHorizontalScroll(page)
    const added = writeOf(page, 'POST')
    await form.getByTestId('szsp-dictionary-save').click()
    expect((await added).status()).toBe(201)
    await expect(form).toHaveCount(0)
    await expect(rowIn(dictionary, 'trening_szybkosci')).toContainText('Trening szybkości')
    const szybkosci = row(await browserRows(page), 'trening_szybkosci')
    expect(szybkosci).toMatchObject({
      label: 'Trening szybkości',
      parentCode: 'trening',
      kind: 'training',
      billable: true,
      topic: 'szybkość',
      isActive: true,
    })
    expect(await auditedCommands(page, String(szybkosci.id))).toContain('activities.szsp_event_types.create')

    // Deactivate the subtype the session uses: it deactivates, the session keeps it.
    const toggled = writeOf(page, 'PUT')
    await rowIn(dictionary, 'trening_motoryczny').getByTestId('szsp-dictionary-toggle').click()
    expect((await toggled).status()).toBe(200)
    await expect(rowIn(dictionary, 'trening_motoryczny').getByTestId('szsp-dictionary-inactive')).toContainText(
      uiText('activities.szsp.dictionary.inactive'),
    )
    const motoryczny = row(await browserRows(page), 'trening_motoryczny')
    expect(motoryczny.isActive).toBe(false)
    expect(await auditedCommands(page, String(motoryczny.id))).toContain('activities.szsp_event_types.update')
    expect(await sessionOf()).toMatchObject({ type: 'trening', subtype: 'trening_motoryczny', typeSource: 'session' })

    // An edit made stale behind the open form answers 409 and changes nothing.
    await rowIn(dictionary, 'trening_bramkarski').getByTestId('szsp-dictionary-edit').click()
    await expect(form).toBeVisible()
    const bramkarski = row(await browserRows(page), 'trening_bramkarski')
    const behind = await page.request.put(`/api/activities/szsp/event-types/${String(bramkarski.id)}`, {
      data: { topic: 'bramkarze', updatedAt: bramkarski.updatedAt },
    })
    expect(behind.status()).toBe(200)
    await form.getByTestId('szsp-dictionary-label').fill('Trening bramkarzy (stary)')
    const conflicted = writeOf(page, 'PUT')
    await form.getByTestId('szsp-dictionary-save').click()
    expect((await conflicted).status()).toBe(409)
    expect(row(await browserRows(page), 'trening_bramkarski')).toMatchObject({
      label: bramkarski.label,
      topic: 'bramkarze',
    })
    await form.getByRole('button', { name: uiText('activities.common.cancel', { exact: true }) }).click()
    await expect(form).toHaveCount(0)

    // --- Desktop, in Polish: the changes show; the entry is activated again ---
    await page.setViewportSize({ width: 1280, height: 900 })
    await setLocale(page, 'pl')
    await page.reload()
    await expect(dictionary).toBeVisible()
    await expect(dictionary).toContainText(uiText('activities.szsp.dictionary.title'))
    await expect(dictionary.getByTestId('szsp-dictionary-row')).toHaveCount(CURRENT_DEFAULT_CODES.length + 1)
    await expect(rowIn(dictionary, 'mecz_kontrolny')).toContainText('Mecz kontrolny (sparing)')
    await expect(rowIn(dictionary, 'trening_szybkosci')).toContainText('Trening szybkości')
    const inactive = rowIn(dictionary, 'trening_motoryczny').getByTestId('szsp-dictionary-inactive')
    await expect(inactive).toContainText(uiText('activities.szsp.dictionary.inactive'))
    const activated = writeOf(page, 'PUT')
    await rowIn(dictionary, 'trening_motoryczny').getByTestId('szsp-dictionary-toggle').click()
    expect((await activated).status()).toBe(200)
    await expect(inactive).toHaveCount(0)
    expect(row(await browserRows(page), 'trening_motoryczny').isActive).toBe(true)
  } finally {
    await other?.cleanup()
    await club.cleanup()
  }
})
