import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { readNotifications } from '../_fixtures/activities'
import { familyFor } from '../_fixtures/attendance'
import { getAuthToken } from '../_fixtures/auth'
import { expectNoPageOverflow, prepareForAccessibilityScan, scanBlockingViolations } from '../_fixtures/axe'
import { createClub, type Club } from '../_fixtures/club'
import { signInBrowser, signOutBrowser } from '../_fixtures/club-structure'
import { postReply, postThread } from '../_fixtures/communication'
import { signedInStaff } from '../_fixtures/groups'
import { getMe, putMe, updateClubSettings } from '../_fixtures/members'
import { uiText, uiTextIn } from '../_fixtures/ui-text'

// ISSUE-1665: club roles see their own in-app notifications on the phone. Every club role holds `notifications.view`
// through `vereino_member`. The coordinator posts to the group Żaki: the guardian Anna and the coach Marek get an
// in-app notice; the coach replies, so the coordinator and Anna (a participant) get one too. Each of the three sees the bell with a count on the
// member header at 375 px and their notice on `/club/notifications` (Marek in English, the others in Polish); opening
// a notice marks it read and follows its link, "Mark all as read" clears the rest. The coach of another group and a coach
// of another club see none of them, on the API and on the page. `/club/notifications` passes axe in both schemes.
test.describe.configure({ timeout: 900_000 })

type Who = { userId: string; email: string }

/** Polls the user's in-app notices of one type until `count` arrive (the dispatch runs on the worker). */
async function awaitNotices(request: APIRequestContext, token: string, type: string, count: number) {
  await expect
    .poll(async () => (await readNotifications(request, token, `&type=${type}`)).length, { timeout: 60_000 })
    .toBe(count)
}

/** The user's unread in-app notices as the platform counts them (the bell's source). */
async function unreadNotices(request: APIRequestContext, token: string): Promise<number> {
  const response = await request.get('/api/notifications/unread-count', {
    headers: { authorization: `Bearer ${token}` },
  })
  expect(response.status()).toBe(200)
  return ((await response.json()) as { unreadCount: number }).unreadCount
}

async function signInAt375(page: Page, request: APIRequestContext, club: Club, who: Who): Promise<string> {
  await signOutBrowser(page)
  const password = await signInBrowser(page, request, club, who.userId, who.email)
  await page.setViewportSize({ width: 375, height: 812 })
  return getAuthToken(request, who.email, password)
}

