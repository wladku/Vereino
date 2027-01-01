import { expect, test } from '@playwright/test'
import { expectNoPageOverflow } from '../_fixtures/axe'
import { familyFor } from '../_fixtures/attendance'
import { createClub } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { getAuthToken } from '../_fixtures/auth'
import { awaitEmails, getThread, markRead, postReply, postThread } from '../_fixtures/communication'
import { getMe, putMe } from '../_fixtures/members'
import { uiTextIn } from '../_fixtures/ui-text'

// ISSUE-2188 (foundation III DD-M13; club spec phase 3): the author of an announcement sees who has not opened it. On
// the TEST-008 family — Anna guards Hania (14, no account) and Kuba (16, with an account), both in Żaki; Piotr guards
// Stanisław (Żaki); Marek coaches Żaki, Irena the pool group — Marek posts to Żaki. `GET …/read-status`: "opened by n
// of m" over the addressed people (Anna, Kuba, Piotr; never the author), the list of those who have not opened it
// since the newest message for everyone, each once with the children of the audience they guard and nothing else; an
// e-mail read counts as not opened; a coach's reply moves the measure, a guardian's reply to the staff does not. 403 for a
// guardian, a participant and the coach of another group (and no count on their thread); 200 for the section's
// coordinator and the administrator, 403 for another section's; an unknown thread answers 404 (the cross-club probe is
// in the isolation inventory). Browser at 375 px in Polish and English: the coach sees the count, the e-mail note and
// the list on the thread page; Anna sees no count, and her open in the browser counts.
test.describe.configure({ timeout: 600_000 })

type ReadStatus = {
  since: string | null
  addressedCount: number
  openedCount: number
  items: Array<{ personId: string; name: string | null; wards: Array<{ name: string | null }> }>
  total: number
  page: number
  pageSize: number
  totalPages: number
}

