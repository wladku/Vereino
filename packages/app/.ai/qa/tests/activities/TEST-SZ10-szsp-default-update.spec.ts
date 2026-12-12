import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { addDays, createActivity, getOccurrence, moveOccurrence } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { calendarDate, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  SZSP_FIRST_DEFAULT,
  addSzspEventType,
  applySzspDefaultUpdate,
  certifyClub,
  mondayOf,
  resetSzspDictionary,
  szspDefaultUpdatePreview,
  szspEventTypes,
  szspList,
  updateSzspEventType,
  type SzspDefaultUpdatePreview,
  type SzspEventTypeRow,
  type SzspItem,
} from '../_fixtures/szsp'
import { uiText } from '../_fixtures/ui-text'

// TEST-SZ10 (#1306; SZSP copy view spec REQ-SZ12, J-SZ06 step 4): "Update to the new default" of the club's SZSP
// dictionary. A club seeded with the first default (`2026-12-02-provisional`, put back by the dictionary probe) whose
// administrator renamed `mecz` and added an own code, with one session filed under `turniej`, previews against the
// current default (PZPN's subtypes, #1342, and the camp's "Turniej", #1526): added `trening_pelny_obszar`, `wydarzenie_zagraniczne` and the new subtypes,
// renamed `oboz`, removed `trening_regularny`, `trening_mecz`, `mecz_ligowy` and `inne` (unused, unchanged), kept and
// marked `turniej` (used by one session) and `mecz` (the club's change); the own code is not listed. A coach gets 403 from both routes; a
// stale fingerprint or another default version answers 409 and changes nothing. In the browser at 375 px the
// administrator opens the dialog (four groups), cancels (nothing changes), confirms against a preview made stale behind
// its back (409, the preview reloads), and confirms again: the rows equal the current default plus `turniej` and the own
// entries, the session keeps its SZSP type, warnings and fingerprints, the list marks `turniej` "Not in the current
// default" and `mecz` "Your change kept", the action is no longer offered (a repeated apply answers 409), on desktop and
// in Polish too.
test.describe.configure({ timeout: 420_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

// The current default (`2026-12-12-camp-tournament`: PZPN's manual table, #1342, and the camp's "Turniej", #1526).
const CURRENT_DEFAULT_VERSION = '2026-12-12-camp-tournament'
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
const CURRENT_OBOZ_LABEL = 'Obóz sportowy (zgrupowanie)'

function row(items: SzspEventTypeRow[] | undefined, code: string): SzspEventTypeRow {
  const found = items?.find((item) => item.code === code)
  if (!found) throw new Error(`[test] no SZSP entry ${code}`)
  return found
}

const codes = (items: { code: string }[] | undefined) => (items ?? []).map((item) => item.code)

async function itemOf(
  request: APIRequestContext,
  token: string,
  query: { groupId: string; from: string; to: string },
  occurrenceId: string,
): Promise<SzspItem> {
  const found = (await szspList(request, token, query)).items.find((item) => item.occurrenceId === occurrenceId)
  if (!found) throw new Error(`[test] session ${occurrenceId} is not in the SZSP view`)
  return found
}

async function setLocale(page: Page, locale: 'pl' | 'en') {
  await page.context().addCookies([{ name: 'locale', value: locale, url: new URL(page.url()).origin }])
}

async function browserRows(page: Page): Promise<SzspEventTypeRow[]> {
  const read = await page.request.get('/api/activities/szsp/event-types')
  expect(read.status()).toBe(200)
  return ((await read.json()) as { items: SzspEventTypeRow[] }).items
}

async function browserPreview(page: Page): Promise<SzspDefaultUpdatePreview> {
  const read = await page.request.get('/api/activities/szsp/event-types/default-update')
  expect(read.status()).toBe(200)
  return (await read.json()) as SzspDefaultUpdatePreview
}

test('TEST-SZ10 SZSP dictionary: update to the new default with preview, confirmation and kept entries', async ({
  page,
  request,
}) => {
  const club: Club = await createClub(request, 'test-sz10')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const today = calendarDate()
    await certifyClub(request, club, 'silver', [family.academy])
    await expect.poll(async () => (await szspEventTypes(request, admin)).body?.seeded, { timeout: 30_000 }).toBe(true)

    // A club seeded with the current default is offered nothing.
    const fresh = await szspDefaultUpdatePreview(request, admin)
    expect(fresh.status, JSON.stringify(fresh.body)).toBe(200)
    expect(fresh.body).toMatchObject({ offered: false, seeded: true, added: [], changed: [], removed: [], kept: [] })

    // --- A club certified before #1245: the first default, a renamed `mecz`, an own code, a session under `turniej` ---
    resetSzspDictionary(club, SZSP_FIRST_DEFAULT)
    const old = (await szspEventTypes(request, admin)).body?.items
    expect(codes(old)).toEqual(SZSP_FIRST_DEFAULT.map((item) => item.code))
    const mecz = row(old, 'mecz')
    const renamed = await updateSzspEventType(request, admin, String(mecz.id), {
      label: 'Mecz (PZPN)',
      updatedAt: mecz.updatedAt,
    })
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200)
    const own = await addSzspEventType(request, admin, { code: 'nasz_typ', label: 'Nasz typ', kind: 'training' })
    expect(own.status, JSON.stringify(own.body)).toBe(201)

    const day = addDays(mondayOf(today), 8)
    const match = await createActivity(request, admin, {
      groupId: family.zaki,
      name: 'Turniej SZ10',
      type: 'match',
      placeId: family.pitch,
      coachPersonId: family.coach.personId,
      startsOn: day,
      startTime: '10:00',
      endTime: '11:30',
    })
    const sessionId = (await sessionsOf(request, club, match.id)).at(0)?.id
    if (!sessionId) throw new Error('[test] the match has no session')
    const occurrence = await getOccurrence(request, admin, sessionId)
    const filed = await moveOccurrence(
      request,
      admin,
      sessionId,
      { szspEventType: 'turniej', szspEventSubtype: null },
      String(occurrence.body?.updatedAt),
    )
    expect(filed.status, JSON.stringify(filed.body)).toBe(200)
    const query = { groupId: family.zaki, from: mondayOf(today), to: addDays(mondayOf(today), 20) }
    const sessionBefore = await itemOf(request, family.coach.token, query, sessionId)
    expect(sessionBefore).toMatchObject({ type: 'turniej', typeLabel: 'Turniej', typeSource: 'session' })

    // --- The preview: four groups ---
    const preview = await szspDefaultUpdatePreview(request, admin)
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const plan = preview.body as SzspDefaultUpdatePreview
    expect(plan).toMatchObject({ offered: true, seeded: true, version: CURRENT_DEFAULT_VERSION })
    expect(codes(plan.added)).toEqual(
      CURRENT_DEFAULT_CODES.filter((code) => !SZSP_FIRST_DEFAULT.some((item) => item.code === code)),
    )
    expect(plan.added.find((item) => item.code === 'trening_pelny_obszar')).toMatchObject({
      label: 'Trening na pełnym obszarze (Junior C)',
      kind: 'training',
    })
    expect(plan.changed).toEqual([
      {
        code: 'oboz',
        from: expect.objectContaining({ label: 'Obóz' }),
        to: expect.objectContaining({ label: CURRENT_OBOZ_LABEL }),
      },
    ])
    expect(codes(plan.removed)).toEqual(['trening_regularny', 'trening_mecz', 'mecz_ligowy', 'inne'])
    expect(plan.kept).toEqual([
      expect.objectContaining({ code: 'mecz', label: 'Mecz (PZPN)', inCurrentDefault: true, changedByClub: true }),
      expect.objectContaining({
        code: 'turniej',
        inCurrentDefault: false,
        changedByClub: false,
        usage: { series: 0, sessions: 1 },
      }),
    ])
    expect(JSON.stringify(plan)).not.toContain('nasz_typ')

    // A coach (no `club_admin` grant) gets 403 from both routes.
    expect((await szspDefaultUpdatePreview(request, family.coach.token)).status).toBe(403)
    expect(
      (
        await applySzspDefaultUpdate(request, family.coach.token, {
          version: plan.version,
          fingerprint: plan.fingerprint,
        })
      ).status,
    ).toBe(403)

    // A stale fingerprint (a row edited after the preview) and another default version answer 409 and change nothing.
    const ownRow = row((await szspEventTypes(request, admin)).body?.items, 'nasz_typ')
    const touched = await updateSzspEventType(request, admin, String(ownRow.id), {
      label: 'Nasz typ zajęć',
      updatedAt: ownRow.updatedAt,
    })
    expect(touched.status, JSON.stringify(touched.body)).toBe(200)
    const beforeStale = (await szspEventTypes(request, admin)).body?.items
    const stale = await applySzspDefaultUpdate(request, admin, { version: plan.version, fingerprint: plan.fingerprint })
    expect(stale.status, JSON.stringify(stale.body)).toBe(409)
    expect(stale.body?.code).toBe('szsp_default_update_stale')
    const refreshed = (await szspDefaultUpdatePreview(request, admin)).body as SzspDefaultUpdatePreview
    expect(refreshed.fingerprint).not.toBe(plan.fingerprint)
    const otherVersion = await applySzspDefaultUpdate(request, admin, {
      version: '2026-12-02-provisional',
      fingerprint: refreshed.fingerprint,
    })
    expect(otherVersion.status, JSON.stringify(otherVersion.body)).toBe(409)
    expect(otherVersion.body?.code).toBe('szsp_default_update_stale')
    expect((await szspEventTypes(request, admin)).body?.items).toEqual(beforeStale)

    // --- The browser at 375 px: the dialog, cancel, a stale confirm, confirm ---
    page.setDefaultTimeout(30_000)
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    await page.goto('/backend/club/settings')
    await setLocale(page, 'en')
    await page.reload()
    const dictionary = page.getByTestId('szsp-dictionary')
    await expect(dictionary).toBeVisible()
    const open = page.getByTestId('szsp-default-update-open')
    await expect(open).toBeVisible()
    await open.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByTestId('szsp-default-update-dialog')
    await expect(dialog).toBeVisible()
    for (const group of ['added', 'changed', 'removed', 'kept']) {
      await expect(dialog.getByTestId(`szsp-default-update-${group}`)).toBeVisible()
    }
    await expect(dialog.getByTestId('szsp-default-update-kept').locator('[data-code="turniej"]')).toContainText(
      uiText('activities.szsp.defaultUpdate.notInDefault'),
    )
    await expect(dialog.getByTestId('szsp-default-update-kept').locator('[data-code="mecz"]')).toContainText(
      uiText('activities.szsp.defaultUpdate.changeKept'),
    )
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    // Cancel changes nothing.
    const beforeCancel = await browserRows(page)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(await browserRows(page)).toEqual(beforeCancel)

    // A row edited behind the open dialog: confirming answers 409 and the dialog reloads the preview.
    await open.click()
    await expect(dialog.getByTestId('szsp-default-update-added')).toBeVisible()
    const shown = await browserPreview(page)
    const ownNow = row(await browserRows(page), 'nasz_typ')
    const behind = await page.request.put(`/api/activities/szsp/event-types/${String(ownNow.id)}`, {
      data: { label: 'Nasz typ (zmieniony)', updatedAt: ownNow.updatedAt },
    })
    expect(behind.status()).toBe(200)
    const conflict = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/activities/szsp/event-types/default-update') &&
        response.request().method() === 'POST',
    )
    await dialog.getByTestId('szsp-default-update-confirm').click()
    expect((await conflict).status()).toBe(409)
    await expect.poll(async () => (await browserPreview(page)).fingerprint).not.toBe(shown.fingerprint)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('szsp-default-update-confirm')).toBeEnabled()

    // Confirm: one update.
    const applied = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/activities/szsp/event-types/default-update') &&
        response.request().method() === 'POST',
    )
    await dialog.getByTestId('szsp-default-update-confirm').click()
    expect((await applied).status()).toBe(200)
    await expect(dialog).toHaveCount(0)
    await expect(open).toHaveCount(0)

    // The rows equal the current default plus `turniej` and the club's own entries.
    const after = await browserRows(page)
    expect([...codes(after)].sort()).toEqual([...CURRENT_DEFAULT_CODES, 'nasz_typ', 'turniej'].sort())
    expect(row(after, 'oboz').label).toBe(CURRENT_OBOZ_LABEL)
    expect(row(after, 'mecz').label).toBe('Mecz (PZPN)')
    expect(row(after, 'nasz_typ').label).toBe('Nasz typ (zmieniony)')
    expect(row(after, 'turniej')).toMatchObject({ label: 'Turniej', isActive: true })
    expect(row(after, 'trening_pelny_obszar')).toMatchObject({ kind: 'training', billable: true })

    // The session keeps its SZSP type, warnings and fingerprints.
    const sessionAfter = await itemOf(request, family.coach.token, query, sessionId)
    expect(sessionAfter).toMatchObject({
      type: sessionBefore.type,
      typeLabel: sessionBefore.typeLabel,
      warnings: sessionBefore.warnings,
      plannedFingerprint: sessionBefore.plannedFingerprint,
      copiedFingerprint: sessionBefore.copiedFingerprint,
    })

    // The list marks the kept entries; the action is no longer offered and a repeated apply answers 409.
    await expect(
      dictionary
        .locator('[data-testid="szsp-dictionary-row"][data-code="turniej"]')
        .getByTestId('szsp-dictionary-not-in-default'),
    ).toBeVisible()
    await expect(
      dictionary
        .locator('[data-testid="szsp-dictionary-row"][data-code="mecz"]')
        .getByTestId('szsp-dictionary-change-kept'),
    ).toBeVisible()
    await expect(dictionary.locator('[data-testid="szsp-dictionary-row"][data-code="inne"]')).toHaveCount(0)
    const settled = await browserPreview(page)
    expect(settled).toMatchObject({ offered: false, added: [], changed: [], removed: [] })
    expect(codes(settled.kept)).toEqual(['mecz', 'turniej'])
    const again = await page.request.post('/api/activities/szsp/event-types/default-update', {
      data: { version: settled.version, fingerprint: settled.fingerprint },
    })
    expect(again.status()).toBe(409)
    expect(((await again.json()) as { code?: string }).code).toBe('szsp_default_update_none')

    // Desktop and Polish: the marks stay readable.
    await page.setViewportSize({ width: 1280, height: 900 })
    await setLocale(page, 'pl')
    await page.reload()
    await expect(
      dictionary
        .locator('[data-testid="szsp-dictionary-row"][data-code="turniej"]')
        .getByTestId('szsp-dictionary-not-in-default'),
    ).toContainText(uiText('activities.szsp.defaultUpdate.notInDefault'))
  } finally {
    await club.cleanup()
  }
})
