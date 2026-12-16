import { expect, test, type APIRequestContext } from '@playwright/test'
import { getOccurrence, readNotifications } from '../_fixtures/activities'
import { OPTIMISTIC_LOCK_HEADER, call, createClub } from '../_fixtures/club'
import { coverClub, decideCover, oneOffTraining, openCover, readCover } from '../_fixtures/cover-requests'
import { updateClubSettings } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'
import {
  deliveriesOf,
  newDevice,
  payloadsFor,
  setPreferences,
  startPushStub,
  subscribe,
  type PushPayload,
} from '../_fixtures/web-push'

// Coach substitutions spec Q-CS06, REQ-CS09 (#1636): the coach made the substitute of a session gets
// `activities.substitution_assigned` as a web push in `session_changes` — "You lead a session · Żaki · day time", the
// activity, day and time only, never the note or a name — on a direct assignment by the coordinator and on a
// coordinator's confirmation of an accepted cover request. Under the `automatic` rule the colleague who accepted acted
// himself and gets none; a coach who switched `session_changes` off gets none (`skipped_category`).
test.describe.configure({ timeout: 600_000 })

/** The note and the people's names: none may reach a lock screen. */
const PERSONAL = new RegExp(['Wesele', 'Marek', 'Bartek', 'Piotr', 'Zastępca', 'Wolny'].join('|'))

async function assignedNotice(request: APIRequestContext, token: string, occurrenceId: string): Promise<boolean> {
  return (await readNotifications(request, token)).some(
    (item) => item.type === 'activities.substitution_assigned' && item.sourceEntityId === occurrenceId,
  )
}

async function assignCoach(request: APIRequestContext, token: string, occurrenceId: string, coachPersonId: string) {
  const current = await getOccurrence(request, token, occurrenceId)
  expect(current.status, JSON.stringify(current.body)).toBe(200)
  const updatedAt = (current.body as { updatedAt?: string | null } | null)?.updatedAt
  const assigned = await call<{ kind?: string }>(
    request,
    'POST',
    `/api/activities/occurrences/${occurrenceId}/coach`,
    token,
    { data: { coachPersonId }, headers: updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: updatedAt } : {} },
  )
  expect(assigned.status, JSON.stringify(assigned.body)).toBe(200)
}

const forSession = (payloads: PushPayload[], occurrenceId: string, title: string) =>
  payloads.filter((payload) => payload.url.includes(occurrenceId) && payload.title === title)

