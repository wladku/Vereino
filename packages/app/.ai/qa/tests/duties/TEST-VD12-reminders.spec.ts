import { expect, test } from '@playwright/test'
import { createClub, mercato } from '../_fixtures/club'
import { dutiesClubFor, dutyNoticeCount, runDutiesTick, signUp, slotOn } from '../_fixtures/duties'
import { capturedEmails } from '../_fixtures/members'
import { uiText } from '../_fixtures/ui-text'

// TEST-VD12 (volunteer duty spec REQ-VD12, VD-AC-12, Q-VD08; #1128): two volunteers of a duty on a match a few days
// ahead. The 15-minute tick, driven through `yarn mercato duties tick --now`, sends nothing 30 h before the start, the
// day-before reminder once 2 h 1 min before it (after 18:00 the day before, so it is due) and the 2-hour reminder once
// 1 h before it — each in app and by e-mail, none twice when the tick runs again.
test.describe.configure({ timeout: 480_000 })

const HOUR = 3_600_000

test('TEST-VD12 each reminder arrives once in app and by e-mail', async ({ request }) => {
  const club = await createClub(request, 'test-vd12-reminders')
  try {
    const duties = await dutiesClubFor(request, club)
    const slot = await slotOn(request, duties.coach.token, {
      occurrenceId: duties.occurrence,
      name: 'Bufet',
      capacity: 2,
    })
    const volunteers = [duties.g1, duties.adult]
    for (const member of volunteers) expect((await signUp(request, member.token, slot.id)).status).toBe(201)
    const start = new Date(duties.occurrenceStartAt).getTime()
    const mails = (address: string, key: string) =>
      capturedEmails(address).filter((mail) => uiText(key).test(mail.subject)).length

    // Too early: 30 h before the start is before 18:00 on the day before.
    expect(runDutiesTick(club, mercato, new Date(start - 30 * HOUR)).reminders).toBe(0)

    // The day-before reminder, twice the tick, once the notice.
    const dayBefore = new Date(start - 2 * HOUR - 60_000)
    expect(runDutiesTick(club, mercato, dayBefore).reminders).toBe(2)
    expect(runDutiesTick(club, mercato, dayBefore).reminders).toBe(2)
    for (const member of volunteers) {
      await expect
        .poll(async () => dutyNoticeCount(request, member.token, 'duties.reminder_day'), { timeout: 30_000 })
        .toBe(1)
      await expect.poll(() => mails(member.email, 'duties.email.reminder_day.subject'), { timeout: 30_000 }).toBe(1)
    }

    // The 2-hour reminder, also once.
    const soon = new Date(start - HOUR)
    runDutiesTick(club, mercato, soon)
    runDutiesTick(club, mercato, soon)
    for (const member of volunteers) {
      await expect
        .poll(async () => dutyNoticeCount(request, member.token, 'duties.reminder_soon'), { timeout: 30_000 })
        .toBe(1)
      await expect.poll(() => mails(member.email, 'duties.email.reminder_soon.subject'), { timeout: 30_000 }).toBe(1)
      expect(await dutyNoticeCount(request, member.token, 'duties.reminder_day')).toBe(1)
      expect(mails(member.email, 'duties.email.reminder_day.subject')).toBe(1)
    }

    // Nobody else is reminded (the coordinator gets the "still unfilled" notice only when a place is free).
    expect(await dutyNoticeCount(request, duties.g2.token, 'duties.reminder_day')).toBe(0)
  } finally {
    await club.cleanup()
  }
})
