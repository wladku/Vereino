import { expect, test } from '@playwright/test'
import { readNotifications, type NotificationItem } from '../_fixtures/activities'
import { memberAccount } from '../_fixtures/attendance'
import { birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { addMembership } from '../_fixtures/groups'
import { createGuardianship } from '../_fixtures/people'
import { putSquad } from '../_fixtures/squads'
import { uiTextIn } from '../_fixtures/ui-text'
import {
  matchOf,
  newDevice,
  payloadsFor,
  pushClubFor,
  setPreferences,
  startPushStub,
  subscribe,
} from '../_fixtures/web-push'

// Match call-up spec phase 2 (#1928; REQ-SQ05, J-SQ04, Q-SQ03): TEST-SQ06 — Anna Kowalska is the guardian of Kuba,
// Ola and Zosia in Żaki, and Piotr (another account, English phone) the guardian of Zosia only. The club administrator
// sends the squad Kuba + Ola: Anna gets one "Called up" per child in the app and by push (category `attendance`, Polish
// text, first name only). The update Kuba + Zosia tells Anna and Piotr that Zosia is called up (Piotr's push in
// English) and Anna that Ola no longer is; nothing new for Kuba, and the coach gets nothing.
test.describe.configure({ timeout: 360_000 })

const CALLED_UP = 'activities.called_up'
const WITHDRAWN = 'activities.call_up_withdrawn'

test('TEST-SQ06 families get one call-up notice per child and send, by push in the attendance category', async ({
  request,
}) => {
  test.setTimeout(360_000)
  const club = await createClub(request, 'test-sq06')
  const stub = await startPushStub()
  try {
    const push = await pushClubFor(request, club)
    const admin = club.adminToken
    const since = calendarDate(-30)
    const anna = push.guardian
    const kuba = push.child
    const child = async (firstName: string) => {
      const personId = await createPerson(request, admin, {
        firstName,
        lastName: 'Kowalska',
        birthDate: birthDateTurning(9),
      })
      await addMembership(request, admin, { groupId: push.zaki, personId, role: 'participant', validFrom: since })
      await createGuardianship(request, admin, {
        guardianPersonId: anna.personId,
        wardPersonId: personId,
        isPrimaryPayer: true,
        consents: { regulations: true },
        validFrom: since,
      })
      return personId
    }
    const ola = await child('Ola')
    const zosia = await child('Zosia')
    const piotrPerson = await createPerson(request, admin, {
      firstName: 'Piotr',
      lastName: 'Nowak',
      birthDate: birthDateTurning(42),
    })
    const piotr = await memberAccount(request, club, piotrPerson, 'sq06-piotr')
    await createGuardianship(request, admin, {
      guardianPersonId: piotrPerson,
      wardPersonId: zosia,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: since,
    })
    const match = await matchOf(request, push, undefined, 'Mecz SQ06')

    await setPreferences(request, anna.token, { quietEnabled: false })
    await setPreferences(request, piotr.token, { quietEnabled: false })
    const annaPhone = newDevice(stub, 'anna-phone')
    const piotrPhone = newDevice(stub, 'piotr-phone')
    expect((await subscribe(request, anna.token, annaPhone, 'pl')).status).toBe(201)
    expect((await subscribe(request, piotr.token, piotrPhone, 'en')).status).toBe(201)

    const notices = async (token: string, type: string): Promise<NotificationItem[]> =>
      (await readNotifications(request, token)).filter((item) => item.type === type)
    const firstNames = (items: NotificationItem[]) => items.map((item) => item.titleVariables?.firstName).sort()
    const attendancePushes = (device: typeof annaPhone) =>
      payloadsFor(stub, device).filter((payload) => payload.category === 'attendance')

    // First send: one call-up per member.
    const first = await putSquad(request, admin, match.occurrence, [kuba, ola], null)
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    await expect.poll(async () => (await notices(anna.token, CALLED_UP)).length, { timeout: 60_000 }).toBe(2)
    const called = await notices(anna.token, CALLED_UP)
    expect(firstNames(called)).toEqual(['Kuba', 'Ola'])
    for (const item of called) {
      expect(item.sourceEntityId).toBe(match.occurrence)
      expect(item.linkHref).toBe(`/club/occurrences/${match.occurrence}`)
      expect(JSON.stringify(item)).not.toContain('Kowalsk')
    }
    await expect.poll(() => attendancePushes(annaPhone).length, { timeout: 90_000 }).toBe(2)
    for (const payload of attendancePushes(annaPhone)) {
      expect(payload.title).toBe(uiTextIn('pl', 'activities.push.calledUp.title'))
      expect(payload.body).toMatch(/^(Kuba|Ola) · .+ \d{2}:\d{2}$/)
      expect(payload.url).toBe(`/club/occurrences/${match.occurrence}`)
      expect(JSON.stringify(payload)).not.toContain('Kowalsk')
    }
    expect(await notices(piotr.token, CALLED_UP)).toHaveLength(0)

    // The update adds Zosia and removes Ola; Kuba stays.
    const second = await putSquad(request, admin, match.occurrence, [kuba, zosia], first.body?.squad?.updatedAt ?? null)
    expect(second.status, JSON.stringify(second.body)).toBe(200)
    await expect.poll(async () => (await notices(anna.token, WITHDRAWN)).length, { timeout: 60_000 }).toBe(1)
    await expect.poll(async () => (await notices(anna.token, CALLED_UP)).length, { timeout: 60_000 }).toBe(3)
    expect(firstNames(await notices(anna.token, CALLED_UP))).toEqual(['Kuba', 'Ola', 'Zosia'])
    expect(firstNames(await notices(anna.token, WITHDRAWN))).toEqual(['Ola'])
    await expect
      .poll(async () => firstNames(await notices(piotr.token, CALLED_UP)), { timeout: 60_000 })
      .toEqual(['Zosia'])
    expect(await notices(piotr.token, WITHDRAWN)).toHaveLength(0)

    await expect.poll(() => attendancePushes(annaPhone).length, { timeout: 90_000 }).toBe(4)
    const withdrawn = attendancePushes(annaPhone).filter(
      (payload) => payload.title === uiTextIn('pl', 'activities.push.callUpWithdrawn.title'),
    )
    expect(withdrawn).toHaveLength(1)
    expect(withdrawn[0].body).toMatch(/^Ola · /)
    await expect.poll(() => attendancePushes(piotrPhone).length, { timeout: 90_000 }).toBe(1)
    const [english] = attendancePushes(piotrPhone)
    expect(english.title).toBe(uiTextIn('en', 'activities.push.calledUp.title'))
    expect(english.body).toMatch(/^Zosia · .+ \d{2}:\d{2}$/)

    // Nothing more arrives: no second notice for Kuba, none for the coach.
    await new Promise((resolve) => setTimeout(resolve, 8_000))
    expect(firstNames(await notices(anna.token, CALLED_UP))).toEqual(['Kuba', 'Ola', 'Zosia'])
    expect(attendancePushes(annaPhone)).toHaveLength(4)
    const coachNotices = (await readNotifications(request, push.coach.token)).filter((item) =>
      [CALLED_UP, WITHDRAWN].includes(item.type),
    )
    expect(coachNotices).toHaveLength(0)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