test('ISSUE-1636 the substitute gets a web push; not the coach who acted, not with session changes off', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1636')
  const stub = await startPushStub()
  try {
    const c = await coverClub(request, club)
    const title = uiTextIn('pl', 'web_push.push.substitutionAssigned.title')
    const at = (start: string, end: string, name: string) =>
      oneOffTraining(request, club, {
        groupId: c.zaki,
        placeId: c.pitch,
        name,
        date: c.tomorrow,
        coachPersonId: c.coach.personId,
        start,
        end,
      })
    const bartekPhone = newDevice(stub, 'bartek')
    const piotrPhone = newDevice(stub, 'piotr')
    const subscriptions: string[] = []
    for (const [coach, device] of [
      [c.bartek, bartekPhone],
      [c.piotr, piotrPhone],
    ] as const) {
      await setPreferences(request, coach.token, { quietEnabled: false })
      const subscribed = await subscribe(request, coach.token, device)
      expect(subscribed.status, JSON.stringify(subscribed.body)).toBe(201)
      subscriptions.push(subscribed.id)
    }
    const piotrSubscription = subscriptions[1]

    // --- A direct assignment by Krystyna, the academy coordinator: Bartek's phone shows "You lead a session" ---
    const direct = await at('17:00', '18:00', 'Trening Żaków')
    await assignCoach(request, c.academyCoordinator.token, direct.id, c.bartek.personId)
    await expect
      .poll(() => forSession(payloadsFor(stub, bartekPhone), direct.id, title).length, { timeout: 90_000 })
      .toBe(1)
    const [pushed] = forSession(payloadsFor(stub, bartekPhone), direct.id, title)
    expect(pushed).toMatchObject({
      category: 'session_changes',
      urgent: false,
      url: `/club/occurrences/${direct.id}?as=coach`,
    })
    expect(pushed.body).toMatch(/^Trening Żaków · .+ 17:00$/)

    // --- A coordinator's confirmation of Piotr's acceptance: Piotr's phone shows it ---
    const covered = await at('19:00', '20:00', 'Trening wieczorny')
    const request1 = await openCover(request, c.coach.token, covered.id, 'Wesele kuzyna')
    const accepted = await decideCover(request, c.piotr.token, request1, 'accept')
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200)
    const view = await readCover(request, c.academyCoordinator.token, request1)
    const confirmed = await decideCover(request, c.academyCoordinator.token, request1, 'confirm', view.body?.updatedAt)
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200)
    await expect
      .poll(() => forSession(payloadsFor(stub, piotrPhone), covered.id, title).length, { timeout: 90_000 })
      .toBe(1)
    // The offer Bartek got for the same session carries its own text too (REQ-CS09), never the generic one.
    expect(
      forSession(payloadsFor(stub, bartekPhone), request1, uiTextIn('pl', 'web_push.push.coverOffered.title')),
    ).toHaveLength(1)
    expect(forSession(payloadsFor(stub, piotrPhone), covered.id, title)[0]).toMatchObject({
      category: 'session_changes',
      url: `/club/occurrences/${covered.id}?as=coach`,
    })

    // --- The automatic rule: Bartek accepts and is the coach at once; he acted, so neither notice nor push ---
    const settings = await updateClubSettings(request, club.adminToken, { coverConfirmation: 'automatic' })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)
    const noon = await at('12:00', '13:00', 'Trening południowy')
    const request2 = await openCover(request, c.coach.token, noon.id)
    const taken = await decideCover(request, c.bartek.token, request2, 'accept')
    expect(taken.status, JSON.stringify(taken.body)).toBe(200)
    expect(taken.body).toMatchObject({ status: 'confirmed', coachPersonId: c.bartek.personId })
    // Marek's "Your session is covered" shows that the confirmation's notices were sent.
    await expect
      .poll(
        async () =>
          (await readNotifications(request, c.coach.token)).some(
            (item) => item.type === 'activities.cover_confirmed' && item.sourceEntityId === noon.id,
          ),
        { timeout: 30_000 },
      )
      .toBe(true)
    expect(await assignedNotice(request, c.bartek.token, noon.id)).toBe(false)
    expect(forSession(payloadsFor(stub, bartekPhone), noon.id, title)).toEqual([])

    // --- Piotr switches "Session changes" off: the notice stays in the app, the push is skipped ---
    await setPreferences(request, c.piotr.token, { categories: { session_changes: false } })
    const before = payloadsFor(stub, piotrPhone).length
    const afternoon = await at('14:00', '15:00', 'Trening popołudniowy')
    await assignCoach(request, c.academyCoordinator.token, afternoon.id, c.piotr.personId)
    await expect.poll(() => assignedNotice(request, c.piotr.token, afternoon.id), { timeout: 30_000 }).toBe(true)
    await expect
      .poll(
        async () =>
          (await deliveriesOf(piotrSubscription)).filter(
            (row) => row.status === 'skipped_category' && row.category === 'session_changes',
          ).length,
        { timeout: 60_000 },
      )
      .toBe(1)
    expect(payloadsFor(stub, piotrPhone)).toHaveLength(before)

    // Never the note nor a person's name on a lock screen.
    expect(JSON.stringify([...payloadsFor(stub, bartekPhone), ...payloadsFor(stub, piotrPhone)])).not.toMatch(PERSONAL)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
