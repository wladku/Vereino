import { expect, test } from '@playwright/test'
import {
  addDays,
  createEvent,
  getOccurrence,
  listOccurrences,
  nextWeekday,
  scheduleFor,
  zoneInstant,
} from '../_fixtures/activities'
import { declare } from '../_fixtures/attendance'
import { birthDateTurning, calendarDate, call, createClub, createStaff, signInAs } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import {
  commitFixtures,
  fixtureCsv,
  matchesOf,
  polishDate,
  previewOk,
  rowOf,
  type FixtureCommitAnswer,
} from '../_fixtures/fixture-import'
import { addMembership, createGroup, signedInStaff } from '../_fixtures/groups'
import { uiText } from '../_fixtures/ui-text'

// TEST-FI07 (fixture import spec REQ-FI07, DD-FI13; phase 2, #1870): the undo of an import. A first import keys one
// match (it is updated later). A second import adds two new matches, adopts a match typed by hand with a changed
// kick-off and moves the keyed match: its undo deletes both new matches, clears the adopted match's key and puts both
// sessions back at their times; the opponents it created stay. The same file imported again, with a declaration on one
// new match: the undo answers 409 `fixture_undo_blocked` and nothing changes. The undo token of another user's import
// is refused (422), and the page's history line offers "Undo last import" and says why it is refused.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

type LastImport = { lastImport: { at: string; created: number; undoToken: string } | null }
type UndoAnswer = {
  ok?: boolean
  code?: string
  blockers?: { kind: string; activityId: string; occurrenceId: string }[]
}