test('ISSUE-2188 thread read status: opened by n of m, who has not opened it with their children, e-mail reads not counted, staff only, 375 px in both languages', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'issue-2188')
  try {
    const family = await familyFor(request, club)
    const anna = family.guardian
    const kuba = family.elder
    const piotr = family.other.guardian
    const coach = family.coach

    const readStatus = async (token: string, threadId: string, query = '') => {
      const response = await request.get(`/api/communication/threads/${threadId}/read-status${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      return { status: response.status(), body: (await response.json().catch(() => null)) as ReadStatus | null }
    }

    const subject = `Zbiórka w sobotę ${String(Date.now())}`
    const posted = await postThread(request, coach.token, {
      audience: { kind: 'group', ids: [family.zaki] },
      subject,
      body: 'Zbiórka o 9:00 przy hali.',
    })
    expect(posted.status, JSON.stringify(posted.body)).toBe(201)
    const threadId = String(posted.body?.threadId)

    // Nobody has opened it yet: three addressed people, the author is not one of them.
    const first = await readStatus(coach.token, threadId)
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    expect(first.body).toMatchObject({ addressedCount: 3, openedCount: 0, total: 3, page: 1, totalPages: 1 })
    expect(first.body?.since).not.toBeNull()
    const byPerson = new Map(first.body?.items.map((item) => [item.personId, item]))
    expect([...byPerson.keys()].sort()).toEqual([anna.personId, kuba.personId, piotr.personId].sort())
    expect(byPerson.has(coach.personId)).toBe(false)
    // Each person once, with the children of the audience they guard and nothing else about them.
    const anne = byPerson.get(anna.personId)
    expect(Object.keys(anne ?? {}).sort()).toEqual(['name', 'personId', 'wards'])
    expect(anne?.wards.map((ward) => ward.name)).toEqual(
      [
        `${family.younger.firstName} ${family.younger.lastName}`,
        `${family.elder.firstName} ${family.elder.lastName}`,
      ].sort((a, b) => a.localeCompare(b)),
    )
    expect(byPerson.get(piotr.personId)?.wards.map((ward) => ward.name)).toEqual([
      `${family.other.child.firstName} ${family.other.child.lastName}`,
    ])
    expect(byPerson.get(kuba.personId)?.wards).toEqual([])
    expect(JSON.stringify(first.body)).not.toContain('@')
    // The list pages in the S6.4 envelope.
    const paged = await readStatus(coach.token, threadId, '?page=2&pageSize=2')
    expect(paged.body).toMatchObject({ total: 3, page: 2, pageSize: 2, totalPages: 2 })
    expect(paged.body?.items).toHaveLength(1)

    // Anna opens it in the app; Piotr reads the e-mail only and still counts as not opened.
    await awaitEmails(piotr.email, subject)
    expect((await markRead(request, anna.token, threadId)).status).toBe(200)
    const afterRead = await readStatus(coach.token, threadId)
    expect(afterRead.body).toMatchObject({ addressedCount: 3, openedCount: 1, total: 2 })
    expect(afterRead.body?.items.map((item) => item.personId).sort()).toEqual([kuba.personId, piotr.personId].sort())

    // Anna's reply goes to the staff only: it does not move the measure.
    expect((await postReply(request, anna.token, threadId, 'Będziemy.')).status).toBe(201)
    const afterMemberReply = await readStatus(coach.token, threadId)
    expect(afterMemberReply.body?.since).toBe(afterRead.body?.since)
    expect(afterMemberReply.body?.openedCount).toBe(1)
    // The coach's reply to everyone does: Anna's earlier open no longer counts.
    expect((await postReply(request, coach.token, threadId, 'Zabierzcie wodę.')).status).toBe(201)
    const afterCoachReply = await readStatus(coach.token, threadId)
    expect(afterCoachReply.body).toMatchObject({ addressedCount: 3, openedCount: 0, total: 3 })
    expect(afterCoachReply.body?.since).not.toBe(afterRead.body?.since)

    // Staff only: a guardian, a participant and the coach of another group get 403; members see no count.
    for (const [who, token] of [
      ['anna', anna.token],
      ['kuba', kuba.token],
      ['instructor', family.instructor.token],
      ['pool coordinator', family.poolCoordinator.token],
    ] as const) {
      const refused = await readStatus(token, threadId)
      expect(refused.status, `${who}: ${JSON.stringify(refused.body)}`).toBe(403)
      expect(refused.body?.openedCount, who).toBeUndefined()
    }
    expect((await getThread(request, anna.token, threadId)).body?.canSeeDeliveries).toBe(false)
    // The section's coordinator and the administrator may manage it.
    expect((await readStatus(family.academyCoordinator.token, threadId)).status).toBe(200)
    expect((await readStatus(club.adminToken, threadId)).status).toBe(200)
    // An unknown thread answers 404.
    expect((await readStatus(coach.token, '00000000-0000-4000-8000-000000000000')).status).toBe(404)

    // Browser at 375 px: Anna's thread page shows no count, and opening it there counts as opened.
    await page.setViewportSize({ width: 375, height: 812 })
    await signInBrowser(page, request, club, anna.userId, anna.email)
    await page.goto(`/club/messages/${threadId}`)
    await expect(page.getByTestId('club-thread-subject')).toHaveText(subject)
    await expect(page.getByTestId('thread-read-status')).toHaveCount(0)
    await expect
      .poll(async () => (await readStatus(club.adminToken, threadId)).body?.openedCount, { timeout: 20_000 })
      .toBe(1)
    await page.goto('about:blank')
    await page.context().clearCookies()

    // The coach sees the count (Anna opened it), the e-mail note and the list, in Polish and in English.
    const coachPassword = await signInBrowser(page, request, club, coach.userId, coach.email)
    // The browser sign-in ended the coach's API token (lesson `sign-in-browser-ends-the-api-token`).
    const coachToken = await getAuthToken(request, coach.email, coachPassword)
    for (const locale of ['pl', 'en'] as const) {
      // A member page speaks the person's own language.
      const me = await getMe(request, coachToken)
      const saved = await putMe(request, coachToken, { preferredLocale: locale }, me.body?.person.updatedAt)
      expect(saved.status, JSON.stringify(saved.body)).toBe(200)
      await page.goto(`/club/messages/${threadId}`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      const panel = page.getByTestId('thread-read-status')
      await expect(panel).toBeVisible()
      await expect(panel).toHaveAttribute('data-opened', '1')
      await expect(panel).toHaveAttribute('data-addressed', '3')
      await expect(page.getByTestId('thread-read-status-count')).toHaveText(
        uiTextIn(locale, 'communication.readStatus.count').replace('{opened}', '1').replace('{addressed}', '3'),
      )
      await expect(page.getByTestId('thread-read-status-email-note')).toHaveText(
        uiTextIn(locale, 'communication.readStatus.emailNote'),
      )
      const toggle = page.getByTestId('thread-read-status-toggle')
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      const people = page.getByTestId('thread-read-status-person')
      await expect(people).toHaveCount(2)
      await expect(people.filter({ hasText: family.younger.firstName })).toHaveCount(0)
      const piotrRow = people.filter({ hasText: family.other.child.firstName })
      await expect(piotrRow).toHaveCount(1)
      await expect(piotrRow.getByTestId('thread-read-status-wards')).toHaveText(
        uiTextIn(locale, 'communication.readStatus.guardianOf').replace(
          '{names}',
          `${family.other.child.firstName} ${family.other.child.lastName}`,
        ),
      )
      await expectNoPageOverflow(page, 375)
    }
  } finally {
    await club.cleanup()
  }
})
