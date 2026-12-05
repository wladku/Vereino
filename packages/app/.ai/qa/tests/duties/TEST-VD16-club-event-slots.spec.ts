import { expect, test } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanInColorSchemes } from '../_fixtures/axe'
import { getAuthToken } from '../_fixtures/auth'
import { call, createClub, mercato } from '../_fixtures/club'
import { cancelClubEvent, clubEventId, partIds, readClubEvent } from '../_fixtures/club-events'
import { signInBrowser, switchBrowserUser } from '../_fixtures/club-structure'
import {
  createSlot,
  dbRow,
  dutiesClubFor,
  dutiesView,
  dutyNoticeCount,
  dutyNoticeTypes,
  myDuties,
  myDutiesSummary,
  openDuties,
  requestHelp,
  requestSwap,
  runDutiesTick,
  setDuties,
  signUp,
  slotAs,
  slotOn,
  takeOver,
  type SlotViewBody,
} from '../_fixtures/duties'
import { uiText } from '../_fixtures/ui-text'

// TEST-VD16 (volunteer duty spec REQ-VD16, VD-AC-16, phase 5; #1130): a club event with a part for Żaki and a part for
// Orliki. The section's coordinator puts a "Kiosk" slot on the event as a whole (a coach of one part cannot; an event
// slot takes no `group` audience); it shows on both part pages, to the guardians of either part's group, who both sign
// up while a third finds it full; "Looking for volunteers" and the Today tile list the open event slot to both groups
// (#1164); members see "Anna K.", the coordinator full names; the event's own view answers its staff and audience. In
// the browser at 375 px the coordinator adds a second event slot from the Orliki part's page and a guardian of Żaki
// signs up for it from the Żaki part's page; both sections are axe-clean in en and pl, light and dark. Phase 3 works
// on the event as a whole (#1128): the unfilled view lists an event slot for its coordinator under the event's name,
// the coordinator (not a part's coach) asks both groups for help, a volunteer asks for a swap after the cut-off and a
// participant takes over, and the tick reminds the event's volunteers and tells the coordinator of a still unfilled
// event slot. Cancelling the club event cancels its slots and tells the volunteers.
test.describe.configure({ timeout: 720_000 })

type ClubEventDutiesBody = {
  code?: string
  clubEvent: { id: string; name: string; sectionId: string | null; canManage: boolean }
  minor: boolean
  canManage: boolean
  slots: SlotViewBody[]
}