test('TEST-FI07 an import is undone while its matches are unused; with a declaration the undo is refused and nothing changes', async ({
  page,
  request,
}) => {
  test.setTimeout(600_000)
  const club = await createClub(request, 'test-fi07')
  try {
    const admin = club.adminToken
    const { academy } = await scheduleFor(request, club)
    const seniors = await createGroup(request, admin, { sectionId: academy, name: 'Seniorzy', kind: 'team' })
    const coordinator = await signedInStaff(request, club, {
      firstName: 'Krzysztof',
      lastName: 'Terminarz',
      role: 'coordinator',
      sectionId: academy,
    })
    const token = coordinator.token
    const today = calendarDate()
    const player = await createStaff(request, club, {
      firstName: 'Adam',
      lastName: 'Zawodnik',
      birthDate: birthDateTurning(24),
    })
    await addMembership(request, admin, {
      groupId: seniors,
      personId: player.personId,
      role: 'participant',
      validFrom: addDays(today, -30),
    })
    const playerToken = await signInAs(request, club, player.userId, player.email)

    const first = nextWeekday(addDays(today, 7), 'SA')
    const second = addDays(first, 7)
    const third = addDays(first, 14)
    const fourth = addDays(first, 21)

    // --- The first import keys the match of the second Saturday at 16:00 ---
    const keyed = await commitFixtures(
      request,
      token,
      seniors,
      await previewOk(
        request,
        token,
        fixtureCsv([[polishDate(second), '16:00', 'KS Victoria', 'Sparta Lipno', 'Boisko A', '2']]),
        { groupId: seniors, ourTeam: 'KS Victoria' },
      ),
    )
    expect(keyed.status, JSON.stringify(keyed.body)).toBe(200)
    const keyedActivity = String(keyed.body?.activityIds?.at(0))
    const keyedSession = (await listOccurrences(request, admin, `&activityId=${keyedActivity}`)).items.at(0)
    expect(keyedSession?.startAt).toBe(new Date(zoneInstant(second, '16:00')).toISOString())

    // --- A match typed by hand on the third Saturday at 15:00 (the file says 16:00) ---
    const opponent = await call<{ id?: string }>(request, 'POST', '/api/groups/external-teams', admin, {
      data: { name: 'Orzeł Wólka' },
    })
    expect(opponent.status, JSON.stringify(opponent.body)).toBe(201)
    const typed = await createEvent(request, token, {
      groupId: seniors,
      type: 'match',
      name: 'Orzeł Wólka – KS Victoria',
      opponentExternalTeamId: String(opponent.body?.id),
      venue: { name: 'Stadion Wólka', address: 'ul. Leśna 1, Wólka' },
      isAway: true,
      startsAt: zoneInstant(third, '15:00'),
      endsAt: zoneInstant(third, '17:00'),
    })
    expect(typed.status, JSON.stringify(typed.body)).toBe(201)
    const typedActivity = String(typed.body?.id)
    const typedSession = (await listOccurrences(request, admin, `&activityId=${typedActivity}`)).items.at(0)

    // --- The second import: two new, one adopted (time changed), one updated ---
    const file = fixtureCsv([
      [polishDate(first), '16:00', 'KS Victoria', 'LKS Brzoza', 'Boisko A', '1'],
      [polishDate(second), '18:30', 'KS Victoria', 'Sparta Lipno', 'Boisko A', '2'],
      [polishDate(third), '16:00', 'Orzeł Wólka', 'KS Victoria', 'Stadion Wólka', '3'],
      [polishDate(fourth), '16:00', 'KS Victoria', 'Wisła Nowa', 'Boisko A', '4'],
    ])
    const preview = await previewOk(request, token, file, { groupId: seniors })
    expect(preview.counts).toMatchObject({ new: 2, updated: 1, adopted: 1 })
    expect(rowOf(preview, 4)).toMatchObject({ classification: 'adopted', changes: ['start', 'end'] })
    const imported = await commitFixtures(request, token, seniors, preview)
    expect(imported.status, JSON.stringify(imported.body)).toBe(200)
    const answer = imported.body as FixtureCommitAnswer & { undoToken?: string | null }
    expect(answer).toMatchObject({ created: 2, adopted: 1, updated: 1, moved: 0, opponentsCreated: 2 })
    expect(typeof answer.undoToken).toBe('string')
    expect(await matchesOf(request, admin, seniors)).toHaveLength(4)
    expect((await getOccurrence(request, admin, String(typedSession?.id))).body?.startAt).toBe(
      new Date(zoneInstant(third, '16:00')).toISOString(),
    )

    // The history line: the caller's own last import of the team, with its token; the administrator sees none.
    const last = await call<LastImport>(request, 'GET', `/api/activities/fixtures/commit?groupId=${seniors}`, token)
    expect(last.status, JSON.stringify(last.body)).toBe(200)
    expect(last.body?.lastImport).toMatchObject({ created: 2, undoToken: answer.undoToken })
    const adminLast = await call<LastImport>(
      request,
      'GET',
      `/api/activities/fixtures/commit?groupId=${seniors}`,
      admin,
    )
    expect(adminLast.body?.lastImport).toBeNull()

    // Another user's import cannot be undone with its token.
    const foreign = await call<UndoAnswer>(request, 'POST', '/api/activities/fixtures/commit', admin, {
      data: { undoToken: answer.undoToken },
    })
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(422)
    expect(foreign.body?.code).toBe('activities_reference_invalid')

    // --- Undo: the new matches go, the adopted match loses its key, both sessions go back ---
    const undone = await call<UndoAnswer>(request, 'POST', '/api/activities/fixtures/commit', token, {
      data: { undoToken: answer.undoToken },
    })
    expect(undone.status, JSON.stringify(undone.body)).toBe(200)
    const remaining = await matchesOf(request, admin, seniors)
    expect(remaining.map((item) => item.id).sort()).toEqual([keyedActivity, typedActivity].sort())
    expect((await getOccurrence(request, admin, String(keyedSession?.id))).body?.startAt).toBe(
      new Date(zoneInstant(second, '16:00')).toISOString(),
    )
    const typedBack = await getOccurrence(request, admin, String(typedSession?.id))
    expect(typedBack.body?.startAt).toBe(new Date(zoneInstant(third, '15:00')).toISOString())
    expect(typedBack.body?.status).toBe('planned')
    // The opponents created by the import stay.
    const teams = await call<{ items?: { name: string }[] }>(
      request,
      'GET',
      '/api/groups/external-teams?pageSize=100',
      admin,
    )
    expect((teams.body?.items ?? []).map((team) => team.name)).toEqual(
      expect.arrayContaining(['LKS Brzoza', 'Wisła Nowa', 'Orzeł Wólka', 'Sparta Lipno']),
    )
    // The same token twice is gone; the history line now offers the first import.
    const twice = await call<UndoAnswer>(request, 'POST', '/api/activities/fixtures/commit', token, {
      data: { undoToken: answer.undoToken },
    })
    expect(twice.status, JSON.stringify(twice.body)).toBe(422)
    const after = await call<LastImport>(request, 'GET', `/api/activities/fixtures/commit?groupId=${seniors}`, token)
    expect(after.body?.lastImport?.undoToken).not.toBe(answer.undoToken)

    // The adopted match is un-keyed again: the same file adopts it again.
    const again = await previewOk(request, token, file, { groupId: seniors })
    expect(again.counts).toMatchObject({ new: 2, updated: 1, adopted: 1 })
    expect(rowOf(again, 4)).toMatchObject({ classification: 'adopted', existing: { activityId: typedActivity } })

    // --- The same import again, a declaration on one new match: the undo is refused, nothing changes ---
    const reimported = await commitFixtures(request, token, seniors, again)
    expect(reimported.status, JSON.stringify(reimported.body)).toBe(200)
    const reanswer = reimported.body as FixtureCommitAnswer & { undoToken?: string | null }
    expect(reanswer).toMatchObject({ created: 2, adopted: 1, updated: 1, opponentsCreated: 0 })
    const newActivity = String(reanswer.activityIds?.at(0))
    const newSession = (await listOccurrences(request, admin, `&activityId=${newActivity}`)).items.at(0)
    const declared = await declare(request, playerToken, {
      occurrenceId: String(newSession?.id),
      personId: player.personId,
      declared: 'yes',
    })
    expect(declared.status, JSON.stringify(declared.body)).toBe(201)
    const before = (await matchesOf(request, admin, seniors)).map((item) => item.id).sort()
    expect(before).toHaveLength(4)
    const blocked = await call<UndoAnswer>(request, 'POST', '/api/activities/fixtures/commit', token, {
      data: { undoToken: reanswer.undoToken },
    })
    expect(blocked.status, JSON.stringify(blocked.body)).toBe(409)
    expect(blocked.body?.code).toBe('fixture_undo_blocked')
    expect(blocked.body?.blockers).toEqual([
      { kind: 'attendance', activityId: newActivity, occurrenceId: String(newSession?.id) },
    ])
    expect((await matchesOf(request, admin, seniors)).map((item) => item.id).sort()).toEqual(before)
    expect((await getOccurrence(request, admin, String(keyedSession?.id))).body?.startAt).toBe(
      new Date(zoneInstant(second, '18:30')).toISOString(),
    )
    expect((await getOccurrence(request, admin, String(typedSession?.id))).body?.startAt).toBe(
      new Date(zoneInstant(third, '16:00')).toISOString(),
    )
    // The refused import stays undoable once the declaration is gone; the history line still offers it.
    const stillLast = await call<LastImport>(
      request,
      'GET',
      `/api/activities/fixtures/commit?groupId=${seniors}`,
      token,
    )
    expect(stillLast.body?.lastImport?.undoToken).toBe(reanswer.undoToken)

    // --- The page: the history line offers "Undo last import" and says why it is refused ---
    await signInBrowser(page, request, club, coordinator.userId, coordinator.email)
    await page.goto(`/club/fixtures?groupId=${seniors}`)
    const history = page.getByTestId('fixtures-last-import')
    await expect(history).toBeVisible({ timeout: 30_000 })
    await history.getByTestId('fixtures-history-undo').click()
    await expect(page.getByTestId('fixtures-undo-problem')).toContainText(uiText('activities.fixtures.undo.blocked'))
    expect((await matchesOf(request, admin, seniors)).map((item) => item.id).sort()).toEqual(before)
  } finally {
    await club.cleanup()
  }
})