test('ISSUE-1665 club notifications: coach, coordinator and guardian see their own notices on the phone in PL and EN; others see none', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(900_000)
  const club = await createClub(request, 'issue-1665')
  const otherClub = await createClub(request, 'issue-1665-b')
  try {
    const settings = await updateClubSettings(request, club.adminToken, { defaultLocale: 'pl' })
    expect(settings.status, JSON.stringify(settings.body)).toBe(200)
    const family = await familyFor(request, club)
    const anna = family.guardian
    const coach = family.coach
    const coordinator = family.academyCoordinator
    const instructor = family.instructor
    const outsider = await signedInStaff(request, otherClub, { firstName: 'Olga', lastName: 'Obca', role: 'coach' })
    // Marek reads in English; the others take the club's Polish.
    const me = await getMe(request, coach.token)
    const english = await putMe(request, coach.token, { preferredLocale: 'en' }, me.body?.person.updatedAt)
    expect(english.status, JSON.stringify(english.body)).toBe(200)

    const posted = await postThread(request, coordinator.token, {
      audience: { kind: 'group', ids: [family.zaki] },
      subject: 'Zbiórka przed meczem',
      body: 'Zbiórka o 9:00 przy boisku.',
    })
    expect(posted.status, JSON.stringify(posted.body)).toBe(201)
    await awaitNotices(request, anna.token, 'communication.announcement', 1)
    await awaitNotices(request, coach.token, 'communication.announcement', 1)
    const reply = await postReply(request, coach.token, String(posted.body?.threadId), 'Będę 15 minut wcześniej.')
    expect(reply.status, JSON.stringify(reply.body)).toBe(201)
    await awaitNotices(request, coordinator.token, 'communication.reply', 1)
    await awaitNotices(request, anna.token, 'communication.reply', 1)

    // Nobody else sees them: the coach of another group, a coach of another club.
    for (const [label, token] of [
      ['instructor', instructor.token],
      ['outsider', outsider.token],
    ] as const) {
      const notices = await readNotifications(request, token)
      expect(
        notices.filter((notice) => notice.type.startsWith('communication.')),
        label,
      ).toEqual([])
    }

    await prepareForAccessibilityScan(page)
    page.setDefaultTimeout(30_000)

    // The guardian (Polish): the bell counts both notices, the page lists them, opening one marks it read and leads to
    // the inbox.
    await signInAt375(page, request, club, anna)
    await page.goto('/club')
    const bell = page.getByTestId('club-notifications-bell')
    await expect(bell).toBeVisible()
    await expect(bell).toHaveAttribute('data-count', '2')
    await expect(page.getByTestId('club-notifications-bell-count')).toHaveText('2')
    await bell.click()
    await expect(page).toHaveURL(/\/club\/notifications$/)
    const annaUnread = page.locator('[data-testid="club-notification"][data-unread="true"]')
    await expect(annaUnread).toHaveCount(2)
    await expect(page.locator('[data-notification-type="communication.announcement"]')).toContainText(
      uiTextIn('pl', 'communication.notifications.announcement.title'),
    )
    await expect(page.locator('[data-notification-type="communication.reply"]')).toContainText(
      uiTextIn('pl', 'communication.notifications.reply.title'),
    )
    const violations: Record<string, unknown> = {}
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.reload()
      await expect(page.getByTestId('club-notification').first()).toBeVisible()
      const found = await scanBlockingViolations(page, testInfo, { platformBaseline: true })
      if (found.length > 0) violations[`/club/notifications (${colorScheme})`] = found
    }
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await expectNoPageOverflow(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.locator('[data-notification-type="communication.announcement"]').click()
    await expect(page).toHaveURL(/\/club\/messages$/)
    await expect(page.getByTestId('club-notifications-bell')).toHaveAttribute('data-count', '1')

    // The coach (English): the notice in English; the bell counts every unread notice the coach has (a staff account may
    // hold others from its set-up); "Mark all as read" clears them.
    const coachToken = await signInAt375(page, request, club, coach)
    testInfo.annotations.push({
      type: 'coach notices',
      description: (await readNotifications(request, coachToken)).map((notice) => notice.type).join(', '),
    })
    await page.goto('/club/notifications')
    const coachNotice = page.locator('[data-notification-type="communication.announcement"]')
    await expect(coachNotice).toHaveCount(1)
    await expect(coachNotice).toHaveAttribute('data-unread', 'true')
    await expect(coachNotice.getByTestId('club-notification-title')).toHaveText(
      uiTextIn('en', 'communication.notifications.announcement.title'),
    )
    await expect(page.getByTestId('club-notifications-bell')).toHaveAttribute(
      'data-count',
      String(await unreadNotices(request, coachToken)),
    )
    await page.getByTestId('club-notifications-mark-all').click()
    await expect(page.locator('[data-testid="club-notification"][data-unread="true"]')).toHaveCount(0)
    await expect(page.getByTestId('club-notifications-bell')).toHaveAttribute('data-count', '0')
    await expect(page.getByTestId('club-notifications-mark-all')).toHaveCount(0)
    expect(await unreadNotices(request, coachToken)).toBe(0)

    // The coordinator (Polish): the coach's reply, and the bell counts it.
    const coordinatorToken = await signInAt375(page, request, club, coordinator)
    await page.goto('/club')
    const coordinatorUnread = await unreadNotices(request, coordinatorToken)
    expect(coordinatorUnread).toBeGreaterThanOrEqual(1)
    await expect(page.getByTestId('club-notifications-bell')).toHaveAttribute('data-count', String(coordinatorUnread))
    await page.goto('/club/notifications')
    const coordinatorNotice = page.locator('[data-notification-type="communication.reply"]')
    await expect(coordinatorNotice).toHaveCount(1)
    await expect(coordinatorNotice.getByTestId('club-notification-title')).toHaveText(
      uiTextIn('pl', 'communication.notifications.reply.title'),
    )
    await expect(page.locator('[data-notification-type="communication.announcement"]')).toHaveCount(0)

    // The coach of another group: none of the thread's notices on the page.
    await signInAt375(page, request, club, instructor)
    await page.goto('/club/notifications')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      uiText('communication.notifications.title', { exact: true }),
    )
    await expect(page.getByTestId('club-notifications').or(page.getByTestId('club-notifications-empty'))).toBeVisible()
    await expect(page.locator('[data-notification-type^="communication."]')).toHaveCount(0)

    expect(violations).toEqual({})
  } finally {
    await signOutBrowser(page).catch(() => undefined)
    await otherClub.cleanup()
    await club.cleanup()
  }
})