test('TEST-VD16 a club event slot shows on every part and takes volunteers from all the parts groups', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-vd16-club-event-slots')
  try {
    const duties = await dutiesClubFor(request, club)
    const admin = club.adminToken
    const eventDay = addDays(duties.day, 1)
    const eventId = await clubEventId(request, admin, {
      name: 'Turniej Żaków i Orlików',
      sectionId: duties.section,
      placeId: duties.place,
    })
    const partZ = await partIds(request, admin, eventId, {
      title: 'Turniej Żaków',
      groupId: duties.zaki,
      startsAt: zoneInstant(eventDay, '09:00'),
      endsAt: zoneInstant(eventDay, '11:00'),
    })
    const partO = await partIds(request, admin, eventId, {
      title: 'Turniej Orlików',
      groupId: duties.orliki,
      startsAt: zoneInstant(eventDay, '11:00'),
      endsAt: zoneInstant(eventDay, '13:00'),
    })
    const zakiPage = String(partZ.occurrenceId)
    const orlikiPage = String(partO.occurrenceId)
    expect(zakiPage).not.toBe('null')
    expect(orlikiPage).not.toBe('null')

    // Only the event's coordinator puts a slot on the event as a whole; it takes the `event` audience only.
    const byCoach = await call<{ code?: string }>(request, 'POST', '/api/duties/slots', duties.coach.token, {
      data: { clubEventId: eventId, name: 'Kiosk', capacity: 2 },
    })
    expect(byCoach.status, JSON.stringify(byCoach.body)).toBe(404)
    expect(byCoach.body?.code).toBe('duties_session_not_found')
    const wrongAudience = await call<{ code?: string }>(
      request,
      'POST',
      '/api/duties/slots',
      duties.coordinator.token,
      {
        data: { clubEventId: eventId, name: 'Kiosk', capacity: 2, audience: 'group' },
      },
    )
    expect(wrongAudience.status, JSON.stringify(wrongAudience.body)).toBe(400)
    expect(wrongAudience.body?.code).toBe('duties_audience_invalid')
    const sessionEvent = await createSlot(request, duties.coach.token, {
      occurrenceId: zakiPage,
      name: 'Kiosk',
      capacity: 2,
      audience: 'event',
    })
    expect(sessionEvent.status, JSON.stringify(sessionEvent.body)).toBe(400)
    expect(sessionEvent.body?.code).toBe('duties_audience_invalid')
    const kiosk = await call<{ id?: string }>(request, 'POST', '/api/duties/slots', duties.coordinator.token, {
      data: { clubEventId: eventId, name: 'Kiosk', capacity: 2 },
    })
    expect(kiosk.status, JSON.stringify(kiosk.body)).toBe(201)
    const kioskId = String(kiosk.body?.id)
    // A slot of the Żaki part only, for contrast.
    const table = await slotOn(request, duties.coach.token, { occurrenceId: zakiPage, name: 'Stolik', capacity: 1 })

    // The event slot shows on both part pages, with the event's window (the span of its parts).
    const onZaki = await slotAs(request, duties.g1.token, zakiPage, kioskId)
    expect(onZaki).toMatchObject({ target: 'event', audience: 'event', canSignUp: true })
    expect(onZaki.startsAt).toBe(new Date(zoneInstant(eventDay, '09:00')).toISOString())
    expect(onZaki.endsAt).toBe(new Date(zoneInstant(eventDay, '13:00')).toISOString())
    expect(await slotAs(request, duties.other.token, orlikiPage, kioskId)).toMatchObject({ canSignUp: true })
    // The Orliki guardian is in the event's audience on the Żaki page too, but not in the Żaki part's own slot.
    const otherOnZaki = await dutiesView(request, duties.other.token, zakiPage)
    expect(otherOnZaki.status, JSON.stringify(otherOnZaki.body)).toBe(200)
    expect(otherOnZaki.body?.slots.map((row) => row.id)).toEqual([kioskId])
    const g1OnZaki = await dutiesView(request, duties.g1.token, zakiPage)
    expect(g1OnZaki.body?.slots.map((row) => row.id).sort()).toEqual([kioskId, table.id].sort())
    expect(g1OnZaki.body).toMatchObject({ clubEvent: { id: eventId, canManage: false } })
    // The Orliki coach sees it on their part with full names, and edits nothing on the event as a whole.
    expect(await slotAs(request, duties.otherCoach.token, orlikiPage, kioskId)).toMatchObject({
      canEdit: false,
      canCoordinate: false,
    })

    // "Looking for volunteers" (/api/duties/my, #1164) lists the open event slot once to the people of either part's
    // group, linked to their own group's part session, and the Today tile counts it.
    for (const [member, partPage] of [
      [duties.g1, zakiPage],
      [duties.other, orlikiPage],
    ] as const) {
      const looking = await myDuties(request, member.token)
      expect(looking.status, JSON.stringify(looking.body)).toBe(200)
      const rows = looking.body?.open.items.filter((row) => row.slotId === kioskId) ?? []
      expect(rows).toEqual([expect.objectContaining({ occurrenceId: partPage, name: 'Kiosk', free: 2 })])
      const tile = await myDutiesSummary(request, member.token)
      expect(tile.status, JSON.stringify(tile.body)).toBe(200)
      expect(tile.body?.openCount).toBe(looking.body?.open.total)
    }
    const otherLooking = await myDuties(request, duties.other.token)
    expect(otherLooking.body?.open.items.map((row) => row.slotId)).not.toContain(table.id)

    // Volunteers from both parts' groups; the third finds it full.
    const g1Kiosk = await signUp(request, duties.g1.token, kioskId)
    expect(g1Kiosk.status, JSON.stringify(g1Kiosk.body)).toBe(201)
    expect((await signUp(request, duties.other.token, kioskId)).status).toBe(201)
    const full = await signUp(request, duties.g2.token, kioskId)
    expect(full.status, JSON.stringify(full.body)).toBe(409)
    expect(full.body?.code).toBe('duties_slot_full')
    const teen = await signUp(request, duties.teen.token, kioskId)
    expect(teen.status).toBe(403)
    expect(teen.body?.code).toBe('duties_minor_read_only')

    // "My duties" (/api/duties/my, phase 2) lists an event slot sign-up with the event's first part session; a taken
    // event slot leaves "Looking for volunteers".
    const mine = await myDuties(request, duties.other.token)
    expect(mine.status, JSON.stringify(mine.body)).toBe(200)
    expect(mine.body?.mine.find((row) => row.slotId === kioskId)).toMatchObject({
      occurrenceId: zakiPage,
      name: 'Kiosk',
    })
    expect(mine.body?.open.items.map((row) => row.slotId)).not.toContain(kioskId)

    // Members see "Anna K.", the coordinator full names and may edit, release and reveal.
    expect((await slotAs(request, duties.g2.token, zakiPage, kioskId)).volunteers.map((v) => v.name)).toEqual([
      'Anna K.',
      'Olga O.',
    ])
    const coordinated = await slotAs(request, duties.coordinator.token, orlikiPage, kioskId)
    expect(coordinated).toMatchObject({ free: 0, canEdit: true, canCoordinate: true })
    expect(coordinated.volunteers.map((v) => v.name)).toEqual(['Anna Kowalska', 'Olga Obca'])

    // The event's own view: its audience and the staff of its parts read it; the coordinator manages it.
    const eventView = (token: string) =>
      call<ClubEventDutiesBody>(request, 'GET', `/api/duties/club-events/${eventId}`, token)
    const asOther = await eventView(duties.other.token)
    expect(asOther.status, JSON.stringify(asOther.body)).toBe(200)
    expect(asOther.body?.slots.map((row) => row.id)).toEqual([kioskId])
    expect(asOther.body?.clubEvent).toMatchObject({ id: eventId, sectionId: duties.section, canManage: false })
    expect((await eventView(duties.coach.token)).body).toMatchObject({ canManage: false })
    expect((await eventView(duties.coordinator.token)).body).toMatchObject({ canManage: true })
    expect((await eventView(duties.teen.token)).body).toMatchObject({ minor: true })

    // In the browser at 375 px: the coordinator adds a second event slot from the Orliki part's page.
    const refused: string[] = []
    page.on('response', (response) => {
      if (response.url().includes('/api/duties/') && response.status() >= 400) {
        refused.push(`${String(response.status())} ${response.url()}`)
      }
    })
    await page.setViewportSize({ width: 375, height: 812 })
    const coordinatorPassword = await signInBrowser(
      page,
      request,
      club,
      duties.coordinator.userId,
      duties.coordinator.email,
    )
    await page.goto(`/club/occurrences/${orlikiPage}`)
    const staff = page.getByTestId('duties-staff')
    await expect(staff).toBeVisible()
    await expect(staff.locator(`[data-slot-id="${kioskId}"]`).getByTestId('duties-slot-event')).toBeVisible()
    await staff.getByTestId('duties-add-slot').click()
    await page.getByTestId('duties-slot-audience-event').check()
    await page.getByTestId('duties-slot-name').fill('Apteczka')
    await page.getByTestId('duties-slot-capacity').fill('1')
    await page.getByTestId('duties-slot-save').click()
    await expect(staff.getByTestId('duties-slot')).toHaveCount(2)
    await expect(staff.getByTestId('duties-slot-event')).toHaveCount(2)

    // A guardian of Żaki signs up for it from the Żaki part's page.
    const g2Password = await switchBrowserUser(page, request, club, duties.g2.userId, duties.g2.email)
    await page.goto(`/club/occurrences/${zakiPage}`)
    const section = page.getByTestId('duties-session')
    await expect(section).toBeVisible()
    const firstAid = section.getByTestId('duties-slot').filter({ hasText: 'Apteczka' })
    await expect(firstAid.getByTestId('duties-slot-event')).toHaveText(
      uiText('duties.club.wholeEventNamed', { params: { name: 'Turniej Żaków i Orlików' } }),
    )
    await firstAid.getByTestId('duties-sign-up').click()
    await page.getByTestId('duties-sign-up-confirm').click()
    await expect(page.getByTestId('duties-live')).toHaveText(uiText('duties.club.signedUp', { exact: true }))
    await expect(firstAid.getByTestId('duties-withdraw')).toBeVisible()

    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/club/occurrences/${zakiPage}`)
      await expect(page.getByTestId('duties-session')).toBeVisible()
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(page, testInfo, `club event duties ${locale}`, async () => {
        await expect(page.getByTestId('duties-slot-event')).toHaveCount(2)
      })
      expect(violations).toEqual({})
    }
    const otherCoachPassword = await switchBrowserUser(
      page,
      request,
      club,
      duties.otherCoach.userId,
      duties.otherCoach.email,
    )
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/club/occurrences/${orlikiPage}`)
      await expect(page.getByTestId('duties-staff')).toBeVisible()
      await expectNoPageOverflow(page, 375)
      await prepareForAccessibilityScan(page)
      const violations = await scanInColorSchemes(page, testInfo, `club event duties staff ${locale}`, async () => {
        await expect(page.getByTestId('duties-staff').getByTestId('duties-slot-event')).toHaveCount(2)
      })
      expect(violations).toEqual({})
    }
    expect(refused).toEqual([])

    // The browser sign-ins ended these users' API tokens: take fresh ones.
    duties.coordinator.token = await getAuthToken(request, duties.coordinator.email, coordinatorPassword)
    duties.g2.token = await getAuthToken(request, duties.g2.email, g2Password)
    duties.otherCoach.token = await getAuthToken(request, duties.otherCoach.email, otherCoachPassword)

    // Phase 3 on the event as a whole (#1128). The unfilled view: the coordinator's, under the event's name and linked
    // to the first part's page; not a part's coach's (they manage no event slot).
    const parking = await call<{ id?: string }>(request, 'POST', '/api/duties/slots', duties.coordinator.token, {
      data: { clubEventId: eventId, name: 'Parking', capacity: 1 },
    })
    expect(parking.status, JSON.stringify(parking.body)).toBe(201)
    const parkingId = String(parking.body?.id)
    const unfilled = await openDuties(request, duties.coordinator.token)
    expect(unfilled.status, JSON.stringify(unfilled.body)).toBe(200)
    expect(unfilled.body?.items.find((row) => row.slotId === parkingId)).toMatchObject({
      occurrenceId: zakiPage,
      clubEventId: eventId,
      activityName: 'Turniej Żaków i Orlików',
      free: 1,
    })
    const coachOpen = await openDuties(request, duties.coach.token)
    expect(coachOpen.body?.items.map((row) => row.slotId) ?? []).not.toContain(parkingId)
    // Help: the coordinator asks the people of both parts' groups; a part's coach cannot.
    const helpByCoach = await requestHelp(request, duties.coach.token, parkingId)
    expect(helpByCoach.status, JSON.stringify(helpByCoach.body)).toBe(404)
    const help = await requestHelp(request, duties.coordinator.token, parkingId)
    expect(help.status, JSON.stringify(help.body)).toBe(200)
    expect(help.body?.recipientCount).toBeGreaterThan(1)
    for (const member of [duties.other, duties.g1]) {
      await expect
        .poll(async () => dutyNoticeTypes(request, member.token), { timeout: 30_000 })
        .toContain('duties.help_requested')
    }
    // A swap after the cut-off (a week): the adult participant of Żaki takes over the Kiosk place of G1.
    await setDuties(request, admin, { withdrawCutoffHours: 168 })
    const asked = await requestSwap(request, duties.g1.token, String(g1Kiosk.body?.id), String(g1Kiosk.body?.updatedAt))
    expect(asked.status, JSON.stringify(asked.body)).toBe(200)
    const offered = (await slotAs(request, duties.adult.token, orlikiPage, kioskId)).takeOver
    expect(offered?.signupId).toBe(String(g1Kiosk.body?.id))
    const taken = await takeOver(request, duties.adult.token, String(offered?.signupId), String(offered?.updatedAt))
    expect(taken.status, JSON.stringify(taken.body)).toBe(201)
    expect(
      (await dbRow<{ status: string }>('select status from duties_signups where id = $1', [g1Kiosk.body?.id]))?.status,
    ).toBe('swapped')
    // The tick 1 h before the start: the 2-hour reminder to the event's volunteers; "still unfilled" for the empty
    // Parking (event) and Stolik (Żaki part) slots goes to the coordinator, the event slot's not to a part's coach.
    const tick = runDutiesTick(club, mercato, new Date(new Date(zoneInstant(eventDay, '09:00')).getTime() - 3_600_000))
    expect(tick.reminders).toBe(3)
    expect(tick.unfilled).toBe(2)
    for (const member of [duties.adult, duties.other, duties.g2]) {
      await expect
        .poll(async () => dutyNoticeCount(request, member.token, 'duties.reminder_soon'), { timeout: 30_000 })
        .toBe(1)
    }
    await expect
      .poll(async () => dutyNoticeCount(request, duties.coordinator.token, 'duties.unfilled'), { timeout: 30_000 })
      .toBe(2)
    expect(await dutyNoticeCount(request, duties.otherCoach.token, 'duties.unfilled')).toBe(0)

    // Cancelling the club event cancels its slots and tells the volunteers (G1 handed the Kiosk place to the adult).
    const before = await readClubEvent(request, admin, eventId)
    const cancelled = await cancelClubEvent(request, admin, eventId, 'Brak sali', before.body?.updatedAt)
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200)
    await expect
      .poll(
        async () =>
          (await dbRow<{ status: string }>('select status from duties_slots where id = $1', [kioskId]))?.status,
        { timeout: 60_000 },
      )
      .toBe('cancelled')
    await expect
      .poll(async () => dutyNoticeTypes(request, duties.adult.token), { timeout: 60_000 })
      .toContain('duties.cancelled')
  } finally {
    await club.cleanup()
  }
})
